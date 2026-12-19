import { Column, Row, Text, serialize, diffUiTrees } from "../../core/sdk/ui.ts"

const buildTree = (mark: number, count: number) => {
  return Column(
    { key: "list" },
    Array.from({ length: count }, (_, row) => {
      return Row(
        { key: `row-${row}`, gap: 8 },
        Text({ key: `i-${row}`, text: `Item ${row}` }),
        Text({ key: `s-${row}`, text: `score ${(row * 7 + mark) % 100}` }),
        mark === row % 10 ? Text({ key: `u-${row}`, text: "updated" }) : Text({ key: `u-${row}`, text: "same" }),
      )
    }),
  )
}

const engine = (
  globalThis as {
    __nervUi?: { diffRaw?: (a: unknown[], b: unknown[]) => unknown; render?: (l: string, n: unknown[]) => unknown }
  }
).__nervUi
const rounds = 50

let nodes = buildTree(0, 1000)
let previous: unknown[] | null = null
let sdkMs = 0
let walkMs = 0

for (let round = 1; round <= rounds; round++) {
  nodes = buildTree(round, 1000)

  let started = performance.now()
  const tree = serialize([nodes])
  const diff = previous ? diffUiTrees(previous, tree) : null

  void diff
  sdkMs += performance.now() - started

  if (engine?.render) {
    started = performance.now()
    engine.render("bench", [nodes])
    walkMs += performance.now() - started
  }

  previous = tree
}

console.log(`sdk serialize+diff: ${(sdkMs / rounds).toFixed(2)} ms/rerender`)
if (engine?.render) console.log(`engine render walk: ${(walkMs / rounds).toFixed(2)} ms/rerender`)
