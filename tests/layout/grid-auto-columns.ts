// window: 640x480
// expect-shown: Tile 1, Tile 4
// expect-box: Tile 2 x>100
import { App, Card, Column, Grid, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Column(
    { fill: true, padding: 16 },
    Grid(
      { columns: "auto", minColumnWidth: 140, gap: 12, fillWidth: true },
      ...[1, 2, 3, 4].map((n) => Card({ key: `t${n}`, padding: 8 }, Text({ text: `Tile ${n}` }))),
    ),
  )
})

app.run()
