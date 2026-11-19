import { expect, test } from "bun:test"
import { App } from "./app.ts"
import { Card, Column, Text, clickEvent, dispatchWindowEvent, type ClickEvent, type MarqueeEvent } from "./ui.ts"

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

test("a marquee over a node hands it the keys under the band, and a bare event reads as an empty band", () => {
  const bands: MarqueeEvent[] = []
  const app = new App()

  app.onSendUi = () => {}
  app.renderWindow("main", () =>
    Column(
      { key: "grid", onMarquee: (band) => bands.push(band) },
      Card({ key: "a", selectKey: "f:1" }, Text({ text: "a" })),
    ),
  )

  dispatchWindowEvent("main", "/grid", "marquee", { keys: ["f:1", 2], additive: true, done: false })
  dispatchWindowEvent("main", "/grid", "marquee", undefined)

  expect(bands).toEqual([
    { keys: ["f:1", "2"], additive: true, done: false },
    { keys: [], additive: false, done: false },
  ])
})
