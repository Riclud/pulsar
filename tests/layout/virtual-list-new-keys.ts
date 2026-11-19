// window: 640x480
// expect-shown: Row 1 of generation 2
// expect-box: Row 1 of generation 2 y<120
import { App, Column, Row, Text, VirtualList, signal } from "../../core/sdk/index.ts"

const app = new App()
const generation = signal(1)

// ARK regroups its tiles when the real width arrives, which gives every row a new key.
setTimeout(() => generation.set(2), 500)

app.window("main").render(() => {
  const gen = generation.get()
  const rows = Array.from({ length: 300 }, (_, n) => ({
    key: `${gen}-${n + 1}`,
    label: `Row ${n + 1} of generation ${gen}`,
  }))

  return Column(
    { fill: true, padding: 16, gap: 8 },
    Text({ text: "Header" }),
    Column(
      { flex: 1, fillWidth: true },
      VirtualList({
        items: rows,
        rowHeight: 100,
        keyOf: (row: { key: string }) => row.key,
        render: (row: { label: string }) => Row({ fillWidth: true }, Text({ text: row.label })),
        fill: true,
      }),
    ),
  )
})

app.run()
