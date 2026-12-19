import { expect, test } from "bun:test"
import { __render, __template } from "./template.ts"
import { transform } from "./template-transform.ts"
import { Column, Row, Text, createUiRoot, renderUiRoot, serialize, type UiNode } from "./ui.ts"

const ColumnT = __template({
  nodes: [
    {
      type: "column",
      parent: -1,
      fixed: { key: "list" },
      bindings: [{ kind: "children", node: 0, index: 0 }],
      childParts: [{ kind: "slot", index: 0 }],
      factory: Column,
    },
  ],
  size: 1,
})

const RowT = __template({
  nodes: [
    {
      type: "row",
      parent: -1,
      fixed: { gap: 8 },
      bindings: [
        { kind: "prop", node: 0, key: "key", index: 0 },
        { kind: "children", node: 0, index: 1 },
        { kind: "children", node: 0, index: 2 },
      ],
      childParts: [
        { kind: "slot", index: 1 },
        { kind: "slot", index: 2 },
      ],
      factory: Row,
    },
  ],
  size: 3,
})

const TextT = __template({
  nodes: [
    {
      type: "text",
      parent: -1,
      fixed: {},
      bindings: [
        { kind: "prop", node: 0, key: "key", index: 0 },
        { kind: "prop", node: 0, key: "text", index: 1 },
      ],
      childParts: [],
      factory: Text,
      direct: true,
    },
  ],
  size: 2,
})

const plainScene = (mark: number, rows: number): UiNode => {
  return Column(
    { key: "list" },
    Array.from({ length: rows }, (_, row) => {
      return Row(
        { key: `row-${row}`, gap: 8 },
        Text({ key: `s-${row}`, text: `score ${row}` }),
        Text({ key: `u-${row}`, text: mark === row ? "updated" : "same" }),
      )
    }),
  )
}

const templateScene = (mark: number, rows: number): UiNode => {
  const children = Array.from({ length: rows }, (_, row) => {
    return __render(RowT, [
      `row-${row}`,
      __render(TextT, [`s-${row}`, `score ${row}`]),
      __render(TextT, [`u-${row}`, mark === row ? "updated" : "same"]),
    ])
  })

  return __render(ColumnT, [children]) as UiNode
}

const renumber = (id: number, ids: Map<number, number>): number => {
  if (!ids.has(id)) ids.set(id, ids.size + 1)

  return ids.get(id)!
}

const normalize = (value: unknown, ids = new Map<number, number>()): unknown => {
  if (Array.isArray(value)) return value.map((item) => normalize(item, ids))
  if (typeof value !== "object" || value === null) return value

  const out: Record<string, unknown> = {}

  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = key === "id" && typeof item === "number" ? renumber(item, ids) : normalize(item, ids)
  }

  return out
}

test("the templated tree serializes like the plain one", () => {
  for (const mark of [0, 3]) {
    expect(normalize(serialize([templateScene(mark, 5)]))).toEqual(normalize(serialize([plainScene(mark, 5)])))
  }
})

test("a null children slot keeps the plain tree's shape", () => {
  const ConditionalT = __template({
    nodes: [
      {
        type: "column",
        parent: -1,
        fixed: {},
        bindings: [{ kind: "children", node: 0, index: 0 }],
        childParts: [{ kind: "slot", index: 0 }],
        factory: Column,
      },
    ],
    size: 1,
  })

  const plain = Column({}, true ? Text({ text: "x" }) : null, null)
  const templated = __render(ConditionalT, [true ? Text({ text: "x" }) : null, null]) as UiNode

  expect(normalize(serialize([templated]))).toEqual(normalize(serialize([plain])))
})

test("a rerender rebuilds only the rows whose slots changed", () => {
  let mark = 0
  const root = createUiRoot(
    () => [templateScene(mark, 4)],
    () => {},
  )

  const first = renderUiRoot(root)[0] as UiNode
  const before = first.children as UiNode[]

  mark = 2

  const second = renderUiRoot(root)[0] as UiNode
  const after = second.children as UiNode[]

  expect(after[0]).not.toBe(before[0])
  expect(after[1]).toBe(before[1])
  expect(after[2]).not.toBe(before[2])
  expect(after[3]).toBe(before[3])
})

