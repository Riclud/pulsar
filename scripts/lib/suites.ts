export type Suite = {
  name: string
  cmd: readonly string[]
  /** Needs the C++ host binaries built first. */
  native: boolean
  /** Long suite: started first in a parallel run so it does not become the tail. */
  slow?: boolean
}

// Order is the old `bun run test` order; PULSAR_TEST_JOBS=1 keeps it.
// Each suite runs under whichever engine started this driver.
const engine = process.execPath

export const suites = [
  { name: "unit", cmd: [engine, "test", "core", "cli"], native: false },
  { name: "portable", cmd: [engine, "scripts/portable.ts"], native: false },
  { name: "embedded", cmd: [engine, "scripts/embedded.ts"], native: true },
  { name: "embedded-qml", cmd: [engine, "scripts/embedded-qml.ts"], native: true },
  { name: "regressions", cmd: [engine, "scripts/embedded-regressions.ts"], native: true, slow: true },
  { name: "error-overlay", cmd: [engine, "scripts/error-overlay.ts"], native: true },
  { name: "image-cache", cmd: [engine, "scripts/image-cache.ts"], native: true },
  { name: "layout", cmd: [engine, "scripts/layout-snapshots.ts"], native: true },
  { name: "smoke", cmd: [engine, "scripts/smoke.ts"], native: true, slow: true },
] as const satisfies readonly Suite[]

export type SuiteName = (typeof suites)[number]["name"]
