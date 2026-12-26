import audioBufferToWav from 'audiobuffer-to-wav'
import { changeKey } from '../audio/key/run'
import { listStems } from '../rehearse/stems'
import type { PackEntry } from './pack'
import { stemKind } from './sunoSong'
import { partOf } from '../rehearse/parts'
import { wavFormat } from './signature'

/** Makes a song's recordings in another key. Drums have no key, so they're left alone wherever they come on their own. */

const sides = (buffer: AudioBuffer) => Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, side) => buffer.getChannelData(side))
function bufferOf(channels: Float32Array<ArrayBuffer>[], sampleRate: number): AudioBuffer {
  const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate })
  channels.forEach((channel, side) => buffer.copyToChannel(channel, side))
  return buffer
}
const isDrums = (file: string) => partOf(file)?.kind === 'drums'

export async function moveBuffer(buffer: AudioBuffer, semitones: number, voice: boolean, onProgress?: (fraction: number) => void): Promise<AudioBuffer> {
  return bufferOf(await changeKey(sides(buffer), buffer.sampleRate, semitones, voice, onProgress), buffer.sampleRate)
}

/**
 * The drums' share of the mixed band, or nothing when the stems aren't here or don't add up to it.
 * Setting a song up turns a loud band down a little, so the stems are matched to it again.
 */
async function drumsIn(band: AudioBuffer, files: readonly File[], decode: (blob: Blob) => Promise<AudioBuffer>): Promise<Float32Array<ArrayBuffer>[] | undefined> {
  const stems = (await listStems([...files])).filter((stem) => !stem.voice && stem.part)
  if (stems.length < 2 || !stems.some((stem) => isDrums(stem.file))) return undefined
  const all = [new Float32Array(band.length), new Float32Array(band.length)], drums = [new Float32Array(band.length), new Float32Array(band.length)]
  for (const stem of (await listStems([...files])).filter((item) => !item.voice)) {
    const buffer = await decode(await stem.read())
    if (buffer.sampleRate !== band.sampleRate) return undefined
    for (const side of [0, 1]) {
      const from = buffer.getChannelData(Math.min(side, buffer.numberOfChannels - 1)), count = Math.min(from.length, band.length)
      for (let i = 0; i < count; i++) all[side][i] += from[i]
      if (isDrums(stem.file)) for (let i = 0; i < count; i++) drums[side][i] += from[i]
    }
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  const mixed = sides(band)
  let both = 0, own = 0, left = 0, size = 0
  for (const side of [0, 1]) { const real = mixed[Math.min(side, mixed.length - 1)]; for (let i = 0; i < real.length; i += 5) { both += real[i] * all[side][i]; own += all[side][i] ** 2 } }
  const gain = own ? both / own : 0
  for (const side of [0, 1]) { const real = mixed[Math.min(side, mixed.length - 1)]; for (let i = 0; i < real.length; i += 5) { left += (real[i] - gain * all[side][i]) ** 2; size += real[i] ** 2 } }
  if (!gain || left > size * 0.001) return undefined
  for (const channel of drums) for (let i = 0; i < channel.length; i++) channel[i] *= gain
  return drums
}

/** The band in another key, with its drums as they were. */
export async function moveBand(band: AudioBuffer, semitones: number, files: readonly File[], decode: (blob: Blob) => Promise<AudioBuffer>, onProgress?: (fraction: number) => void): Promise<AudioBuffer> {
  const drums = await drumsIn(band, files, decode).catch(() => undefined)
  if (!drums) return moveBuffer(band, semitones, false, onProgress)
  const mixed = sides(band)
  const tuned = drums.map((channel, side) => mixed[Math.min(side, mixed.length - 1)].map((value, i) => value - channel[i]))
  const moved = await changeKey(tuned, band.sampleRate, semitones, false, onProgress)
  let peak = 0
  moved.forEach((channel, side) => { for (let i = 0; i < channel.length; i++) { channel[i] += drums[side][i]; peak = Math.max(peak, Math.abs(channel[i])) } })
  if (peak > 0.99) for (const channel of moved) for (let i = 0; i < channel.length; i++) channel[i] *= 0.99 / peak
  return bufferOf(moved, band.sampleRate)
}

export const wavOf = (buffer: AudioBuffer) => new Blob([audioBufferToWav(buffer)], { type: 'audio/wav' })

/** Stems for a zip, moved to the key you sang in, so your vocal fits them. */
export const movedEntries = (entries: readonly PackEntry[], semitones: number): PackEntry[] => entries.map((entry) => {
  if (isDrums(entry.name) || ['other', 'words', 'full'].includes(stemKind(entry.name))) return entry
  return {
    name: entry.name.replace(/\.[^.]+$/, '.wav'),
    read: async () => {
      const blob = await entry.read(), rate = (await wavFormat(blob))?.rate ?? 44100
      const buffer = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await blob.arrayBuffer())
      return wavOf(await moveBuffer(buffer, semitones, ['lead', 'backing'].includes(stemKind(entry.name))))
    },
  }
})
