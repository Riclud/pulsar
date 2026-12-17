import { Column, Row, Text, diffUiTrees, serialize } from "./core/sdk/ui.ts"

// Where a real rerender's JS time goes, per phase, at realistic sizes.
// A big list screen: 1000 rows. A typical update touches 10 of them.
// Under nerv the engine's own render path is metered beside the SDK one.

const nervUi = (
  globalThis as {
    __nervUi?: { render?: (label: string, nodes: unknown[]) => { kind: string; text: string } | null }
  }
).__nervUi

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

const profile = (count: number, label: string): void => {
  // The app's runtime keeps the last sent tree (`sentTrees` in app.ts) and
  // passes it back as `previous`: same object, so the engine can cache it.
  let previous = serialize([buildTree(0, count)])
  const rounds = 50
  const engine = nervUi?.render

  let buildMs = 0
  let serializeMs = 0
  let diffMs = 0
  let engineMs = 0
  let patchBytes = 0
  let engineBytes = 0

  if (engine) engine("profile", [buildTree(0, count)])

  const allStarted = performance.now()

  for (let round = 1; round <= rounds; round++) {
    let started = performance.now()
    const nodes = [buildTree(round, count)]

    buildMs += performance.now() - started

    started = performance.now()

    const next = serialize(nodes)

    serializeMs += performance.now() - started

    started = performance.now()

    const diff = diffUiTrees(previous, next) ?? []

    diffMs += performance.now() - started

    if (engine) {
      started = performance.now()

      const answer = engine("profile", nodes)

      engineMs += performance.now() - started
      // The second round is the first one with a tree to diff against.
      engineBytes = round === 2 ? (answer?.text.length ?? 0) : engineBytes
    }

    if (round === 1) {
      // Metering, outside the timed phase: the size of what goes on the wire.
      const list = "raw" in diff ? JSON.parse(diff.raw) : diff

      patchBytes = JSON.stringify(list).length
    }

    previous = next
  }

  const total = (performance.now() - allStarted) / rounds

  const parts = [
    `build ${((buildMs / rounds) * 1000).toFixed(0)}us`,
    `serialize ${((serializeMs / rounds) * 1000).toFixed(0)}us`,
    `diff ${((diffMs / rounds) * 1000).toFixed(0)}us`,
  ]

  if (engine) parts.push(`engine render ${((engineMs / rounds) * 1000).toFixed(0)}us, engine patch ~${engineBytes}B`)

  console.log(
    `${label}: ${parts.join(", ")}, paired total ${(total * 1000).toFixed(0)}us/rerender, sdk patch ~${(patchBytes / rounds).toFixed(0)}B`,
  )
}

profile(100, " 100 rows")
profile(1000, "1000 rows")
