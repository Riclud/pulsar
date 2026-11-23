// window: 900x700
// expect-shown: Filled sheet body
// expect-box: Filled sheet body height>=500
import { App, Column, Sheet, Text } from "../../core/sdk/index.ts"

const app = new App()

// ARK's media viewer: a fullscreen sheet whose content fills the height.
app.window("main").render(() => {
  return Column(
    { fill: true },
    Sheet(
      { open: true, title: "Viewer", fullscreen: true },
      Column(
        { fillWidth: true, fillHeight: true, color: "#101010" },
        Text({ text: "Filled sheet body", fillWidth: true, fillHeight: true }),
      ),
    ),
  )
})

app.run()
