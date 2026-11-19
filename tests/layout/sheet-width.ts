// window: 1000x700
// expect-shown: Wide sheet body
// expect-box: Wide sheet body width>=600
// known-bug: Sheet ignores width and stays about 560 px wide
import { App, Column, Sheet, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Column(
    { fill: true },
    Text({ text: "Under the sheet" }),
    Sheet({ open: true, title: "Sheet", width: 800 }, Text({ text: "Wide sheet body", fillWidth: true })),
  )
})

app.run()
