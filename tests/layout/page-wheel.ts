// window: 640x400
// wheel: Row 3 900
// expect-shown: Row 30
import { App, Page, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Page(
    { fill: true, gap: 8 },
    ...Array.from({ length: 30 }, (_, n) => Text({ key: `r${n}`, text: `Row ${n + 1}` })),
  )
})

app.run()
