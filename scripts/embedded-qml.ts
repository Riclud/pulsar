#!/usr/bin/env bun
// Bundles an app for the embedded QuickJS QML host and runs it headlessly.
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join, resolve } from "path"
import { bundle } from "./lib/bundle.ts"
import { prebuilt } from "./lib/pool.ts"
import { runCommand } from "./lib/spawn.ts"
import { cmakeParallel } from "../cli/jobs.ts"
import { linkNervRuntime } from "../cli/core.ts"

linkNervRuntime()

const root = resolve(import.meta.dir, "..")
const binary = join(root, "build", "bin", process.platform === "win32" ? "qml-host-qjs.exe" : "qml-host-qjs")

if (!prebuilt()) {
  await runCommand(["cmake", "--build", "build", "--target", "qml-host-qjs", ...cmakeParallel()], root)
}

if (!existsSync(binary)) {
  console.error("embedded-qml: qml-host-qjs is not built")
  process.exit(1)
}

const bundled = await bundle({
  entrypoint: join(root, "tests", "embedded", "qml", "main.ts"),
  format: "iife",
  cwd: root,
})

if (!bundled.success) {
  for (const log of bundled.logs) console.error(log)
  process.exit(1)
}

const tmp = mkdtempSync(join(tmpdir(), "pulsar-embedded-qml-"))

try {
  cpSync(join(root, "tests", "embedded", "qml", "pulsar.json"), join(tmp, "pulsar.json"))
  cpSync(join(root, "tests", "embedded", "qml", "ui"), join(tmp, "ui"), { recursive: true })
  writeFileSync(join(tmp, "runtime.js"), bundled.text)

  const run = await runCommand([binary], tmp, {
    ...process.env,
    PULSAR_APP: tmp,
    PULSAR_DEBUG: "1",
    QT_QPA_PLATFORM: "offscreen",
    AUTO_QUIT_MS: "1500",
    XDG_DATA_HOME: join(tmp, "data"),
    XDG_CONFIG_HOME: join(tmp, "config"),
    XDG_CACHE_HOME: join(tmp, "cache"),
  })

  const output = `${run.stdout}\n${run.stderr}`

  if (
    run.exitCode !== 0 ||
    !output.includes("STORE greeting") ||
    !output.includes("STORE pong") ||
    !output.includes("CALLRESULT true")
  ) {
    console.error(output)
    console.error("embedded-qml: FAILED")
    process.exit(1)
  }

  console.log("embedded-qml: OK")
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
