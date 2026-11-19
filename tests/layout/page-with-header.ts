// window: 640x400
// expect-shown: Page header, Row 1
// expect-box: Row 1 y<200
import { App, Column, Page, Row, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Row(
    { fill: true },
    Column(
      { flex: 1, fillHeight: true },
      Page(
        { fill: true, padding: 16, gap: 8, header: Text({ text: "Page header" }) },
        ...Array.from({ length: 40 }, (_, n) => Text({ key: `r${n}`, text: `Row ${n + 1}` })),
      ),
    ),
  )
})

app.run()
