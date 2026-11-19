// window: 800x480
// expect-shown: Content
// expect-box: Content x<300
import { App, Column, NavigationRail, Row, Text } from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Row(
    { fill: true },
    NavigationRail({
      items: [
        { label: "Import", icon: "file_download" },
        { label: "Library", icon: "photo_library" },
      ],
      index: 0,
      expanded: true,
    }),
    Column({ flex: 1, fillHeight: true, padding: 24 }, Text({ text: "Content" })),
  )
})

app.run()
