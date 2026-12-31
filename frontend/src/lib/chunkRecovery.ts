import { prepareForUpdate, updateLocation } from './appUpdates'

let failed = false
export const chunkFailed = () => failed
export function isChunkError(reason: unknown): boolean {
  const message = reason instanceof Error ? reason.message : String(reason ?? '')
  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|loading (css )?chunk .+ failed|failed to load module script|unable to preload css/i.test(message)
}
export function startChunkRecovery() {
  const report = () => { failed = true; window.dispatchEvent(new Event('riffmancer:chunk-error')) }
  const preload = () => report()
  const rejection = (event: PromiseRejectionEvent) => { if (isChunkError(event.reason)) report() }
  window.addEventListener('vite:preloadError', preload)
  window.addEventListener('unhandledrejection', rejection)
  return () => { window.removeEventListener('vite:preloadError', preload); window.removeEventListener('unhandledrejection', rejection) }
}
export async function recoverChunks() {
  await prepareForUpdate()
  window.location.replace(updateLocation(window.location.href, `recovery-${Date.now()}`))
}
