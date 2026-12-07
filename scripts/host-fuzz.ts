#!/usr/bin/env bun
/**
 * Host reconcile fuzzer: the scene steps of tests/fuzz/scene.ts run inside the real qml-host, and the tree
 * the host holds is read many times per step. Each read must equal a fresh render of the step it shows,
 * and every node in it must have an item. The SDK fuzzer covers the diff; this one covers how the host
 * applies it.
 *
 * Usage: bun scripts/host-fuzz.ts [--seeds N] [--first S] [--steps N] [--reload] [--transition fade|snapshot]
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join, resolve } from "path"
import { cmakeParallel } from "../cli/jobs.ts"
import { layoutTree, presenceOf, type LayoutNode } from "../cli/layout.ts"
import { App, Column, Text } from "../core/sdk/index.ts"
import { sceneSteps, view } from "../tests/fuzz/scene.ts"
import { startDrive, type DriveSession, type DriveStep } from "./lib/devdrive.ts"
import { prebuilt, runPool, testJobs } from "./lib/pool.ts"
import { engineBinary, runtimeEntry } from "../cli/core.ts"

const root = resolve(import.meta.dir, "..")
const binary = join(root, "build", "bin", process.platform === "win32" ? "qml-host.exe" : "qml-host")

const flag = (name: string, fallback: number) => {
  const at = process.argv.indexOf(name)

  return at >= 0 ? Number(process.argv[at + 1]) : fallback
}

const SEEDS = flag("--seeds", 12)
const FIRST = flag("--first", 1)
const STEPS = flag("--steps", 20)

// --reload restarts the JS runtime now and then, as an edit does under `pulsar dev`.
const RELOAD = process.argv.includes("--reload")
const RELOAD_EVERY_MS = 1700

// --transition fade|snapshot keeps the screen transitions an app has by default instead of turning them off.
const TRANSITION = (() => {
  const at = process.argv.indexOf("--transition")

  return at >= 0 ? process.argv[at + 1]! : "none"
})()

// Long enough for a patch to land and be read a few times before the next one.
const STEP_MS = 350
const READ_EVERY_MS = 110
const START_MS = 900

type HostNode = {
  type: string
  path: string
  props?: Record<string, unknown>
  events?: string[]
  children?: HostNode[]
}

// Key order means nothing to the host, and the host keeps the order its patches arrived in.
const sortedKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortedKeys)

  if (typeof value !== "object" || value === null) return value

  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, inner]) => [key, sortedKeys(inner)]),
  )
}

const sortedProps = (props: Record<string, unknown>) => sortedKeys(JSON.parse(JSON.stringify(props)))

const comparable = (nodes: HostNode[] | undefined): unknown => {
  return (nodes ?? []).map((node) => ({
    type: node.type,
    path: node.path,
    props: sortedProps(node.props ?? {}),
    events: node.events ?? [],
    children: comparable(node.children),
  }))
}

const stepLabel = /^fuzz step (\d+)$/

const stepOf = (nodes: HostNode[]): number | null => {
  for (const node of nodes) {
    const match = typeof node.props?.text === "string" ? node.props.text.match(stepLabel) : null

    if (match) return Number(match[1])

    const inner = stepOf(node.children ?? [])

    if (inner !== null) return inner
  }

  return null
}

const lost = (nodes: readonly LayoutNode[]): string[] => {
  return nodes.flatMap((node) => [...(presenceOf(node.box) === "no item" ? [node.path] : []), ...lost(node.children)])
}

const expectedTrees = (seed: number) => {
  return sceneSteps(seed, STEPS).map((scene, step) => {
    const app = new App()

    let tree: HostNode[] = []

    app.onSendUi = (_label, sent) => {
      tree = structuredClone(sent) as HostNode[]
    }

    app.renderWindow("main", () => fuzzView(step, scene))

    return JSON.stringify(comparable(tree))
  })
}

// Mirrors the fixture below: the step number rides in the tree, so a read never has to guess it.
const fuzzView = (step: number, scene: Parameters<typeof view>[0]) => {
  return Column({ key: "fuzz" }, Text({ key: "step", text: `fuzz step ${step}` }), view(scene))
}

const fixture = (seed: number) => `
import { App, Column, Text, signal } from ${JSON.stringify(join(root, "core", "sdk", "index.ts"))}
import { sceneSteps, view } from ${JSON.stringify(join(root, "tests", "fuzz", "scene.ts"))}

const scenes = sceneSteps(${seed}, ${STEPS})
const step = signal(0)
const app = new App()

app.window("main").render(() => {
  return Column({ key: "fuzz" }, Text({ key: "step", text: \`fuzz step \${step.get()}\` }), view(scenes[step.get()]!))
})

setTimeout(() => {
  const timer = setInterval(() => {
    if (step.peek() >= ${STEPS}) {
      clearInterval(timer)
      return
    }

    step.set(step.peek() + 1)
  }, ${STEP_MS})
}, ${START_MS})

app.run()
`

// PULSAR_FUZZ_DUMP=<dir> keeps the first differing pair of a seed for a diff.
const dump = (seed: number, step: number, actual: string, wanted: string) => {
  const dir = process.env.PULSAR_FUZZ_DUMP

  if (!dir || existsSync(join(dir, `seed-${seed}-host.json`))) return

  writeFileSync(join(dir, `seed-${seed}-host.json`), JSON.stringify(JSON.parse(actual), null, 1))
  writeFileSync(join(dir, `seed-${seed}-expected.json`), JSON.stringify(JSON.parse(wanted), null, 1))
  writeFileSync(join(dir, `seed-${seed}-step`), String(step))
}

/** What is wrong with one read of the host tree, if anything. */
const checkRead = (seed: number, tree: HostNode[], expected: readonly string[]): string[] => {
  const step = stepOf(tree)

  if (step === null) return ["a read without the step label"]

  const problems: string[] = []
  const actual = JSON.stringify(comparable(tree))

  if (actual !== expected[step]) {
    problems.push(`step ${step}: the host tree differs from a fresh render`)
    dump(seed, step, actual, expected[step]!)
  }

  const missing = lost(layoutTree(tree))

  if (missing.length) problems.push(`step ${step}: no item for ${missing.slice(0, 3).join(", ")}`)

  return problems
}

