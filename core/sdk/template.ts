import type { UiChild, UiNode, UiNodeType } from "./ui.ts"

export type SlotBinding =
  | { kind: "prop"; node: number; key: string; index: number }
  | { kind: "event"; node: number; name: string; index: number }
  | { kind: "children"; node: number; index: number }
  | { kind: "spread"; node: number; index: number }

export type ChildPart = { kind: "node"; index: number } | { kind: "slot"; index: number }

export interface TemplateNodeSpec {
  type: UiNodeType
  parent: number
  fixed: Record<string, unknown>
  bindings: SlotBinding[]
  childParts: ChildPart[]
  factory: unknown
  direct?: boolean
}

export interface TemplateSpec {
  nodes: TemplateNodeSpec[]
  size: number
}

export interface Template {
  id: number
  nodes: TemplateNodeSpec[]
  owners: number[]
  direct: boolean[]
  size: number
}

export interface TemplateState {
  values: unknown[]
  nodes: Array<UiNode | null>
  dirty: Uint8Array
  generation: number
  built: boolean
}

export interface TemplateHost {
  templates: Map<Template, Map<string, TemplateState>>
  templateGeneration: number
}

export type NodeFactory = (props: Record<string, unknown>, ...children: UiChild[]) => UiNode

export type NodeBuilder = (type: UiNodeType, props: Record<string, unknown>, children: UiChild[]) => UiNode

let nodeBuilder: NodeBuilder | null = null

export const setNodeBuilder = (build: NodeBuilder | null): void => {
  nodeBuilder = build
}

let nextTemplateID = 1

let templateHost: TemplateHost | null = null

const rowScope: Array<string | number> = []

export const __template = (spec: TemplateSpec): Template => {
  const owners: number[] = []
  const direct: boolean[] = []

  spec.nodes.forEach((node, index) => {
    for (const binding of node.bindings) {
      owners[binding.index] = index
      if (binding.kind === "event") direct[index] = false
    }

    direct[index] = direct[index] !== false && node.direct === true
  })

  return { id: nextTemplateID++, nodes: spec.nodes, owners, direct, size: spec.size }
}

export const __render = (template: Template, values: unknown[]): UiNode | null => {
  const host = templateHost

  if (!host) return buildTemplate(template, values)

  const states = host.templates.get(template) ?? new Map<string, TemplateState>()

  host.templates.set(template, states)

  const key = claimKey(host, template, rowScope.join("/"))

  let state = states.get(key)

  if (!state) {
    state = {
      values: [],
      nodes: new Array<UiNode | null>(template.nodes.length).fill(null),
      dirty: new Uint8Array(template.nodes.length),
      generation: host.templateGeneration,
      built: false,
    }

    states.set(key, state)
  }

  state.generation = host.templateGeneration

  return fillTemplate(template, state, values)
}

export const setTemplateHost = (host: TemplateHost | null): TemplateHost | null => {
  const previous = templateHost

  templateHost = host

  return previous
}

export const withRowScope = <T>(scope: string | number, run: () => T): T => {
  rowScope.push(scope)

  try {
    return run()
  } finally {
    rowScope.pop()
  }
}

const pruneStates = (states: Map<string, TemplateState>, generation: number): void => {
  for (const [key, state] of states) {
    if (state.generation !== generation) states.delete(key)
  }
}

export const pruneTemplates = (host: TemplateHost): void => {
  for (const [template, states] of host.templates) {
    pruneStates(states, host.templateGeneration)

    if (states.size === 0) host.templates.delete(template)
  }
}

interface TemplateClaim {
  generation: number
  counts: Map<string, number>
}

const claims = new WeakMap<TemplateHost, Map<Template, TemplateClaim>>()

const claimKey = (host: TemplateHost, template: Template, base: string): string => {
  let byTemplate = claims.get(host)

  if (!byTemplate) {
    byTemplate = new Map()
    claims.set(host, byTemplate)
  }

  let claim = byTemplate.get(template)

  if (!claim || claim.generation !== host.templateGeneration) {
    claim = { generation: host.templateGeneration, counts: new Map() }
    byTemplate.set(template, claim)
  }

  const ordinal = claim.counts.get(base) ?? 0

  claim.counts.set(base, ordinal + 1)

  return `${base}#${ordinal}`
}

const applyValues = (template: Template, state: TemplateState, values: unknown[]): boolean => {
  let changed = false

  for (let index = 0; index < values.length; index++) {
    const next = values[index]

    if (sameSlot(state.values[index], next)) continue

    state.values[index] = next
    markDirty(template, state, template.owners[index] ?? 0)
    changed = true
  }

  return changed
}

const fillTemplate = (template: Template, state: TemplateState, values: unknown[]): UiNode | null => {
  let dirty = !state.built

  if (state.built) {
    dirty = applyValues(template, state, values)
  } else {
    state.values = values.slice()

    for (let node = 0; node < template.nodes.length; node++) state.dirty[node] = 1
  }

  if (!dirty) return state.nodes[0] ?? null

  for (let node = template.nodes.length - 1; node >= 0; node--) {
    if (!state.dirty[node]) continue

    state.nodes[node] = rebuildNode(template, state, node)
    state.dirty[node] = 0
  }

  state.built = true

  return state.nodes[0] ?? null
}

const buildTemplate = (template: Template, values: unknown[]): UiNode | null => {
  const state: TemplateState = {
    values: values.slice(),
    nodes: new Array<UiNode | null>(template.nodes.length).fill(null),
    dirty: new Uint8Array(template.nodes.length),
    generation: 0,
    built: false,
  }

  for (let index = template.nodes.length - 1; index >= 0; index--) {
    state.nodes[index] = rebuildNode(template, state, index)
  }

  return state.nodes[0] ?? null
}

const markDirty = (template: Template, state: TemplateState, start: number): void => {
  for (let node = start; node >= 0; node = template.nodes[node]?.parent ?? -1) {
    if (state.dirty[node]) return

    state.dirty[node] = 1
  }
}

const eventKey = (name: string): string => {
  return `on${name.charAt(0).toUpperCase()}${name.slice(1)}`
}

const rebuildNode = (template: Template, state: TemplateState, index: number): UiNode => {
  const spec = template.nodes[index] as TemplateNodeSpec
  const props: Record<string, unknown> = { ...spec.fixed }

  for (const binding of spec.bindings) {
    if (binding.node !== index) continue

    const value = state.values[binding.index]

    if (binding.kind === "prop") props[binding.key] = value
    else if (binding.kind === "event") props[eventKey(binding.name)] = value
    else if (binding.kind === "spread") Object.assign(props, value)
  }

  const children: UiChild[] = spec.childParts.map((part) => {
    if (part.kind === "node") return state.nodes[part.index] as UiChild

    return state.values[part.index] as UiChild
  })

  if (template.direct[index] && nodeBuilder) return nodeBuilder(spec.type, props, children)

  const factory = spec.factory as NodeFactory

  return factory(props, ...children)
}

const sameSlot = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false

  for (let index = 0; index < a.length; index++) {
    if (!Object.is(a[index], b[index])) return false
  }

  return true
}
