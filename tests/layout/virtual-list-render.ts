// window: 640x480
// expect-shown: Row 1
// expect-box: Row 1 y<120
import { App, Column, Row, Text, VirtualList } from "../../core/sdk/index.ts"

const app = new App()
const rows = Array.from({ length: 300 }, (_, n) => ({ ID: n + 1 }))

app.window("main").render(() => {
  return Column(
    { fill: true, padding: 16, gap: 8 },
    Text({ text: "Header" }),
    Column(
      { flex: 1, fillWidth: true },
      VirtualList({
        items: rows,
        rowHeight: 100,
        keyOf: (row: { ID: number }) => row.ID,
        render: (row: { ID: number }) => Row({ fillWidth: true }, Text({ text: `Row ${row.ID}` })),
        fill: true,
      }),
    ),
  )
})

app.run()
