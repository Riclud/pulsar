import { createRuntime } from "pulsar-runtime/core"
import { createEmbeddedTransport } from "pulsar-runtime/quickjs-transport"
import { createQuickJsPlatform } from "pulsar-runtime/quickjs-platform"
import { App } from "../../../core/sdk/index.ts"

declare const __pulsarManifest: string

const manifest = JSON.parse(__pulsarManifest ?? "null")

const runtime = createRuntime({
  transport: createEmbeddedTransport(),
  platform: createQuickJsPlatform(),
  manifest,
  info: { name: "quickjs", version: "test" },
})

runtime.start()

const app = new App()

runtime.wireApp()

app.store.set("greeting", "Hello embedded QML")
app.on("ping", () => app.store.set("pong", true))
