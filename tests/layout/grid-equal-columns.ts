// window: 680x400
// expect-box: Short width>=190; A much longer caption than the others width>=190; Short y=24; Tall y=24
import { App, Card, Column, Grid, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Column(
    { fill: true, padding: 16 },
    Grid(
      { columns: "auto", minColumnWidth: 180, gap: 12, fillWidth: true },
      Card({ key: "a", padding: 8 }, Text({ text: "Short", fillWidth: true })),
      Card({ key: "b", padding: 8 }, Text({ text: "A much longer caption than the others", fillWidth: true })),
      Card(
        { key: "c", padding: 8 },
        Column(
          { gap: 4, fillWidth: true },
          Text({ text: "Tall", fillWidth: true }),
          Text({ text: "second line" }),
          Text({ text: "third line" }),
        ),
      ),
    ),
  )
})

app.run()
