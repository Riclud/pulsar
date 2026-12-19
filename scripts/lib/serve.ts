export type ServeOptions = {
  hostname?: string
  port?: number
  idleTimeout?: number
  fetch: (request: Request) => Response | Promise<Response>
  websocket?: unknown
}

export type Served = {
  url: string
  port: number
  stop: () => void
}

const nervHttp = typeof Bun === "undefined" ? await import("nerv:http") : undefined

/** Starts an HTTP server: Bun.serve on Bun, nerv:http under nerv. */
export const serve = (options: ServeOptions): Served => {
  if (typeof Bun !== "undefined") {
    const server = Bun.serve(options as unknown as Parameters<typeof Bun.serve>[0])

    return { url: server.url.href, port: server.port!, stop: () => void server.stop(true) }
  }

  const server = nervHttp!.serve({
    hostname: options.hostname,
    port: options.port,
    fetch: options.fetch,
  })

  return { url: server.url.href, port: server.port, stop: () => void server.stop() }
}
