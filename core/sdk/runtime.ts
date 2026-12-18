/**
 * The runtime-side API of the SDK: the internals the engine-side runtime
 * (`pulsar-runtime`) drives. Apps use the main entry instead.
 */
export { assertSerializable } from "./app.ts"
export { __render, __template } from "./template.ts"
export { setPlatformInfo } from "./platform-info.ts"
export type { PlatformInfo } from "./platform-info.ts"
export { shortcutInternals } from "./shortcuts.ts"
export { net, netInternals } from "./net.ts"
