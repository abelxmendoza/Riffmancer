import { createStore, get, set, type UseStore } from 'idb-keyval'

/**
 * Sounds the player recorded or uploaded into the sampler, kept in this browser's IndexedDB as
 * WAV bytes. Nothing is uploaded. A song points at one with a `mine:<id>` url.
 */
let store: UseStore | undefined
function db(): UseStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined
  store ??= createStore('riffmancer-samples', 'sounds')
  return store
}

export const isMine = (url: string | undefined): url is string => Boolean(url && /^mine:[a-z0-9-]{1,40}$/.test(url))

export async function saveMySample(bytes: ArrayBuffer): Promise<string> {
  const id = `s${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  const target = db()
  if (!target) throw new Error('This browser can\'t store sounds.')
  await set(id, bytes, target)
  return `mine:${id}`
}

const cache = new Map<string, Promise<ArrayBuffer>>()

/** The WAV bytes of a saved sound (a fresh copy each call, since decoding detaches them). */
export async function mySampleBytes(url: string): Promise<ArrayBuffer> {
  if (!isMine(url)) throw new Error('Not one of your sounds.')
  let pending = cache.get(url)
  if (!pending) {
    pending = (async () => {
      const target = db()
      const bytes = target ? await get<ArrayBuffer>(url.slice(5), target) : undefined
      if (!bytes) throw new Error('That sound is no longer saved in this browser.')
      return bytes
    })()
    pending.catch(() => cache.delete(url))
    cache.set(url, pending)
  }
  return (await pending).slice(0)
}
