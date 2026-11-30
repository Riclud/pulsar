import { describe, expect, test } from "bun:test"
import { Video, dispatchUiEvent, serialize } from "./ui.ts"

describe("Video", () => {
  test("its options become props and its handlers become events", () => {
    const node = Video({
      source: "a.mp4",
      muted: true,
      loop: true,
      autoplay: true,
      paused: false,
      fillMode: "cover",
      position: 4000,
      onProgress: () => {},
      onEnded: () => {},
    })

    expect(node.type).toBe("video")
    expect(node.props).toEqual({
      source: "a.mp4",
      muted: true,
      loop: true,
      autoplay: true,
      paused: false,
      fillMode: "cover",
      position: 4000,
    })
    expect(node.events).toEqual(["progress", "ended"])
    expect((serialize([node])[0] as { type: string }).type).toBe("video")
  })

  test("ended and error reach their handlers", () => {
    const seen: string[] = []
    const node = Video({
      source: "a.mp4",
      onEnded: () => seen.push("ended"),
      onError: (message) => seen.push(`error:${message}`),
    })

    dispatchUiEvent(node.id, "ended", undefined)
    dispatchUiEvent(node.id, "error", "no such file")

    expect(seen).toEqual(["ended", "error:no such file"])
  })

  test("progress hands over the position and the duration", () => {
    const seen: Array<{ position: number; duration: number }> = []
    const node = Video({ source: "a.mp4", onProgress: (progress) => seen.push(progress) })

    dispatchUiEvent(node.id, "progress", { position: 1500, duration: 20000 })
    dispatchUiEvent(node.id, "progress", undefined)

    expect(seen).toEqual([
      { position: 1500, duration: 20000 },
      { position: 0, duration: 0 },
    ])
  })
})
