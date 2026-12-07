#!/usr/bin/env bun
// Links the nerv runtime package (PULSAR_NERV_ROOT, default a sibling `nerv`)
// into this repo's node_modules, so tooling resolves `pulsar-runtime`.
import { linkNervRuntime, nervRoot } from "../cli/core.ts"

if (!linkNervRuntime()) {
  console.error(
    `nerv: no runtime package at ${nervRoot()}/packages/pulsar-runtime; point PULSAR_NERV_ROOT at the checkout`,
  )
  process.exit(1)
}

console.log(`nerv runtime: linked from ${nervRoot()}`)
