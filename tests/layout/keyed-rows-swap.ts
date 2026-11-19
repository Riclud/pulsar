// window: 400x300
// expect-box: Танцы y>=36; Корзина y>=64
import { App, Column, Icon, Page, Row, Text, signal } from "../../core/sdk/index.ts"

const app = new App()
const name = signal("Приколы")

// ARK's folder tree: renaming a folder removes one keyed row and inserts another in its place.
setTimeout(() => name.set("Мемы"), 500)

const item = (label: string) => {
  return Row(
    {
      key: label,
      gap: 6,
      fillWidth: true,
      alignItems: "center",
      paddingLeft: 8,
      paddingY: 4,
      radius: 6,
      onClick: () => {},
    },
    Icon({ name: "folder", size: 18 }),
    Text({ text: label, size: 13, flex: 1 }),
  )
}

app.window("main").render(() => {
  return Column(
    { width: 240, fillHeight: true },
    Page({ fill: true, gap: 2, padding: 8 }, item(name.get()), item("Танцы"), item("Корзина")),
  )
})

app.run()