const problemsOf = (seed: number, log: string, replies: DriveSession["replies"], expected: readonly string[]) => {
  const problems = new Set<string>()
  const unknown = log.split("\n").filter((line) => line.includes("patch for an unknown node"))

  for (const line of unknown) problems.add(`host: ${line.trim()}`)

  const reads = replies
    .filter((reply) => reply.ok && Array.isArray(reply.value))
    .flatMap((reply) => checkRead(seed, reply.value as HostNode[], expected))

  for (const problem of reads) problems.add(problem)

  // PULSAR_FUZZ_TRACE=1 shows the step each read saw; with --reload it drops back to 0 after a restart.
  if (process.env.PULSAR_FUZZ_TRACE) {
    const steps = replies
      .filter((reply) => Array.isArray(reply.value))
      .map((reply) => stepOf(reply.value as HostNode[]))

    console.log(`seed ${seed} steps ${steps.join(" ")}`)
  }

  return [...problems]
}

type Outcome = {
  readonly seed: number
  readonly reads: number
  readonly problems: readonly string[]
}

const runSeed = async (seed: number): Promise<Outcome> => {
  const dir = mkdtempSync(join(tmpdir(), "pulsar-host-fuzz-"))
  const total = START_MS + (STEPS + 1) * STEP_MS
  const reads: DriveStep[] = []

  for (let at = START_MS; at < total; at += READ_EVERY_MS) reads.push({ at, cmd: { cmd: "tree", geometry: true } })

  if (RELOAD)
    for (let at = START_MS + RELOAD_EVERY_MS; at < total; at += RELOAD_EVERY_MS)
      reads.push({ at, cmd: { cmd: "reload" } })

  const drive = startDrive(reads)
  const expected = expectedTrees(seed)

  try {
    writeFileSync(join(dir, "main.ts"), fixture(seed))
    writeFileSync(
      join(dir, "pulsar.json"),
      JSON.stringify({
        id: "com.pulsar.fuzz",
        name: "fuzz",
        version: "0.1.0",
        main: "main.ts",
        windows: [{ label: "main", width: 800, height: 600, title: "Fuzz" }],
      }),
    )

    const run = Bun.spawn({
      cmd: [binary],
      cwd: dir,
      env: {
        ...process.env,
        PULSAR_APP: dir,
        PULSAR_RUNTIME_ENTRY: runtimeEntry(),
        PULSAR_ENGINE_BIN: engineBinary() ?? "",
        PULSAR_DEV_URL: drive.url,
        PULSAR_TRANSITION: TRANSITION,
        QT_QPA_PLATFORM: "offscreen",
        QT_QUICK_BACKEND: "software",
        AUTO_QUIT_MS: String(total + 800),
        XDG_DATA_HOME: join(dir, "data"),
        XDG_CONFIG_HOME: join(dir, "config"),
        XDG_CACHE_HOME: join(dir, "cache"),
      },
      stdout: "pipe",
      stderr: "pipe",
    })

    const timer = setTimeout(() => run.kill("SIGKILL"), total + 20000)
    const [stdout, stderr] = await Promise.all([
      new Response(run.stdout).text(),
      new Response(run.stderr).text(),
      run.exited,
    ])

    clearTimeout(timer)

    return {
      seed,
      reads: drive.replies.length,
      problems: problemsOf(seed, `${stdout}\n${stderr}`, drive.replies, expected),
    }
  } finally {
    drive.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}

if (!prebuilt()) {
  const build = Bun.spawnSync(["cmake", "--build", join(root, "build"), "--target", "qml-host", ...cmakeParallel()], {
    stdout: "inherit",
    stderr: "inherit",
  })

  if (build.exitCode !== 0) process.exit(build.exitCode ?? 1)
}

const seeds = Array.from({ length: SEEDS }, (_, index) => FIRST + index)
const outcomes = await runPool(
  seeds.map((seed) => () => runSeed(seed)),
  Math.max(1, testJobs()),
)

let failed = 0

for (const outcome of outcomes) {
  if (outcome.reads === 0) {
    console.log(`FAIL seed ${outcome.seed}: the host answered no reads`)
    failed++
    continue
  }

  if (outcome.problems.length === 0) {
    console.log(`ok   seed ${outcome.seed} (${outcome.reads} reads)`)
    continue
  }

  failed++
  console.log(`FAIL seed ${outcome.seed} (${outcome.reads} reads)\n  ${outcome.problems.slice(0, 8).join("\n  ")}`)
}

console.log(`\nhost fuzz: ${outcomes.length - failed} of ${outcomes.length} seeds clean`)

process.exit(failed ? 1 : 0)
