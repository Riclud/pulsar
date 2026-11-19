import { expect, test } from "bun:test"
import { layoutOutline, layoutTree, presenceOf, type Rect } from "./layout.ts"

const box = (x: number, y: number, width: number, height: number, shown: Rect | null = { x, y, width, height }) => {
  return { x, y, width, height, visible: true, opacity: 1, shown }
}

test("a node's presence says why it is off screen", () => {
  expect(presenceOf(null)).toBe("no item")
  expect(presenceOf({ ...box(0, 0, 10, 10), visible: false })).toBe("hidden")
  expect(presenceOf({ ...box(0, 0, 10, 10), opacity: 0 })).toBe("transparent")
  expect(presenceOf(box(0, 0, 100, 0, null))).toBe("empty")
  expect(presenceOf(box(0, 500, 100, 20, null))).toBe("clipped")
  expect(presenceOf(box(0, 0, 100, 40, { x: 0, y: 0, width: 100, height: 10 }))).toBe("partly")
  expect(presenceOf(box(0, 0, 100, 40))).toBe("shown")
})

test("the outline gives each node its box and marks only what is not fully on screen", () => {
  const tree = layoutTree([
    {
      type: "scroll",
      path: "/0",
      props: {},
      box: box(0, 80, 400, 900),
      children: [
        {
          type: "grid",
          path: "/0/0",
          props: {},
          box: box(0, 80, 400, 0, null),
          children: [{ type: "text", path: "/0/0/0", props: { text: "Tile 1" }, box: box(0, 80, 40, 20, null) }],
        },
      ],
    },
  ])

  expect(layoutOutline(tree)).toEqual([
    "scroll [0,80 400×900]  /0",
    "  grid [0,80 400×0] EMPTY  /0/0",
    '    text "Tile 1" [0,80 40×20] CLIPPED  /0/0/0',
  ])
})
