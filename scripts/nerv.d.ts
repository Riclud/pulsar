declare module "nerv:process" {
  export const spawn: (
    command: string,
    args?: string[],
    options?: Record<string, unknown>,
  ) => Promise<{
    exited: Promise<number>
    stdout: ReadableStream<Uint8Array> | null
    stderr: ReadableStream<Uint8Array> | null
  }>
}
