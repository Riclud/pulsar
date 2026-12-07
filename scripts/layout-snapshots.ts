#!/usr/bin/env bun
/**
 * Layout snapshots: each tests/layout/<name>.ts renders a small tree in an offscreen window; the geometry of
 * every node is compared with <name>.snap, and the labels a fixture lists must reach the screen.
 *
 * Directives at the top of a fixture:
 *   // window: 800x600          window size (default 640x480)
 *   // expect-shown: A, B       nodes with these labels must be on screen, at least in part
 *   // expect-box: A width>=700; B x<300   bounds on a node's box (x, y, width, height; < <= > >= =)
 *   // wheel: A 600; B 120        turn the wheel over these nodes before the read (positive dy scrolls down)
 *   // known-bug: what is wrong a failure is reported but does not fail the run; a pass asks to drop the line
 *
 * `--update` rewrites the snapshots; a name argument runs one fixture.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { basename, join, resolve } from "path"
import { layoutOutline, layoutTree, presenceOf, type LayoutNode } from "../cli/layout.ts"
import { cmakeParallel } from "../cli/jobs.ts"
import { engineBinary, runtimeEntry } from "../cli/core.ts"
import { startDrive } from "./lib/devdrive.ts"
import { prebuilt, runPool, testJobs } from "./lib/pool.ts"

const root = resolve(import.meta.dir, "..")
const fixtures = join(root, "tests", "layout")
const binary = join(root, "build", "bin", process.platform === "win32" ? "qml-host.exe" : "qml-host")

const update = process.argv.includes("--update")
const only = process.argv.slice(2).find((arg) => !arg.startsWith("--"))

// The tree is read once the first render and its layout have settled.
const READ_AT_MS = 1200

type Fixture = {
  readonly name: string
  readonly file: string
  readonly width: number
  readonly height: number
  readonly expectShown: readonly string[]
  readonly expectBox: readonly BoxRule[]
  readonly wheel: readonly { readonly label: string; readonly dy: number }[]
  readonly knownBug: string | null
}

type BoxRule = {
  readonly label: string
  readonly field: "x" | "y" | "width" | "height"
  readonly op: string
  readonly value: number
}

const parseRules = (text: string | null): BoxRule[] => {
  if (!text) return []

  return text.split(";").flatMap((part) => {
    const match = part.trim().match(/^(.+?)\s+(x|y|width|height)\s*(<=|>=|<|>|=)\s*(-?\d+(?:\.\d+)?)$/)

    if (!match) throw new Error(`bad expect-box rule: ${part}`)

    return [{ label: match[1]!, field: match[2] as BoxRule["field"], op: match[3]!, value: Number(match[4]) }]
  })
}

const holds = (actual: number, op: string, value: number) => {
  if (op === "<") return actual < value

  if (op === "<=") return actual <= value

  if (op === ">") return actual > value

  if (op === ">=") return actual >= value

  return Math.round(actual) === value
}

type Outcome = {
  readonly name: string
  readonly passed: boolean
  readonly known: boolean
  readonly report: string
}

const directive = (source: string, name: string) => {
  return source.match(new RegExp(`^//\\s*${name}:\\s*(.+)$`, "m"))?.[1]?.trim() ?? null
}

const readFixture = (file: string): Fixture => {
  const source = readFileSync(file, "utf8")
  const [width = 640, height = 480] = (directive(source, "window") ?? "640x480").split("x").map(Number)
  const shown = directive(source, "expect-shown")

  return {
    name: basename(file).replace(/\.tsx?$/, ""),
    file,
    width,
    height,
    expectShown: shown
      ? shown
          .split(",")
          .map((label) => label.trim())
          .filter(Boolean)
      : [],
    expectBox: parseRules(directive(source, "expect-box")),
    wheel: (directive(source, "wheel") ?? "")
      .split(";")
      .map((part) => part.trim().match(/^(.+?)\s+(-?\d+)$/))
      .filter((match) => match !== null)
      .map((match) => ({ label: match[1]!, dy: Number(match[2]) })),
    knownBug: directive(source, "known-bug"),
  }
}

const flatten = (nodes: readonly LayoutNode[]): LayoutNode[] => {
  return nodes.flatMap((node) => [node, ...flatten(node.children)])
}

const capture = async (fixture: Fixture): Promise<{ tree: LayoutNode[] | null; log: string }> => {
  const dir = mkdtempSync(join(tmpdir(), "pulsar-layout-"))
  // Wheel turns land before the read, with time for the scroll's spring to settle.
  const turns = fixture.wheel.map((turn, index) => ({
    at: 700 + index * 80,
    cmd: { cmd: "wheel", text: turn.label, dy: turn.dy },
  }))
  const readAt = turns.length ? READ_AT_MS + 600 : READ_AT_MS
  const drive = startDrive([...turns, { at: readAt, cmd: { cmd: "tree", geometry: true } }])

  try {
    writeFileSync(join(dir, "main.ts"), `import ${JSON.stringify(fixture.file)}\n`)
    writeFileSync(
      join(dir, "pulsar.json"),
      JSON.stringify({
        id: "com.pulsar.layout",
        name: "layout",
        version: "0.1.0",
        main: "main.ts",
        windows: [{ label: "main", width: fixture.width, height: fixture.height, title: "Layout" }],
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
        PULSAR_TRANSITION: "none",
        QT_QPA_PLATFORM: "offscreen",
        QT_QUICK_BACKEND: "software",
        AUTO_QUIT_MS: String(readAt + 1300),
        XDG_DATA_HOME: join(dir, "data"),
        XDG_CONFIG_HOME: join(dir, "config"),
        XDG_CACHE_HOME: join(dir, "cache"),
      },
      stdout: "pipe",
      stderr: "pipe",
    })

    const timer = setTimeout(() => run.kill("SIGKILL"), READ_AT_MS + 20000)
    const [stdout, stderr] = await Promise.all([
      new Response(run.stdout).text(),
      new Response(run.stderr).text(),
      run.exited,
    ])

    clearTimeout(timer)

    const reply = drive.replies.find((r) => r.ok && Array.isArray(r.value))

    return { tree: reply ? layoutTree(reply.value) : null, log: `${stdout}\n${stderr}` }
  } finally {
    drive.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}

const diffLines = (expected: string[], actual: string[]) => {
  const out: string[] = []
  const length = Math.max(expected.length, actual.length)

  for (let index = 0; index < length; index++) {
    if (expected[index] === actual[index]) continue

    if (expected[index] !== undefined) out.push(`- ${expected[index]}`)

    if (actual[index] !== undefined) out.push(`+ ${actual[index]}`)
  }

  return out
}

const check = async (fixture: Fixture): Promise<Outcome> => {
  const { tree, log } = await capture(fixture)
  const known = fixture.knownBug !== null

  if (!tree) return { name: fixture.name, passed: false, known, report: `no tree from the host\n${log.slice(-2000)}` }

  const problems: string[] = []
  const nodes = flatten(tree)

  for (const label of fixture.expectShown) {
    const node = nodes.find((n) => n.label === label)
    const presence = node ? presenceOf(node.box) : "no node"

    if (presence !== "shown" && presence !== "partly") problems.push(`"${label}" is not on screen: ${presence}`)
  }

  for (const rule of fixture.expectBox) {
    const box = nodes.find((n) => n.label === rule.label)?.box

    if (!box) {
      problems.push(`"${rule.label}" has no box`)
      continue
    }

    if (!holds(box[rule.field], rule.op, rule.value)) {
      problems.push(
        `"${rule.label}" ${rule.field} is ${Math.round(box[rule.field])}, expected ${rule.op} ${rule.value}`,
      )
    }
  }

  const lines = layoutOutline(tree)
  const snapFile = fixture.file.replace(/\.tsx?$/, ".snap")

  if (update || !existsSync(snapFile)) writeFileSync(snapFile, `${lines.join("\n")}\n`)

  const expected = readFileSync(snapFile, "utf8").trimEnd().split("\n")
  const diff = diffLines(expected, lines)

  if (diff.length) problems.push(`geometry differs from ${basename(snapFile)}:\n${diff.join("\n")}`)

  return { name: fixture.name, passed: problems.length === 0, known, report: problems.join("\n") }
}

if (!prebuilt()) {
  const build = Bun.spawnSync(["cmake", "--build", join(root, "build"), "--target", "qml-host", ...cmakeParallel()], {
    stdout: "inherit",
    stderr: "inherit",
  })

  if (build.exitCode !== 0) process.exit(build.exitCode ?? 1)
}

const selected = readdirSync(fixtures)
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => readFixture(join(fixtures, file)))
  .filter((fixture) => !only || fixture.name === only)

const outcomes = await runPool(
  selected.map((fixture) => () => check(fixture)),
  Math.max(1, testJobs()),
)

let failed = 0

for (const outcome of outcomes) {
  const fixture = selected.find((f) => f.name === outcome.name)!

  if (outcome.known && !outcome.passed) {
    console.log(`known ${outcome.name}: ${fixture.knownBug}\n${outcome.report}`)
    continue
  }

  if (outcome.known && outcome.passed) {
    console.log(`FIXED ${outcome.name}: passes now, drop its "known-bug" line`)
    failed++
    continue
  }

  console.log(`${outcome.passed ? "ok  " : "FAIL"} ${outcome.name}${outcome.passed ? "" : `\n${outcome.report}`}`)

  if (!outcome.passed) failed++
}

console.log(
  `\nlayout: ${outcomes.length - failed} of ${outcomes.length} as expected${update ? " (snapshots updated)" : ""}`,
)

process.exit(failed ? 1 : 0)
