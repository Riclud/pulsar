// window: 949x1028
// expect-shown: Tile 1
// known-bug: a Grid inside a Scroll gets height 0, so the scroll clips every card (Ark's library screen)
import {
  App,
  Card,
  Column,
  Grid,
  NavigationRail,
  Row,
  Scroll,
  SearchField,
  Spacer,
  Text,
} from "../../core/sdk/index.ts"

const app = new App()

app.window("main").render(() => {
  return Row(
    { fill: true },
    NavigationRail({
      items: [
        { label: "Import", icon: "file_download" },
        { label: "Library", icon: "photo_library" },
      ],
      index: 1,
      expanded: true,
      padding: 8,
    }),
    Column(
      { flex: 1, fillHeight: true, padding: 24, gap: 16 },
      Row(
        { gap: 12, fillWidth: true, alignItems: "center" },
        Text({ text: "Library", size: 24 }),
        Spacer({ fillWidth: true }),
        SearchField({ width: 280 }),
      ),
      Scroll(
        { flex: 1, fillWidth: true },
        Grid(
          { columns: "auto", minColumnWidth: 180, gap: 12, fillWidth: true },
          ...[1, 2, 3].map((n) =>
            Card({ key: `t${n}`, padding: 8 }, Column({ gap: 6, fillWidth: true }, Text({ text: `Tile ${n}` }))),
          ),
        ),
      ),
    ),
  )
})

app.run()
