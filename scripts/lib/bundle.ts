import { mkdtempSync, readFileSync, rmSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { runCommand } from "./spawn.ts"

export type BundleOptions = {
  entrypoint: string
  format?: "esm" | "iife"
  sourcemap?: "inline" | "none"
  cwd?: string
}

export type BundleOutput = {
  success: boolean
  logs: string[]
  text: string
}

/**
 * Bundles one browser-target entry. Bun has Bun.build; nerv has no bundler yet,
 * so there the bun CLI does the bundling (a build tool, like cmake).
 */
export const bundle = async (options: BundleOptions): Promise<BundleOutput> => {
  const { entrypoint, format = "esm", sourcemap = "none", cwd = process.cwd() } = options

  if (typeof Bun !== "undefined") {
    const result = await Bun.build({
      entrypoints: [entrypoint],
      target: "browser",
      format,
      write: false,
      sourcemap,
    } as unknown as Parameters<typeof Bun.build>[0])

    return {
      success: result.success,
      logs: result.logs.map((log) => log.message),
      text: result.success ? await result.outputs[0]!.text() : "",
    }
  }

  const dir = mkdtempSync(join(tmpdir(), "pulsar-bundle-"))
  const outfile = join(dir, "out.js")

  try {
    const cmd = [
      process.env.PULSAR_BUNDLER ?? "bun",
      "build",
      entrypoint,
      "--target=browser",
      `--format=${format}`,
      `--outfile=${outfile}`,
      `--sourcemap=${sourcemap}`,
    ]

    const { stdout, stderr, exitCode } = await runCommand(cmd, cwd)
    const log = `${stdout}${stderr}`.trim()

    return {
      success: exitCode === 0,
      logs: exitCode === 0 || log === "" ? [] : [log],
      text: exitCode === 0 ? readFileSync(outfile, "utf8") : "",
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
