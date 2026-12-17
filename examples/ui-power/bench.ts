import { Column, Row, Text, diffUiTrees, serialize } from "../../core/sdk/ui.ts"

const nervUi = (
  globalThis as {
    __nervUi?: { render?: (label: string, nodes: unknown[]) => { kind: string; text: string } | null }
  }
).__nervUi

const ROWS = 2000
const ROUNDS = 20

const tree = (tick: number) => {
  return [
    Column(
      { key: "list" },
      Array.from({ length: ROWS }, (_, row) => {
        return Row(
          { key: `row-${row}`, gap: 8 },
          Text({ key: `i-${row}`, text: `Item ${row}` }),
          Text({ key: `s-${row}`, text: `score ${(row + tick) % 100}` }),
          Text({ key: `u-${row}`, text: tick % 5 === row % 5 ? "updated" : "same" }),
        )
      }),
    ),
  ]
}

const engine = nervUi?.render

let previous = serialize(tree(0) as never)

if (engine) engine("power", tree(0))

let buildMs = 0
let serializeMs = 0
let diffMs = 0
let engineMs = 0
let sdkBytes = 0
let engineBytes = 0

const started = performance.now()

for (let round = 1; round <= ROUNDS; round++) {
  let at = performance.now()
  const nodes = tree(round)

  buildMs += performance.now() - at

  at = performance.now()
  const next = serialize(nodes as never)

  serializeMs += performance.now() - at

  at = performance.now()
  const diff = diffUiTrees(previous, next)

  diffMs += performance.now() - at

  sdkBytes += "raw" in (diff ?? {}) ? ((diff as { raw: string }).raw.length) : JSON.stringify(diff ?? []).length

  if (engine) {
    at = performance.now()
    const answer = engine("power", nodes)

    engineMs += performance.now() - at
    engineBytes += answer?.text.length ?? 0
  }

  previous = next
}

const per = (total: number) => (total / ROUNDS).toFixed(2)
const kb = (total: number) => (total / ROUNDS / 1024).toFixed(1)

console.log(`engine: ${engine ? "nerv render" : "none (bun only runs the sdk)"}`)
console.log(`build      ${per(buildMs)} ms`)
console.log(`serialize  ${per(serializeMs)} ms  (old path, part 1)`)
console.log(`diff       ${per(diffMs)} ms  (old path, part 2)`)
console.log(`old total  ${per(serializeMs + diffMs)} ms, patch ${kb(sdkBytes)} KiB`)

if (engine) console.log(`new total  ${per(engineMs)} ms, patch ${kb(engineBytes)} KiB`)

console.log(`whole run  ${per(performance.now() - started)} ms`)
