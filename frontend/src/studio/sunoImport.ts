import audioBufferToWav from 'audiobuffer-to-wav'
import { unzipSync } from 'fflate'
import { namesAnInstrument, stemKind, sunoIdFrom, type StemKind } from './sunoSong'

/**
 * Turns what Suno gives you (a stems zip, loose stems, the full song) into the three parts you need
 * to sing over it: the band, the AI lead, and the AI backing vocals. Runs in the browser; the files
 * are never uploaded.
 */

export interface SunoParts {
  name: string
  band?: AudioBuffer
  bandBlob?: Blob
  lead?: { buffer: AudioBuffer; blob: Blob; name: string }
  backing?: { buffer: AudioBuffer; blob: Blob; name: string }
  /** Lyrics from a .txt or .lrc dropped in with the audio. */
  words?: string
  /** Suno's id for the song, when one of the files carries it. */
  songId?: string
  /** True when the only audio was a full song, so the AI singer is still in the band. */
  singerInBand: boolean
}

interface Source { name: string; kind: StemKind; fromZip: boolean; read: () => Promise<Blob> }

/** The note Suno writes sits near the start of a WAV and near either end of an MP3 or M4A. */
async function songIdIn(file: Blob): Promise<string | undefined> {
  const span = 64 * 1024
  const text = async (part: Blob) => new TextDecoder('latin1').decode(await part.arrayBuffer())
  return sunoIdFrom(await text(file.slice(0, span))) ?? (file.size > span ? sunoIdFrom(await text(file.slice(-span))) : undefined)
}

const pause = () => new Promise((resolve) => setTimeout(resolve, 0))

export async function readSunoFiles(files: File[], decode: (blob: Blob) => Promise<AudioBuffer>, onStep: (step: string) => void): Promise<SunoParts> {
  const sources: Source[] = []
  let name = ''
  let songId: string | undefined
  for (const file of files) {
    if (/\.zip$/i.test(file.name)) {
      onStep(`Opening ${file.name}`)
      await pause()
      const bytes = new Uint8Array(await file.arrayBuffer())
      const names: string[] = []
      unzipSync(bytes, { filter: (entry) => { names.push(entry.name); return false } })
      name ||= file.name.replace(/\.zip$/i, '').replace(/[\s_-]*stems?\b.*$/i, '')
      for (const entryName of names) {
        // One file at a time: ten uncompressed stems at once is half a gigabyte.
        const read = async () => new Blob([unzipSync(bytes, { filter: (entry) => entry.name === entryName })[entryName] as Uint8Array<ArrayBuffer>])
        sources.push({ name: entryName, kind: stemKind(entryName), fromZip: true, read })
      }
    } else {
      sources.push({ name: file.name, kind: stemKind(file.name), fromZip: false, read: async () => file })
      if (stemKind(file.name) !== 'words') songId ??= await songIdIn(file)
    }
  }

  // Beside real stems, a file that names no instrument ("Night Bus.wav") is the finished song.
  const hasStems = sources.some((source) => source.fromZip || source.kind === 'lead' || (source.kind === 'band' && namesAnInstrument(source.name)))
  if (hasStems) for (const source of sources) if (source.kind === 'band' && !source.fromZip && !namesAnInstrument(source.name)) source.kind = 'full'
  const pick = (kind: StemKind) => sources.filter((source) => source.kind === kind)
  let bandFiles = pick('band')
  const singerInBand = !bandFiles.length || (!hasStems && !bandFiles.some((source) => namesAnInstrument(source.name)))
  if (!bandFiles.length) bandFiles = pick('full').slice(0, 1)
  const plain = [...pick('full'), ...bandFiles.filter((source) => !source.fromZip)][0]
  name ||= (plain?.name ?? '').replace(/\.[^.]+$/, '').replace(/\s*[-(]?\s*(with vocals?|original.*|instrumental)\)?\s*$/i, '').replace(/^\d+\s+(?=\S)/, '')
  const parts: SunoParts = { name: name.trim() || 'My Suno song', songId, singerInBand }

  let mix: Float32Array<ArrayBuffer>[] = []
  let rate = 44100
  for (const [index, source] of bandFiles.entries()) {
    onStep(`Mixing the band (${index + 1} of ${bandFiles.length})`)
    const buffer = await decode(await source.read())
    rate = buffer.sampleRate
    if (!mix.length || mix[0].length < buffer.length) {
      const longer = [new Float32Array(buffer.length), new Float32Array(buffer.length)]
      mix.forEach((channel, side) => longer[side].set(channel))
      mix = longer
    }
    for (const side of [0, 1]) {
      const from = buffer.getChannelData(Math.min(side, buffer.numberOfChannels - 1))
      const into = mix[side]
      for (let i = 0; i < from.length; i++) into[i] += from[i]
    }
    await pause()
  }
  if (mix.length) {
    let peak = 0
    for (const channel of mix) for (let i = 0; i < channel.length; i++) peak = Math.max(peak, Math.abs(channel[i]))
    if (peak > 0.98) for (const channel of mix) for (let i = 0; i < channel.length; i++) channel[i] *= 0.98 / peak
    parts.band = new AudioBuffer({ length: mix[0].length, numberOfChannels: 2, sampleRate: rate })
    mix.forEach((channel, side) => parts.band!.copyToChannel(channel, side))
    parts.bandBlob = new Blob([audioBufferToWav(parts.band)], { type: 'audio/wav' })
  }
  for (const [kind, label] of [['lead', 'Finding the AI singer'], ['backing', 'Finding the backing vocals']] as const) {
    const source = pick(kind)[0]
    if (!source) continue
    onStep(label)
    const blob = await source.read()
    parts[kind] = { buffer: await decode(blob), blob, name: source.name }
  }
  const words = pick('words')[0]
  if (words) parts.words = (await (await words.read()).text()).trim() || undefined
  return parts
}

/** A copy running on someone's own computer has no server functions, so it asks the public site. */
const lyricsServer = () => (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'https://riffmancer.vercel.app' : '')

/** The title and words of a song on Suno, through the app's own server. Throws a plain message. */
export async function fetchSunoSong(ask: { id?: string; share?: string }): Promise<{ title: string; lyrics: string }> {
  const query = ask.id ? `id=${ask.id}` : `share=${ask.share}`
  const response = await fetch(`${lyricsServer()}/api/suno?${query}`).catch(() => undefined)
  const body = (await response?.json().catch(() => undefined)) as { title?: string; lyrics?: string; error?: string } | undefined
  if (!response?.ok || typeof body?.lyrics !== 'string') throw new Error(body?.error ?? "Couldn't get the lyrics from Suno. Paste them instead.")
  return { title: body.title ?? '', lyrics: body.lyrics }
}
