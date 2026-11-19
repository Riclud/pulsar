import { expect, spyOn, test } from "bun:test"
import { App } from "./app.ts"
import { Column, Text, component } from "./ui.ts"

test("calling one component twice in a parent without keys warns once, and keys silence it", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {})
  const Line = component<{ key?: string; text: string }>((props) => () => Text({ text: props.text }))
  const Keyed = component<{ key?: string; text: string }>((props) => () => Text({ text: props.text }))
  const app = new App()

  app.onSendUi = () => {}
  app.renderWindow("main", () => {
    return Column(
      {},
      Line({ text: "a" }),
      Line({ text: "b" }),
      Line({ text: "c" }),
      Keyed({ key: "x", text: "x" }),
      Keyed({ key: "y", text: "y" }),
    )
  })

  const unkeyed = warn.mock.calls.filter(([message]) => String(message).includes("without a key"))

  expect(unkeyed).toHaveLength(1)

  warn.mockRestore()
})
