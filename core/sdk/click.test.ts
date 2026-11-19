import { expect, test } from "bun:test"
import { App } from "./app.ts"
import { Card, Text, clickEvent, dispatchWindowEvent, type ClickEvent } from "./ui.ts"

test("a click hands the handler its modifiers and double flag, and a bare click reads as a plain one", () => {
  const seen: ClickEvent[] = []
  const app = new App()

  app.onSendUi = () => {}
  app.renderWindow("main", () => Card({ key: "tile", onClick: (event) => seen.push(event) }, Text({ text: "x" })))

  dispatchWindowEvent("main", "/tile", "click", { ctrl: true, shift: false, alt: false, meta: false, double: true })
  dispatchWindowEvent("main", "/tile", "click", undefined)

  expect(seen).toEqual([
    { ctrl: true, shift: false, alt: false, meta: false, double: true },
    { ctrl: false, shift: false, alt: false, meta: false, double: false },
  ])
  expect(clickEvent({ shift: 1 })).toEqual({ ctrl: false, shift: false, alt: false, meta: false, double: false })
})
