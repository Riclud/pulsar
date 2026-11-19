/** Geometry of the rendered tree, as `tree` with `geometry: true` reports it, and its readable forms. */

export type Rect = {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export type Box = Rect & {
  readonly visible: boolean
  readonly opacity: number
  /** The part that reaches the screen after clipping by ancestors and the window; null when none does. */
  readonly shown: Rect | null
}

export type LayoutNode = {
  readonly type: string
  readonly path: string
  readonly label: string | null
  readonly box: Box | null
  readonly children: readonly LayoutNode[]
}

/** Why a node is not on screen, or "shown"; the first thing to look at in a layout bug. */
export type Presence = "shown" | "partly" | "no item" | "hidden" | "transparent" | "empty" | "clipped"

const LABEL_KEYS = ["text", "title", "label", "placeholder", "a11yLabel"] as const

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const num = (value: unknown) => {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

const rectOf = (value: unknown): Rect | null => {
  if (!isRecord(value)) return null

  return { x: num(value.x), y: num(value.y), width: num(value.width), height: num(value.height) }
}

const boxOf = (value: unknown): Box | null => {
  const rect = rectOf(value)

  if (!rect || !isRecord(value)) return null

  return {
    ...rect,
    visible: value.visible !== false,
    opacity: typeof value.opacity === "number" ? value.opacity : 1,
    shown: rectOf(value.shown),
  }
}

const labelOf = (props: Record<string, unknown>) => {
  const label = LABEL_KEYS.map((key) => props[key]).find((value) => typeof value === "string" && value.length > 0)

  return typeof label === "string" ? label : null
}

/** The reply of `tree` with geometry, reduced to what layout needs. */
export const layoutTree = (value: unknown): LayoutNode[] => {
  if (!Array.isArray(value)) return []

  return value.filter(isRecord).map((node) => {
    const props = isRecord(node.props) ? node.props : {}

    return {
      type: String(node.type ?? "?"),
      path: String(node.path ?? ""),
      label: labelOf(props),
      box: boxOf(node.box),
      children: layoutTree(node.children),
    }
  })
}

export const presenceOf = (box: Box | null): Presence => {
  if (!box) return "no item"

  if (!box.visible) return "hidden"

  if (box.opacity <= 0) return "transparent"

  if (box.width <= 0 || box.height <= 0) return "empty"

  if (!box.shown) return "clipped"

  const whole =
    Math.round(box.shown.width) >= Math.round(box.width) && Math.round(box.shown.height) >= Math.round(box.height)

  return whole ? "shown" : "partly"
}

const round = (n: number) => Math.round(n)

const rectText = (rect: Rect) => {
  return `${round(rect.x)},${round(rect.y)} ${round(rect.width)}×${round(rect.height)}`
}

/** One line per node: type, label, where it is, and why it is not on screen when it is not. */
export const layoutOutline = (nodes: readonly LayoutNode[], depth = 0, out: string[] = []): string[] => {
  for (const node of nodes) {
    const presence = presenceOf(node.box)
    const label = node.label ? ` "${node.label.length > 60 ? `${node.label.slice(0, 57)}...` : node.label}"` : ""
    const where = node.box ? ` [${rectText(node.box)}]` : ""
    const partly = presence === "partly" && node.box?.shown ? ` shown ${rectText(node.box.shown)}` : ""
    const status = presence === "shown" ? "" : ` ${presence.toUpperCase()}${partly}`

    out.push(`${"  ".repeat(depth)}${node.type}${label}${where}${status}  ${node.path}`)
    layoutOutline(node.children, depth + 1, out)
  }

  return out
}
