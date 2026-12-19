declare module "nerv:process" {
  export const spawn: (
    command: string,
    args?: string[],
    options?: Record<string, unknown>,
  ) => Promise<{
    exited: Promise<number>
    stdout: ReadableStream<Uint8Array> | null
    stderr: ReadableStream<Uint8Array> | null
    kill: (signal?: string) => void
  }>
}

declare module "nerv:http" {
  export const serve: (options?: {
    fetch?: (request: Request) => Response | Promise<Response>
    port?: number
    hostname?: string
    onError?: (error: unknown) => Response | Promise<Response>
    maxRequestBodySize?: number
  }) => {
    hostname: string
    port: number
    url: URL
    finished: Promise<void>
    stop: () => Promise<void>
  }
}
