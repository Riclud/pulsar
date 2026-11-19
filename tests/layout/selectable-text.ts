// window: 640x480
// expect-shown: Selectable title, Plain title
import { App, Column, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Column(
    { fill: true, padding: 16, gap: 8 },
    Text({ text: "Selectable title", selectable: true }),
    Text({ text: "Plain title" }),
  )
})

app.run()
