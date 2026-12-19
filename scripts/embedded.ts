#!/usr/bin/env bun
// Bundles a portable app and runs it inside the embedded QuickJS host.
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join, resolve } from "path"
import { bundle } from "./lib/bundle.ts"
import { prebuilt } from "./lib/pool.ts"
import { runCommand } from "./lib/spawn.ts"
import { cmakeParallel } from "../cli/jobs.ts"
import { linkNervRuntime } from "../cli/core.ts"

linkNervRuntime()

const root = resolve(import.meta.dir, "..")
const binary = join(root, "build", "bin", process.platform === "win32" ? "qjs-runtime.exe" : "qjs-runtime")

if (!prebuilt()) {
  await runCommand(["cmake", "--build", "build", "--target", "qjs-runtime", ...cmakeParallel()], root)
}

if (!existsSync(binary)) {
  console.error("embedded: qjs-runtime is not built")
  process.exit(1)
}

const bundled = await bundle({ entrypoint: join(root, "tests", "embedded", "run.ts"), format: "iife", cwd: root })

if (!bundled.success) {
  for (const log of bundled.logs) console.error(log)
  process.exit(1)
}

const tmp = mkdtempSync(join(tmpdir(), "pulsar-embedded-"))

try {
  const app = join(tmp, "app.js")
  const manifest = join(tmp, "pulsar.json")

  writeFileSync(app, bundled.text)
  writeFileSync(manifest, JSON.stringify({ id: "com.pulsar.embedded", windows: [] }))

  const run = await runCommand([binary, app, manifest], tmp, {
    ...process.env,
    PULSAR_APP: tmp,
    AUTO_QUIT_MS: "2000",
    XDG_DATA_HOME: join(tmp, "data"),
    XDG_CONFIG_HOME: join(tmp, "config"),
    XDG_CACHE_HOME: join(tmp, "cache"),
  })

  if (run.exitCode !== 0 || !`${run.stdout}\n${run.stderr}`.includes('"method":"RESULT","ok":true')) {
    console.error(run.stdout)
    console.error(run.stderr)
    console.error("embedded: FAILED")
    process.exit(1)
  }

  console.log("embedded: OK")
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
