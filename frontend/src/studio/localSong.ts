/**
 * Songs waiting next to the app, for a copy of Riffmancer running on your own computer: a `song/` folder
 * with a song.json, or a songs.json listing one folder per song, newest first. Only looked for on
 * localhost, so the public site never asks for one.
 */
export interface LocalSong { key: string; title: string; genre: string; files: File[]; text: string }

const isLocal = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
const plain = (name: unknown): name is string => typeof name === 'string' && Boolean(name) && !/[\\/]|^\./.test(name)

const DONE = 'riffmancer.localSongs'
const done = (): string[] => { try { const list = JSON.parse(window.localStorage.getItem(DONE) ?? '[]') as unknown; return Array.isArray(list) ? list as string[] : [] } catch { return [] } }
/** Set up once, so deleting it from the Library doesn't bring it straight back. */
export function doneWithLocalSong(key: string) { try { window.localStorage.setItem(DONE, JSON.stringify([...new Set([...done(), key])])) } catch { /* it's only checked again */ } }

interface About { title?: unknown; genre?: unknown; files?: unknown; lyrics?: unknown }

/** Songs in the folder that aren't in the Library yet, by name only: their files are big. */
export async function waitingSongs(skip: readonly string[], host = window.location.hostname, get: typeof fetch = fetch): Promise<{ key: string; title: string }[]> {
  if (!isLocal(host)) return []
  const json = async (path: string): Promise<unknown> => { const response = await get(path, { cache: 'no-store' }).catch(() => undefined); return response?.ok && response.headers.get('content-type')?.includes('json') ? response.json().catch(() => undefined) : undefined }
  const list = await json('/song/songs.json')
  if (!Array.isArray(list)) return []
  const found = await Promise.all(list.filter(plain).filter((key) => !done().includes(key)).map(async (key) => ({ key, about: await json(`/song/${encodeURIComponent(key)}/song.json`) as About | undefined })))
  return found.flatMap(({ key, about }) => (typeof about?.title === 'string' && about.title && !skip.includes(about.title) ? [{ key, title: about.title }] : []))
}

let asked: string | undefined
const ASKED = 'riffmancer:local-song'
/** Asks the Studio to set up one of those songs, now or as soon as it opens. */
export function askForLocalSong(key: string) { asked = key; window.dispatchEvent(new Event(ASKED)) }
export const takeAskedSong = () => { const key = asked; asked = undefined; return key }
export const onLocalSongAsked = (run: () => void) => { window.addEventListener(ASKED, run); return () => window.removeEventListener(ASKED, run) }

/** The first song in the folder that isn't in the Library yet, or the one asked for. */
export async function fetchLocalSong({ skip = [], only, host = window.location.hostname, get = fetch }: { skip?: readonly string[]; only?: string; host?: string; get?: typeof fetch } = {}): Promise<LocalSong | undefined> {
  if (!isLocal(host)) return undefined
  const read = async (path: string): Promise<unknown> => {
    const response = await get(path, { cache: 'no-store' }).catch(() => undefined)
    return response?.ok && response.headers.get('content-type')?.includes('json') ? response.json().catch(() => undefined) : undefined
  }
  const list = await read('/song/songs.json')
  const folders = Array.isArray(list) ? list.filter(plain) : ['']
  for (const folder of folders) {
    const key = folder || 'song'
    if (only ? key !== only : done().includes(key)) continue
    const base = folder ? `/song/${encodeURIComponent(folder)}` : '/song'
    const about = await read(`${base}/song.json`) as About | undefined
    const names = Array.isArray(about?.files) ? about.files.filter(plain) : []
    const title = typeof about?.title === 'string' ? about.title : ''
    if (!about || !names.length) continue
    if (title && skip.includes(title)) { doneWithLocalSong(key); continue }
    const files = await Promise.all(names.map(async (name) => {
      const file = await get(`${base}/${encodeURIComponent(name)}`)
      if (!file.ok) throw new Error(`Could not open ${name} from the song folder.`)
      return new File([await file.blob()], name)
    }))
    return { key, title, genre: typeof about.genre === 'string' ? about.genre : '', files, text: typeof about.lyrics === 'string' ? about.lyrics : '' }
  }
  return undefined
}

/** The files behind a song that came from that folder, for one set up before they were kept with it. */
export async function localSources(title: string, host = window.location.hostname, get: typeof fetch = fetch): Promise<File[]> {
  if (!isLocal(host)) return []
  const json = async (path: string): Promise<unknown> => { const response = await get(path, { cache: 'no-store' }).catch(() => undefined); return response?.ok && response.headers.get('content-type')?.includes('json') ? response.json().catch(() => undefined) : undefined }
  const list = await json('/song/songs.json')
  for (const folder of Array.isArray(list) ? list.filter(plain) : ['']) {
    const base = folder ? `/song/${encodeURIComponent(folder)}` : '/song'
    const about = await json(`${base}/song.json`) as About | undefined
    if (about?.title !== title || !Array.isArray(about.files)) continue
    const files = await Promise.all(about.files.filter(plain).map(async (name) => { const file = await get(`${base}/${encodeURIComponent(name)}`); return file.ok ? new File([await file.blob()], name) : undefined }))
    return files.filter((file) => file !== undefined)
  }
  return []
}
