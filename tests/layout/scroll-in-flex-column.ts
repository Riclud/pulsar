// window: 640x480
// expect-shown: Inside the scroll
import { App, Box, Column, Row, Scroll, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Row(
    { fill: true },
    Box({ width: 200, fillHeight: true, color: "#ddd" }),
    Column(
      { flex: 1, fillHeight: true, padding: 24, gap: 16 },
      Text({ text: "Header" }),
      Scroll({ flex: 1, fillWidth: true }, Text({ text: "Inside the scroll" })),
    ),
  )
})

app.run()
