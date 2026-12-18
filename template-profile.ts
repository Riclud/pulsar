import { Column, Row, Text, createUiRoot, renderUiRoot, type UiNode } from "./core/sdk/ui.ts"
import { __render, __template } from "./core/sdk/template.ts"

// What E is worth on the build phase: the same scene built plainly and through
// templates, for an all-rows-changed update and a 10-of-1000 one. The variants
// alternate inside one run so they share the machine's noise; each is reported
// by its median.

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

const textNode = (index: number, key: number, value: number) => {
  return {
    type: "text" as const,
    parent: 0,
    fixed: {},
    bindings: [
      { kind: "prop" as const, node: index, key: "key", index: key },
      { kind: "prop" as const, node: index, key: "text", index: value },
    ],
    childParts: [],
    factory: Text,
  }
}

const RowT = __template({
  nodes: [
    {
      type: "row",
      parent: -1,
      fixed: { gap: 8 },
      bindings: [{ kind: "prop", node: 0, key: "key", index: 0 }],
      childParts: [
        { kind: "node", index: 1 },
        { kind: "node", index: 2 },
        { kind: "node", index: 3 },
      ],
      factory: Row,
    },
    textNode(1, 1, 2),
    textNode(2, 3, 4),
    textNode(3, 5, 6),
  ],
  size: 7,
})

const score = (row: number, mark: number, allChanged: boolean): number => {
  return allChanged ? (row * 7 + mark) % 100 : (row * 7) % 100
}

const plainTree = (mark: number, count: number, allChanged: boolean): UiNode => {
  return Column(
    { key: "list" },
    Array.from({ length: count }, (_, row) => {
      return Row(
        { key: `row-${row}`, gap: 8 },
        Text({ key: `i-${row}`, text: `Item ${row}` }),
        Text({ key: `s-${row}`, text: `score ${score(row, mark, allChanged)}` }),
        Text({ key: `u-${row}`, text: mark === row % 10 ? "updated" : "same" }),
      )
    }),
  )
}

const templateTree = (mark: number, count: number, allChanged: boolean): UiNode => {
  const rows = Array.from({ length: count }, (_, row) => {
    return __render(RowT, [
      `row-${row}`,
      `i-${row}`,
      `Item ${row}`,
      `s-${row}`,
      `score ${score(row, mark, allChanged)}`,
      `u-${row}`,
      mark === row % 10 ? "updated" : "same",
    ])
  })

  return __render(ColumnT, [rows]) as UiNode
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)

  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}

const time = (work: () => unknown): number => {
  const started = performance.now()

  work()

  return performance.now() - started
}

const profile = (count: number): void => {
  const rounds = 40
  const warmup = 5

  const plainRoot = createUiRoot(
    () => [plainTree(0, count, true)],
    () => {},
  )
  const templateAll = createUiRoot(
    () => [templateTree(0, count, true)],
    () => {},
  )
  const templateTen = createUiRoot(
    () => [templateTree(0, count, false)],
    () => {},
  )

  renderUiRoot(plainRoot)
  renderUiRoot(templateAll)
  renderUiRoot(templateTen)

  const variants = [
    { label: "plain, all changed", root: plainRoot, all: true, templated: false },
    { label: "templates, all changed", root: templateAll, all: true, templated: true },
    { label: "plain, 10 changed", root: plainRoot, all: false, templated: false },
    { label: "templates, 10 changed", root: templateTen, all: false, templated: true },
  ]

  const samples = variants.map(() => [] as number[])

  for (let round = 1; round <= warmup + rounds; round++) {
    variants.forEach((variant, index) => {
      const elapsed = time(() => {
        if (variant.templated) renderUiRoot(variant.root)
        else plainTree(round, count, variant.all)
      })

      if (round > warmup) samples[index]!.push(elapsed)
    })
  }

  console.log(`${count} rows`)
  variants.forEach((variant, index) => {
    const values = samples[index]!
    const p10 = [...values].sort((a, b) => a - b)[Math.floor(values.length * 0.1)]!

    console.log(`  ${variant.label.padEnd(24)} median ${median(values).toFixed(2)} ms   p10 ${p10.toFixed(2)} ms`)
  })
}

profile(100)
profile(1000)
