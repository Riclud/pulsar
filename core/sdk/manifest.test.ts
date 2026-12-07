import { describe, expect, test } from "bun:test"
import {
  explicitRuntime,
  manifestCompat,
  manifestRuntime,
  manifestTargets,
  resolveAppConfig,
  resolveWindows,
  validateManifest,
} from "./manifest.ts"
import type { AppManifest } from "./manifest.ts"

const manifest: AppManifest = {
  id: "com.example.app",
  windows: [{ label: "main", ui: "ui/win.qml", width: 900, title: "From manifest", resizable: false }],
}

describe("resolveAppConfig", () => {
  test("uses manifest defaults", () => {
    const config = resolveAppConfig(manifest)

    expect(config.ui).toBe("ui/win.qml")
    expect(config.width).toBe(900)
    expect(config.title).toBe("From manifest")
    expect(config.resizable).toBe(false)
    expect(config.id).toBe("com.example.app")
  })

  test("explicit values override the manifest", () => {
    const config = resolveAppConfig(manifest, { ui: "ui/other.qml", width: 320 })

    expect(config.ui).toBe("ui/other.qml")
    expect(config.width).toBe(320)
    expect(config.title).toBe("From manifest")
  })

  test("leaves ui undefined without a manifest (JS-rendered window)", () => {
    const config = resolveAppConfig(null)

    expect(config.ui).toBeUndefined()
    expect(config.id).toBeUndefined()
  })
})

describe("resolveWindows", () => {
  test("maps manifest windows and assigns labels", () => {
    const wins = resolveWindows({ id: "x", windows: [{ ui: "ui/a.qml" }, { label: "side", ui: "ui/b.qml" }] })

    expect(wins.length).toBe(2)
    expect(wins[0]!.label).toBe("main")
    expect(wins[0]!.ui).toBe("ui/a.qml")
    expect(wins[1]!.label).toBe("side")
    expect(wins[1]!.id).toBe("x")
  })

  test("passes the transparent window flag", () => {
    const wins = resolveWindows({ windows: [{ ui: "ui/a.qml", transparent: true }] })

    expect(wins[0]!.transparent).toBe(true)
  })

  test("collapses to one window when explicit options are given", () => {
    const wins = resolveWindows({ windows: [{ ui: "ui/a.qml" }, { ui: "ui/b.qml" }] }, { ui: "ui/c.qml" })

    expect(wins.length).toBe(1)
    expect(wins[0]!.ui).toBe("ui/c.qml")
  })
})

describe("target policy", () => {
  test("defaults to desktop with nerv and desktop compat", () => {
    expect(manifestTargets(null)).toEqual(["desktop"])
    expect(manifestRuntime(null, "desktop")).toBe("nerv")
    expect(manifestCompat(null)).toBe("desktop")
  })

  test("android defaults to quickjs and portable compat", () => {
    const value: AppManifest = { targets: ["desktop", "android"] }

    expect(manifestRuntime(value, "android")).toBe("quickjs")
    expect(manifestCompat(value)).toBe("portable")
  })

  test("explicit runtime and compat win", () => {
    const value: AppManifest = {
      targets: ["android"],
      runtime: { android: "quickjs", default: "bun" },
      compat: "portable",
    }

    expect(manifestRuntime(value, "android")).toBe("quickjs")
    expect(manifestCompat(value)).toBe("portable")
  })

  test("a manifest that still asks for Bun runs on nerv", () => {
    const value: AppManifest = { runtime: { desktop: "bun", default: "bun" } }

    expect(explicitRuntime(value, "desktop")).toBe("nerv")
    expect(manifestRuntime(value, "desktop")).toBe("nerv")
  })
})

describe("validateManifest", () => {
  test("accepts a manifest without env or video", () => {
    expect(validateManifest({ id: "com.example.app" })).toEqual([])
  })

  test("accepts string env values, including empty ones", () => {
    expect(validateManifest({ video: true, env: { QT_FFMPEG_DECODING_HW_DEVICE_TYPES: "none", EMPTY: "" } })).toEqual(
      [],
    )
  })

  test("rejects a manifest that is not an object", () => {
    expect(validateManifest(null)).toHaveLength(1)
    expect(validateManifest([])).toHaveLength(1)
    expect(validateManifest("x")).toHaveLength(1)
  })

  test("rejects an env that is not an object", () => {
    expect(validateManifest({ env: "A=1" })).toEqual(['"env" must be an object of string values'])
    expect(validateManifest({ env: ["A"] })).toHaveLength(1)
    expect(validateManifest({ env: null })).toHaveLength(1)
  })

  test("rejects env values that are not strings", () => {
    expect(validateManifest({ env: { A: 1, B: true, C: "ok" } })).toEqual([
      '"env.A" must be a string',
      '"env.B" must be a string',
    ])
  })

  test("rejects env names the OS cannot hold", () => {
    expect(validateManifest({ env: { "": "x" } })).toHaveLength(1)
    expect(validateManifest({ env: { "A=B": "x" } })).toHaveLength(1)
    expect(validateManifest({ env: { "A\0B": "x" } })).toHaveLength(1)
  })

  test("rejects a video that is not a boolean", () => {
    expect(validateManifest({ video: "yes" })).toEqual(['"video" must be true or false'])
  })
})
