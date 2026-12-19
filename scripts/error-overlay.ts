#!/usr/bin/env bun
// Check that an uncaught JS error shows the dev overlay in the embedded host.
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join, resolve } from "path"
import { bundle } from "./lib/bundle.ts"
import { prebuilt } from "./lib/pool.ts"
import { runCommand } from "./lib/spawn.ts"
import { parseInlineSourceMap } from "../cli/sourcemap.ts"
import { cmakeParallel } from "../cli/jobs.ts"
import { linkNervRuntime } from "../cli/core.ts"

linkNervRuntime()

const root = resolve(import.meta.dir, "..")
const binary = join(root, "build", "bin", process.platform === "win32" ? "qml-host-qjs.exe" : "qml-host-qjs")

if (!prebuilt()) {
  await runCommand(["cmake", "--build", "build", "--target", "qml-host-qjs", ...cmakeParallel()], root)
}

if (!existsSync(binary)) {
  console.error("error-overlay: qml-host-qjs is not built")
  process.exit(1)
}

const fixture = join(root, "tests", "embedded", "error")
const bundled = await bundle({ entrypoint: join(fixture, "main.ts"), format: "iife", sourcemap: "inline", cwd: root })

if (!bundled.success) {
  for (const log of bundled.logs) console.error(log)
  process.exit(1)
}

const tmp = mkdtempSync(join(tmpdir(), "pulsar-error-overlay-"))

try {
  const text = bundled.text

  cpSync(join(fixture, "pulsar.json"), join(tmp, "pulsar.json"))
  writeFileSync(join(tmp, "runtime.js"), text)

  const run = await runCommand([binary], tmp, {
    ...process.env,
    PULSAR_APP: tmp,
    PULSAR_DEBUG: "1",
    PULSAR_UI_AUTOCLICK_MS: "300",
    QT_QPA_PLATFORM: "offscreen",
    AUTO_QUIT_MS: "1500",
    XDG_DATA_HOME: join(tmp, "data"),
    XDG_CONFIG_HOME: join(tmp, "config"),
    XDG_CACHE_HOME: join(tmp, "cache"),
  })

  const output = `${run.stdout}\n${run.stderr}`

  const frame = output.split("\n").find((line) => line.includes(" at ") && line.includes("runtime.js:"))
  const location = frame?.match(/runtime\.js:(\d+):(\d+)/)
  const mapped = location ? parseInlineSourceMap(text)?.map(Number(location[1]), Number(location[2])) : null

  if (
    run.exitCode !== 0 ||
    !output.includes("ERROR OVERLAY") ||
    !output.includes("overlay test error") ||
    !mapped ||
    !mapped.source.endsWith("main.ts")
  ) {
    console.error(output)
    console.error(`error-overlay: FAILED (mapped=${JSON.stringify(mapped)})`)
    process.exit(1)
  }

  console.log(`error-overlay: OK (${mapped.source}:${mapped.line}:${mapped.column})`)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
