import type { StoredAudio } from '../studio/storage'

/**
 * Stored audio as one file for the account's storage, and back. Imported files go up exactly as they
 * are; recorded takes (raw samples) go in a small container that keeps every sample as recorded.
 */
const MAGIC = 'RMPCM1'
const HEADER = 6 + 4 * 3

export interface AudioFile {
  blob: Blob
  /** For files: the original name, so it comes back the same. */
  name?: string
}

export function packAudio(audio: StoredAudio): AudioFile {
  if (audio.kind === 'file') return { blob: audio.blob, name: audio.name }
  const length = audio.channels[0]?.length ?? 0
  const header = new ArrayBuffer(HEADER)
  const view = new DataView(header)
  for (let index = 0; index < MAGIC.length; index++) view.setUint8(index, MAGIC.charCodeAt(index))
  view.setUint32(6, audio.sampleRate, true)
  view.setUint32(10, audio.channels.length, true)
  view.setUint32(14, length, true)
  const parts: BlobPart[] = [header, ...audio.channels.map((channel) => new Float32Array(channel) as Float32Array<ArrayBuffer>)]
  return { blob: new Blob(parts, { type: 'application/x-riffmancer-pcm' }) }
}

export async function unpackAudio(blob: Blob, name?: string): Promise<StoredAudio> {
  const bytes = await blob.arrayBuffer()
  const view = new DataView(bytes)
  const isPcm = bytes.byteLength >= HEADER && [...MAGIC].every((char, index) => view.getUint8(index) === char.charCodeAt(0))
  if (!isPcm) return { kind: 'file', name: name ?? 'audio', blob }
  const sampleRate = view.getUint32(6, true)
  const count = view.getUint32(10, true)
  const length = view.getUint32(14, true)
  if (bytes.byteLength < HEADER + count * length * 4) throw new Error('That recording came back incomplete.')
  const channels = Array.from({ length: count }, (_, index) => new Float32Array(bytes.slice(HEADER + index * length * 4, HEADER + (index + 1) * length * 4)))
  return { kind: 'pcm', sampleRate, channels }
}
