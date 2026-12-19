#!/usr/bin/env bun
// Bundles the portable runtime harness and runs it under QuickJS. This proves
// the core and capabilities do not depend on Bun/Node APIs.
import { mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join, resolve } from "path"

import { bundle } from "./lib/bundle.ts"
import { runCommand } from "./lib/spawn.ts"
import { linkNervRuntime } from "../cli/core.ts"

linkNervRuntime()

const root = resolve(import.meta.dir, "..")
const qjs = process.env.QJS ?? "qjs"

const which = await runCommand(["sh", "-c", `command -v ${qjs}`], root)

if (which.exitCode !== 0) {
  console.log(`portable: ${qjs} not found; skipping`)
  process.exit(0)
}

const bundled = await bundle({ entrypoint: join(root, "tests", "portable", "run.ts"), cwd: root })

if (!bundled.success) {
  for (const log of bundled.logs) console.error(log)
  process.exit(1)
}

const tmp = mkdtempSync(join(tmpdir(), "pulsar-portable-"))

try {
  const file = join(tmp, "app.mjs")

  writeFileSync(file, bundled.text)

  const run = await runCommand([qjs, "--module", file], root)

  if (run.exitCode !== 0 || !run.stdout.includes("PORTABLE_RESULT true")) {
    console.error(run.stderr || run.stdout)
    console.error("portable: FAILED")
    process.exit(1)
  }

  console.log("portable: OK")
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
