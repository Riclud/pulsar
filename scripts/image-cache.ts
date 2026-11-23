#!/usr/bin/env bun
// Runs the in-memory image cache test twice: with the default budget, and with PULSAR_IMAGE_CACHE_MB=0.
import { existsSync } from "fs"
import { join, resolve } from "path"
import { prebuilt } from "./lib/pool.ts"
import { cmakeParallel } from "../cli/jobs.ts"

const root = resolve(import.meta.dir, "..")
const binary = join(root, "build", "bin", process.platform === "win32" ? "image-cache-test.exe" : "image-cache-test")

if (!prebuilt()) {
  Bun.spawnSync({
    cmd: ["cmake", "--build", "build", "--target", "image-cache-test", ...cmakeParallel()],
    cwd: root,
    stdio: ["ignore", "ignore", "inherit"],
  })
}

if (!existsSync(binary)) {
  console.error("image-cache: image-cache-test is not built")
  process.exit(1)
}

let failed = false

for (const args of [[], ["off"]]) {
  const run = Bun.spawnSync({ cmd: [binary, ...args], cwd: root, stdout: "pipe", stderr: "pipe" })

  console.log(`${run.stdout}${run.stderr}`)

  if (run.exitCode !== 0) failed = true
}

console.log(failed ? "image-cache: FAILED" : "image-cache: ok")
process.exit(failed ? 1 : 0)
