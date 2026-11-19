/**
 * Random scenes for the reconcile fuzzers: a scene is plain data, `mutate` makes the kind of edit a real
 * app makes between renders, and `view` turns a scene into a UI tree. The same seed gives the same steps
 * everywhere, so the SDK fuzzer and the host fuzzer replay each other's failures.
 */
import {
  Box,
  Card,
  Column,
  Input,
  Page,
  Row,
  Scroll,
  SearchField,
  Select,
  Text,
  Wrap,
  component,
  type UiNode,
} from "../../core/sdk/index.ts"

export type Kind =
  | "column"
  | "row"
  | "wrap"
  | "box"
  | "card"
  | "page"
  | "scroll"
  | "text"
  | "select"
  | "input"
  | "search"
  | "compA"
  | "compB"

export type SceneNode = {
  /** Identity of this node across steps; keys and component seeds come from it. */
  readonly uid: number
  readonly kind: Kind
  readonly keyed: boolean
  readonly text: string
  readonly gap: number
  readonly children: readonly SceneNode[]
}

// Page, Scroll and the fields are what screens are made of, and the host builds them its own way.
const CONTAINERS: readonly Kind[] = ["column", "row", "wrap", "box", "card", "page", "scroll"]
const LEAVES: readonly Kind[] = ["text", "select", "input", "search", "compA", "compB"]
const KINDS: readonly Kind[] = [...CONTAINERS, ...LEAVES]

// mulberry32: small, fast and the same on every engine, so a seed reproduces a failure anywhere.
export const random = (seed: number): (() => number) => {
  let state = seed >>> 0

  return () => {
    state = (state + 0x6d2b79f5) >>> 0

    let t = state

    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Rand = () => number

const pick = <T>(rand: Rand, list: readonly T[]): T => list[Math.floor(rand() * list.length)]!

const isContainer = (kind: Kind) => CONTAINERS.includes(kind)

export const makeNode = (rand: Rand, uid: () => number, depth: number): SceneNode => {
  // The root stays a container, so every seed has a tree to change.
  const kind = depth === 0 ? pick(rand, CONTAINERS) : depth >= 3 ? pick(rand, LEAVES) : pick(rand, KINDS)
  const count = isContainer(kind) ? Math.floor(rand() * 4) : 0

  return {
    uid: uid(),
    kind,
    keyed: rand() < 0.6,
    text: `t${Math.floor(rand() * 5)}`,
    gap: Math.floor(rand() * 3) * 4,
    children: Array.from({ length: count }, () => makeNode(rand, uid, depth + 1)),
  }
}

/** One random edit somewhere in the scene: the kinds of change a real app makes between renders. */
export const mutate = (rand: Rand, uid: () => number, node: SceneNode, depth = 0): SceneNode => {
  const children = [...node.children]

  if (children.length && rand() < 0.6) {
    const index = Math.floor(rand() * children.length)

    children[index] = mutate(rand, uid, children[index]!, depth + 1)

    return { ...node, children }
  }

  const choice = Math.floor(rand() * 8)

  if (choice === 0 && isContainer(node.kind)) {
    children.splice(Math.floor(rand() * (children.length + 1)), 0, makeNode(rand, uid, depth + 1))

    return { ...node, children }
  }

  if (choice === 1 && children.length) {
    children.splice(Math.floor(rand() * children.length), 1)

    return { ...node, children }
  }

  if (choice === 2 && children.length > 1) {
    const [moved] = children.splice(Math.floor(rand() * children.length), 1)

    children.splice(Math.floor(rand() * (children.length + 1)), 0, moved!)

    return { ...node, children }
  }

  // A different type in the same place: a screen switch, a loading state, a ternary.
  if (choice === 3 && depth > 0) {
    const made = makeNode(rand, uid, depth)

    // The same component unkeyed in the same place is the same instance by design; a key makes it new.
    const sameComponent = made.kind === node.kind && (made.kind === "compA" || made.kind === "compB")

    return { ...made, keyed: node.keyed || sameComponent }
  }

  // Another component in the same place, as when a tab or a section changes.
  if (choice === 4 && (node.kind === "compA" || node.kind === "compB")) {
    return { ...node, uid: uid(), kind: node.kind === "compA" ? "compB" : "compA" }
  }

  if (choice === 5) return { ...node, text: `t${Math.floor(rand() * 5)}` }

  if (choice === 6) return { ...node, gap: Math.floor(rand() * 3) * 4 }

  if (choice === 7 && children.length) return { ...node, children: children.reverse() }

  return { ...node, text: `${node.text}+` }
}

// Each instance remembers the scene node it was set up for; a reused instance shows a stale uid.
const CompA = component<{ key?: string; uid: number; text: string }>((props) => {
  const born = props.uid

  return () => Column({ gap: 2 }, Text({ text: `A${born} ${props.text}` }))
})

const CompB = component<{ key?: string; uid: number; text: string }>((props) => {
  const born = props.uid

  return () => Row({ gap: 2 }, Text({ text: `B${born}` }), Text({ text: props.text }))
})

// Unkeyed components are matched by call order within their parent component (see the todo below),
// so the fuzzer keys them; everything else stays keyed or not at random.
const build = (node: SceneNode): UiNode => {
  const component = node.kind === "compA" || node.kind === "compB"
  // Some keys hold a slash or a percent sign, as folder paths and URLs do.
  const shapes = [`k${node.uid}`, `dir/${node.uid}`, `p%2F${node.uid}/x`]
  const key = node.keyed || component ? shapes[node.uid % shapes.length] : undefined
  const children = node.children.map(build)

  if (node.kind === "text") return Text({ key, text: node.text })

  if (node.kind === "compA") return CompA({ key, uid: node.uid, text: node.text })

  if (node.kind === "compB") return CompB({ key, uid: node.uid, text: node.text })

  if (node.kind === "select")
    return Select({ key, options: ["t0", "t1", "t2", "t3", "t4"], value: node.text.slice(0, 2) })

  if (node.kind === "input") return Input({ key, value: node.text })

  if (node.kind === "search") return SearchField({ key, value: node.text, placeholder: "find" })

  if (node.kind === "page")
    return Page({ key, padding: node.gap, header: Text({ text: `head ${node.text}` }) }, ...children)

  if (node.kind === "scroll") return Scroll({ key, gap: node.gap }, ...children)

  if (node.kind === "row") return Row({ key, gap: node.gap }, ...children)

  if (node.kind === "wrap") return Wrap({ key, gap: node.gap }, ...children)

  if (node.kind === "box") return Box({ key, padding: node.gap }, ...children)

  if (node.kind === "card") return Card({ key, padding: node.gap }, ...children)

  return Column({ key, gap: node.gap }, ...children)
}

export const view = (scene: SceneNode): UiNode => Column({ key: "root" }, build(scene))

/** The scene after each of `steps` edits, starting from the scene of `seed`. */
export const sceneSteps = (seed: number, steps: number): SceneNode[] => {
  const rand = random(seed)

  let next = 1

  const uid = () => next++
  const scenes = [makeNode(rand, uid, 0)]

  for (let step = 0; step < steps; step++) scenes.push(mutate(rand, uid, scenes.at(-1)!))

  return scenes
}