test("an unchanged rerender returns the same root node", () => {
  const root = createUiRoot(
    () => [templateScene(2, 4)],
    () => {},
  )

  const first = renderUiRoot(root)[0]

  expect(renderUiRoot(root)[0]).toBe(first)
})

test("an event slot reaches the handler of the latest render", () => {
  const calls: string[] = []

  const ClickT = __template({
    nodes: [
      {
        type: "row",
        parent: -1,
        fixed: {},
        bindings: [{ kind: "event", node: 0, name: "click", index: 0 }],
        childParts: [],
        factory: Row,
      },
    ],
    size: 1,
  })

  let handler = () => calls.push("first")
  const root = createUiRoot(
    () => [__render(ClickT, [handler])!],
    () => {},
  )

  ;(renderUiRoot(root)[0] as UiNode).callbacks?.click?.(undefined)

  handler = () => calls.push("second")

  const second = renderUiRoot(root)[0] as UiNode

  second.callbacks?.click?.(undefined)

  expect(calls).toEqual(["first", "second"])
})

test("a spread slot applies over the fixed props in slot order", () => {
  const SpreadT = __template({
    nodes: [
      {
        type: "text",
        parent: -1,
        fixed: { text: "fixed", color: "#111111" },
        bindings: [
          { kind: "spread", node: 0, index: 0 },
          { kind: "prop", node: 0, key: "color", index: 1 },
        ],
        childParts: [],
        factory: Text,
      },
    ],
    size: 2,
  })

  const node = __render(SpreadT, [{ color: "#222222", strike: true }, "#333333"]) as UiNode

  expect(node.props).toMatchObject({ text: "fixed", color: "#333333", strike: true })
})

test("without a component context every call builds a fresh tree", () => {
  const a = __render(TextT, ["k", "x"])
  const b = __render(TextT, ["k", "x"])

  expect(a).not.toBe(b)
})

test("a nested template rebuilds its children before the parent", () => {
  const NestedT = __template({
    nodes: [
      {
        type: "row",
        parent: -1,
        fixed: {},
        bindings: [{ kind: "prop", node: 0, key: "gap", index: 0 }],
        childParts: [{ kind: "node", index: 1 }],
        factory: Row,
      },
      {
        type: "text",
        parent: 0,
        fixed: {},
        bindings: [{ kind: "prop", node: 1, key: "text", index: 1 }],
        childParts: [],
        factory: Text,
      },
    ],
    size: 2,
  })

  let text = "a"
  const root = createUiRoot(
    () => [__render(NestedT, [8, text])!],
    () => {},
  )

  renderUiRoot(root)
  text = "b"

  const second = renderUiRoot(root)[0] as UiNode

  expect((second.children as UiNode[])[0]!.props.text).toBe("b")
  expect(second.props.gap).toBe(8)
})

const runModule = (code: string, scope: Record<string, unknown>, names: string[]): Record<string, unknown> => {
  const body = code.replace(/^import .*$/gm, "").replace(/\bexport /g, "")
  const factory = new Function(...Object.keys(scope), `${body}\nreturn { ${names.join(", ")} }`)

  return factory(...Object.values(scope)) as Record<string, unknown>
}

test("the transformed source renders like the plain source", () => {
  const source = `
import { Row, Text } from "pulsar"
export const scene = (mark) =>
  Row({ gap: 8 }, Text({ key: "a", text: "fixed" }), Text({ key: "b", text: mark === 1 ? "updated" : "same" }))
`
  const { code, changed } = transform(source, "scene.ts")

  expect(changed).toBe(true)

  const plain = runModule(source, { Row, Text }, ["scene"]).scene as (mark: number) => UiNode
  const templated = runModule(code, { Row, Text, __template, __render }, ["scene"]).scene as (mark: number) => UiNode

  for (const mark of [0, 1]) {
    expect(normalize(serialize([templated(mark)]))).toEqual(normalize(serialize([plain(mark)])))
  }
})
