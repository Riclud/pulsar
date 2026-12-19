#!/usr/bin/env bun
// Ensures all packages share the same version (lockstep release), and that
// the host's protocol constants match the runtime package in the nerv checkout.
import { existsSync, readFileSync } from "fs"
import { resolve } from "path"

const root = resolve(import.meta.dir, "..")
const bundledRuntime = resolve(root, "packages/pulsar-runtime/package.json")
const nervRoot = process.env.PULSAR_NERV_ROOT
  ? resolve(process.env.PULSAR_NERV_ROOT)
  : existsSync(bundledRuntime)
    ? root
    : resolve(root, "..", "nerv")

const versionOf = (path: string): string => {
  const data = JSON.parse(readFileSync(path, "utf8")) as { version?: string }

  return data.version ?? "missing"
}

const manifests = ["./package.json", "./core/sdk/package.json", "./cli/package.json"].map((rel) => ({
  name: rel,
  path: resolve(root, rel),
}))

const runtimeManifest = resolve(nervRoot, "packages/pulsar-runtime/package.json")

if (!existsSync(runtimeManifest)) {
  console.error(`nerv runtime package not found at ${runtimeManifest}; set PULSAR_NERV_ROOT to the nerv checkout`)
  process.exit(1)
}

manifests.push({ name: runtimeManifest, path: runtimeManifest })

const versions = manifests.map((manifest) => ({ name: manifest.name, version: versionOf(manifest.path) }))

if (new Set(versions.map((entry) => entry.version)).size !== 1) {
  console.error(`version mismatch:\n${versions.map((entry) => `  ${entry.name}: ${entry.version}`).join("\n")}`)
  process.exit(1)
}

const constant = (path: string, pattern: RegExp): number | undefined => {
  if (!existsSync(path)) return undefined

  const match = readFileSync(path, "utf8").match(pattern)

  return match?.[1] ? Number(match[1]) : undefined
}

const shifted = (path: string, pattern: RegExp): number | undefined => {
  if (!existsSync(path)) return undefined

  const match = readFileSync(path, "utf8").match(pattern)

  if (!match?.[1] || !match[2]) return undefined

  return Number(match[1]) << Number(match[2])
}

const framing = resolve(nervRoot, "packages/pulsar-runtime/src/runtime/framing.ts")

if (existsSync(framing)) {
  const checks = [
    {
      name: "protocol version",
      runtime: constant(framing, /PROTOCOL_VERSION = (\d+)/),
      host: constant(resolve(root, "host/main.cpp"), /kBridgeProtocolVersion = (\d+)/),
    },
    {
      name: "max frame",
      runtime: shifted(framing, /MAX_FRAME = (\d+) << (\d+)/),
      host: shifted(resolve(root, "host/bridge.cpp"), /kMaxFrame = (\d+)u? << (\d+)/),
    },
  ]

  const off = checks.filter((check) => check.runtime !== check.host)

  if (off.length > 0) {
    console.error(
      `protocol mismatch with ${nervRoot}:\n${off.map((check) => `  ${check.name}: runtime ${check.runtime} != host ${check.host}`).join("\n")}`,
    )
    process.exit(1)
  }
}

console.log(`version OK: ${versions[0]?.version}`)
