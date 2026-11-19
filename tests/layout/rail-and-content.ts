// window: 800x480
// expect-shown: Content
// expect-box: Content x<300
// known-bug: an expanded NavigationRail shares the row with a flex sibling and takes half of it instead of its own width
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
