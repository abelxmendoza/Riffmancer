/**
 * A song waiting next to the app, for a copy of Riffmancer running on your own computer: a `song/`
 * folder with a song.json. Only looked for on localhost, so the public site never asks for one.
 */
export interface LocalSong { title: string; genre: string; files: File[]; text: string }

const isLocal = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]'

export async function fetchLocalSong(host = window.location.hostname, get: typeof fetch = fetch): Promise<LocalSong | undefined> {
  if (!isLocal(host)) return undefined
  const response = await get('/song/song.json', { cache: 'no-store' }).catch(() => undefined)
  if (!response?.ok || !response.headers.get('content-type')?.includes('json')) return undefined
  const about = await response.json().catch(() => undefined) as { title?: unknown; genre?: unknown; files?: unknown; lyrics?: unknown } | undefined
  const names = Array.isArray(about?.files) ? about.files.filter((name): name is string => typeof name === 'string' && !/[\\/]/.test(name)) : []
  if (!about || !names.length) return undefined
  const files = await Promise.all(names.map(async (name) => {
    const file = await get(`/song/${encodeURIComponent(name)}`)
    if (!file.ok) throw new Error(`Could not open ${name} from the song folder.`)
    return new File([await file.blob()], name)
  }))
  return { title: typeof about.title === 'string' ? about.title : '', genre: typeof about.genre === 'string' ? about.genre : '', files, text: typeof about.lyrics === 'string' ? about.lyrics : '' }
}
