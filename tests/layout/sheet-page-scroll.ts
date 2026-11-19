// window: 900x700
// wheel: Row 3 900
// expect-shown: Row 30
import { App, Column, Page, Sheet, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Column(
    { fill: true },
    Sheet(
      { open: true, title: "File" },
      Page(
        { height: 400, fillWidth: true, gap: 8 },
        ...Array.from({ length: 30 }, (_, n) => Text({ key: `r${n}`, text: `Row ${n + 1}` })),
      ),
    ),
  )
})

app.run()
