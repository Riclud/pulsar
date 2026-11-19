import { expect, test } from "bun:test"
import { App } from "./app.ts"
import { signal } from "./reactive.ts"
import { Column, Row, Text, component, type UiPatch } from "./ui.ts"

type Sent = { type: string; path: string; props: Record<string, unknown>; children?: Sent[] }

const texts = (nodes: Sent[]): string[] => {
  return nodes.flatMap((node) => [
    ...(typeof node.props.text === "string" ? [node.props.text] : []),
    ...texts(node.children ?? []),
  ])
}

const locate = (nodes: Sent[], path: string): { list: Sent[]; index: number } | null => {
  for (let index = 0; index < nodes.length; index++) {
    if (nodes[index]!.path === path) return { list: nodes, index }

    const inner = locate(nodes[index]!.children ?? [], path)

    if (inner) return inner
  }

  return null
}

const apply = (tree: Sent[], patch: UiPatch) => {
  const at = locate(tree, patch.path)

  if (!at) throw new Error(`unknown node ${patch.path}`)

  if (patch.op) throw new Error(`unexpected ${patch.op}`)

  const node = structuredClone(patch.node) as unknown as Sent

  if (patch.shallow) node.children = at.list[at.index]!.children

  at.list[at.index] = node
}

// ARK switches screens this way: different components, no keys, each with its own state and the same root type.
test("swapping unkeyed screens with the same root type leaves nothing of the previous screen", async () => {
  const section = signal<"import" | "library" | "duplicates">("import")

  const ImportScreen = component(() => {
    const draft = signal("draft")

    return () =>
      Column(
        { gap: 16 },
        Text({ text: "Import" }),
        Row({ gap: 8 }, Text({ text: draft.get() }), Text({ text: "Pick" })),
      )
  })

  const LibraryScreen = component(() => {
    return () =>
      Column(
        { gap: 16 },
        Row({ gap: 12 }, Text({ text: "Library" }), Text({ text: "Search" })),
        Column({}, Text({ text: "Tile 1" }), Text({ text: "Tile 2" })),
      )
  })

  const DuplicatesScreen = component(() => {
    return () => Column({ gap: 16 }, Text({ text: "Duplicates" }), Text({ text: "Saved 565 B" }))
  })

  const app = new App()

  let host: Sent[] = []

  app.onSendUi = (_label, tree) => {
    host = structuredClone(tree) as Sent[]
  }

  app.onSendUiPatch = (_label, patches) => {
    for (const patch of patches) apply(host, patch)
  }

  app.renderWindow("main", () => {
    const current = section.get()

    return Row(
      {},
      Text({ text: "rail" }),
      current === "import" ? ImportScreen({}) : current === "library" ? LibraryScreen({}) : DuplicatesScreen({}),
    )
  })

  for (const next of ["library", "duplicates", "import", "duplicates", "library"] as const) {
    section.set(next)
    await Promise.resolve()
    await Promise.resolve()
  }

  expect(texts(host)).toEqual(["rail", "Library", "Search", "Tile 1", "Tile 2"])
})
