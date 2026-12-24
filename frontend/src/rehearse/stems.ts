import { unzipSync } from 'fflate'
import { stemKind } from '../studio/sunoSong'
import { partOf, type PartInfo } from './parts'

/** Reading single stems out of what Suno gives you, one at a time so a phone or laptop can cope. */

export interface StemSource { file: string; part?: PartInfo; voice: boolean; read: () => Promise<Blob> }

export async function listStems(files: File[]): Promise<StemSource[]> {
  const stems: StemSource[] = []
  const add = (file: string, read: () => Promise<Blob>) => {
    const kind = stemKind(file)
    if (kind === 'other' || kind === 'words' || kind === 'full') return
    stems.push({ file, part: partOf(file), voice: kind === 'lead' || kind === 'backing', read })
  }
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) { add(file.name, async () => file); continue }
    const names: string[] = []
    unzipSync(new Uint8Array(await file.slice().arrayBuffer()), { filter: (entry) => { names.push(entry.name); return false } })
    for (const name of names) add(name, async () => {
      const bytes = new Uint8Array(await file.arrayBuffer())
      return new Blob([unzipSync(bytes, { filter: (entry) => entry.name === name })[name] as Uint8Array<ArrayBuffer>])
    })
  }
  return stems
}

export const RATE = 44100

/** One stem as mono samples. Rehearsal doesn't need stereo, and it halves the memory. */
export async function decodeMono(blob: Blob): Promise<Float32Array<ArrayBuffer>> {
  const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await blob.arrayBuffer())
  const out = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) { const from = buffer.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += from[i] / buffer.numberOfChannels }
  return out
}

/** Seconds where the stem is actually playing. Suno makes a stem for every family, even near-silent ones. */
export function playingSeconds(samples: Float32Array, sampleRate = RATE): number {
  const size = Math.round(sampleRate / 10)
  let count = 0
  for (let from = 0; from + size <= samples.length; from += size) {
    let sum = 0
    for (let i = from; i < from + size; i += 4) sum += samples[i] * samples[i]
    if (sum / (size / 4) > 1e-5) count++
  }
  return count / 10
}

export function addInto(total: Float32Array<ArrayBuffer>, add: Float32Array, gain = 1): Float32Array<ArrayBuffer> {
  let into = total
  if (add.length > into.length) { into = new Float32Array(add.length); into.set(total) }
  for (let i = 0; i < add.length; i++) into[i] += add[i] * gain
  return into
}

/** Three mono tracks in one WAV (band, your part, singer), so they can never drift apart. */
export function threeTracks(tracks: [Float32Array, Float32Array, Float32Array], sampleRate = RATE): Blob {
  const length = Math.max(...tracks.map((track) => track.length))
  let peak = 0.98
  for (const track of tracks) for (let i = 0; i < track.length; i += 3) peak = Math.max(peak, Math.abs(track[i]))
  const gain = (32767 * 0.98) / peak
  const data = new Int16Array(length * 3)
  tracks.forEach((track, channel) => { for (let i = 0; i < track.length; i++) data[i * 3 + channel] = Math.max(-32768, Math.min(32767, track[i] * gain)) })
  const head = new DataView(new ArrayBuffer(44))
  const text = (at: number, value: string) => [...value].forEach((letter, i) => head.setUint8(at + i, letter.charCodeAt(0)))
  text(0, 'RIFF'); head.setUint32(4, 36 + data.byteLength, true); text(8, 'WAVEfmt ')
  head.setUint32(16, 16, true); head.setUint16(20, 1, true); head.setUint16(22, 3, true)
  head.setUint32(24, sampleRate, true); head.setUint32(28, sampleRate * 6, true); head.setUint16(32, 6, true); head.setUint16(34, 16, true)
  text(36, 'data'); head.setUint32(40, data.byteLength, true)
  return new Blob([head.buffer, data], { type: 'audio/wav' })
}
