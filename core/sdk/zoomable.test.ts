import { describe, expect, test } from "bun:test"
import { Zoomable, dispatchUiEvent } from "./ui.ts"

describe("Zoomable", () => {
  test("zoom and tap reach their handlers", () => {
    const seen: string[] = []
    const node = Zoomable({
      doubleTapScale: 3,
      onZoom: (scale) => seen.push(`zoom:${scale}`),
      onTap: () => seen.push("tap"),
    })

    expect(node.events).toEqual(["zoom", "tap"])
    expect(node.props).toEqual({ doubleTapScale: 3 })

    dispatchUiEvent(node.id, "zoom", 2)
    dispatchUiEvent(node.id, "tap", undefined)

    expect(seen).toEqual(["zoom:2", "tap"])
  })
})
