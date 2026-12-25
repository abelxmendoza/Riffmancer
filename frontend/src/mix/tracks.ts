import { readSignature } from '../studio/signature'
import { mixKind, trackName, type MixKind } from './mixCheck'

/** A track to check, read only when its turn comes. */
export interface TrackSource { name: string; kind: MixKind; read: () => Promise<AudioBuffer> }

/** The song that's open on the sing page. */
export interface OpenSong { name: string; /** They've recorded something. */ sung: boolean; tracks: () => TrackSource[] }

let openSong: (() => OpenSong | undefined) | undefined
export const readOpenSong = () => openSong?.()
export function registerOpenSong(read: () => OpenSong | undefined): () => void {
  openSong = read
  return () => { if (openSong === read) openSong = undefined }
}

/** Finds the tracks in Suno's stems zip, Studio's multitrack export or loose files. */
export async function tracksFrom(files: readonly File[], decode: (blob: Blob) => Promise<AudioBuffer>): Promise<TrackSource[]> {
  const found: TrackSource[] = []
  const add = (path: string, read: () => Promise<Blob>, known?: MixKind) => {
    const kind = known ?? mixKind(path)
    if (kind) found.push({ name: kind === 'mine' ? 'My vocal' : trackName(path), kind, read: async () => decode(await read()) })
  }
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) {
      // A renamed file still says inside that it's your vocal.
      const made = await readSignature(file)
      if (made !== 'song') add(file.name, async () => file, made?.startsWith('my-vocal') ? 'mine' : undefined)
      continue
    }
    const { unzipSync } = await import('fflate')
    const bytes = new Uint8Array(await file.arrayBuffer())
    const names: string[] = []
    unzipSync(bytes, { filter: (entry) => { names.push(entry.name); return false } })
    // One at a time: ten uncompressed stems at once is half a gigabyte.
    for (const name of names) add(name, async () => new Blob([unzipSync(bytes, { filter: (entry) => entry.name === name })[name] as Uint8Array<ArrayBuffer>]))
  }
  return found
}

/** Puts files and the open song together: real stems beat the mixed band, and your own voice always counts. */
export function gather(files: readonly TrackSource[], song: readonly TrackSource[] = []): TrackSource[] {
  if (!files.length) return [...song]
  const has = (...kinds: MixKind[]) => files.some((track) => kinds.includes(track.kind))
  const parts = has('drums', 'bass', 'part')
  return [
    ...files.filter((track) => !(track.kind === 'band' && parts)),
    ...song.filter((track) => (track.kind === 'mine' && !has('mine')) || (track.kind === 'band' && !parts && !has('band')) || (track.kind === 'lead' && !has('lead')) || (track.kind === 'backing' && !has('backing'))),
  ]
}

const OPEN = 'riffmancer:mix-check'
/** Opens the mix check over any page. */
export const openMixCheck = () => window.dispatchEvent(new Event(OPEN))
export const onOpenMixCheck = (open: () => void) => { window.addEventListener(OPEN, open); return () => window.removeEventListener(OPEN, open) }
