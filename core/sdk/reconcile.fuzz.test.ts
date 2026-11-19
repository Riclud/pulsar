import { expect, test } from "bun:test"
import { App } from "./app.ts"
import { signal } from "./reactive.ts"
import { type UiPatch } from "./ui.ts"
import { sceneSteps, view, type SceneNode } from "../../tests/fuzz/scene.ts"

/**
 * Reconcile fuzzer: a random scene changes step by step; after every step the tree the host holds,
 * built from the first full tree and every patch since, must equal a fresh render of the same scene.
 * It checks the meaning of the operations rather than their encoding, so it stays valid if the
 * bridge stops being JSON.
 */

type HostNode = {
  id: number
  type: string
  props: Record<string, unknown>
  path: string
  events?: string[]
  children?: HostNode[]
}

const clone = <T>(value: T): T => structuredClone(value)

/** Where the node at `path` sits: its parent's child list and its index there. */
const locate = (nodes: HostNode[], path: string): { list: HostNode[]; index: number } | null => {
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]!

    if (node.path === path) return { list: nodes, index }

    if (!node.children || !path.startsWith(`${node.path}/`)) continue

    const inner = locate(node.children, path)

    if (inner) return inner
  }

  return null
}

/** The host's side of a patch, as the native renderer applies it. */
const applyPatch = (tree: HostNode[], patch: UiPatch) => {
  const at = locate(tree, patch.path)

  if (!at)
    throw new Error(`patch for an unknown node ${patch.path} (${patch.op ?? (patch.shallow ? "shallow" : "full")})`)

  const target = at.list[at.index]!

  if (patch.op === "insert") {
    target.children ??= []
    target.children.splice(patch.index!, 0, clone(patch.node) as unknown as HostNode)

    return
  }

  if (patch.op === "remove") {
    at.list.splice(at.index, 1)

    return
  }

  if (patch.op === "move") {
    const [moved] = at.list.splice(at.index, 1)

    at.list.splice(patch.index!, 0, moved!)

    return
  }

  const node = clone(patch.node) as unknown as HostNode

  if (patch.shallow) node.children = target.children

  at.list[at.index] = node
}

// Ids differ between apps and functions never reach the host; everything else must match.
const comparable = (nodes: HostNode[] | undefined): unknown => {
  return (nodes ?? []).map((node) => ({
    type: node.type,
    path: node.path,
    props: JSON.parse(JSON.stringify(node.props ?? {})),
    events: node.events ?? [],
    children: comparable(node.children),
  }))
}

const tick = async () => {
  for (let index = 0; index < 4; index++) await Promise.resolve()
}

const fresh = async (scene: SceneNode) => {
  const app = new App()

  let tree: HostNode[] = []

  app.onSendUi = (_label, sent) => {
    tree = clone(sent) as HostNode[]
  }

  app.renderWindow("main", () => view(scene))
  await tick()

  return tree
}

const runSeed = async (seed: number, steps: number) => {
  const scenes = sceneSteps(seed, steps)
  const scene = signal(scenes[0]!)
  const app = new App()

  let host: HostNode[] = []

  app.onSendUi = (_label, sent) => {
    host = clone(sent) as HostNode[]
  }

  app.onSendUiPatch = (_label, patches) => {
    for (const patch of patches) applyPatch(host, patch)
  }

  app.renderWindow("main", () => view(scene.get()))
  await tick()

  for (let step = 1; step <= steps; step++) {
    scene.set(scenes[step]!)
    await tick()

    const expected = comparable(await fresh(scenes[step]!))
    const actual = comparable(host)

    if (JSON.stringify(actual) !== JSON.stringify(expected)) return { step, scene: scenes[step]!, actual, expected }
  }

  return null
}

const SEEDS = Number(process.env.PULSAR_FUZZ_SEEDS ?? 300)
const STEPS = Number(process.env.PULSAR_FUZZ_STEPS ?? 25)
const FIRST = Number(process.env.PULSAR_FUZZ_SEED ?? 1)

test(`the host tree after every patch equals a fresh render (${SEEDS} seeds × ${STEPS} steps)`, async () => {
  for (let seed = FIRST; seed < FIRST + SEEDS; seed++) {
    let failure: Awaited<ReturnType<typeof runSeed>>

    try {
      failure = await runSeed(seed, STEPS)
    } catch (error) {
      throw new Error(`seed ${seed}: ${error instanceof Error ? error.message : String(error)}`)
    }

    if (!failure) continue

    console.log(`reconcile fuzz: seed ${seed} differs at step ${failure.step}; scene ${JSON.stringify(failure.scene)}`)

    // PULSAR_FUZZ_SEED=<seed> PULSAR_FUZZ_SEEDS=1 replays just this case.
    expect({ seed, step: failure.step, tree: failure.actual }).toEqual({
      seed,
      step: failure.step,
      tree: failure.expected,
    })
  }
}, 120_000)

// Found by this fuzzer: an unkeyed component is the Nth call of its setup inside the parent component, not
// the node at its place in the tree. Moving it past a sibling of the same component, or rendering one more
// before it, hands its state to another place. Fixing it needs instances matched by tree path.
test.todo(
  "an unkeyed component keeps its state when a same-type sibling elsewhere moves or appears before it",
  () => {},
)
