export interface Finished {
  stdout: string
  stderr: string
  exitCode: number
}

export interface Child {
  stdout: ReadableStream<Uint8Array> | null
  stderr: ReadableStream<Uint8Array> | null
  exited: Promise<number>
  kill: (signal?: string) => void
}

const defined = (env: Record<string, string | undefined>): Record<string, string> => {
  return Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined))
}

/**
 * Runs `cmd` in `cwd` and collects its output. The pulsar CLI runs on Bun; the
 * same scripts also run on nerv, which is where the runtime's own tests go.
 */
export const runCommand = async (
  cmd: string[],
  cwd: string,
  env: Record<string, string | undefined> = process.env,
): Promise<Finished> => {
  if (typeof Bun !== "undefined") {
    const proc = Bun.spawn({ cmd, cwd, env, stdout: "pipe", stderr: "pipe" })

    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])

    return { stdout, stderr, exitCode }
  }

  const { spawn } = await import("nerv:process")
  const child = await spawn(cmd[0]!, cmd.slice(1), {
    cwd,
    env: defined(env),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })

  const [stdout, stderr, exitCode] = await Promise.all([
    child.stdout ? new Response(child.stdout).text() : Promise.resolve(""),
    child.stderr ? new Response(child.stderr).text() : Promise.resolve(""),
    child.exited,
  ])

  return { stdout, stderr, exitCode }
}

/** Starts `cmd` with piped output, for a caller that reads it while it runs and can kill it. */
export const startProcess = async (
  cmd: string[],
  cwd: string,
  env: Record<string, string | undefined> = process.env,
): Promise<Child> => {
  if (typeof Bun !== "undefined") {
    const proc = Bun.spawn({ cmd, cwd, env, stdout: "pipe", stderr: "pipe" })

    return {
      stdout: proc.stdout,
      stderr: proc.stderr,
      exited: proc.exited,
      kill: (signal) => proc.kill(signal as Parameters<typeof proc.kill>[0]),
    }
  }

  const { spawn } = await import("nerv:process")
  const child = await spawn(cmd[0]!, cmd.slice(1), {
    cwd,
    env: defined(env),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })

  return { stdout: child.stdout, stderr: child.stderr, exited: child.exited, kill: (signal) => child.kill(signal) }
}

export const sleep = (ms: number): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
