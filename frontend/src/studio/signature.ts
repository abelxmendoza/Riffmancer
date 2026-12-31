/**
 * Riffmancer's name on the files it saves. The file name says it, so a song from Suno and the one you
 * sang never get mixed up, and a note inside the WAV says it too, so a renamed file is still known.
 * The note holds the title and what the file is. Nothing about you, and no Suno link.
 */

export type Made = 'song' | 'my-vocal' | 'my-vocal-dry' | 'part'

/** A song's title without anything a file name can't hold, or an earlier Riffmancer tag. */
export const cleanTitle = (title: string) => title.replace(/\s*\(riffmancer\)/gi, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 100) || 'My song'

export const signedName = (title: string, what: 'song' | 'my-vocal' | 'my-vocal-dry' | 'suno-pack' | 'stems' | 'song-file' | 'create-song') => {
  const name = cleanTitle(title)
  return {
    song: `${name} (Riffmancer).wav`,
    'my-vocal': `${name} (Riffmancer) - My Vocal.wav`,
    'my-vocal-dry': `${name} (Riffmancer) - My Vocal no effects.wav`,
    'suno-pack': `${name} (Riffmancer) - Vocal and stems.zip`,
    stems: `${name} (Riffmancer) stems.zip`,
    'song-file': `${name}.riffmancer`,
    'create-song': `${name}.riffsong`,
  }[what]
}

/** Our finished song, by name: never a stem, whatever the title says. */
export const isSignedSong = (fileName: string) => /\(riffmancer\)(\s*\(\d+\)|\s+\d+)?\.[a-z0-9]+$/i.test(fileName)

const ascii = (text: string) => new TextEncoder().encode(text)
const chunk = (id: string, body: Uint8Array) => {
  const out = new Uint8Array(8 + body.length + (body.length & 1))
  out.set(ascii(id)); new DataView(out.buffer).setUint32(4, body.length, true); out.set(body, 8)
  return out
}

/** Adds the note to a WAV, after the sound, where players and DAWs look for a title. */
export function signWav(wav: ArrayBuffer, about: { title: string; made: Made }): Uint8Array<ArrayBuffer> {
  const note = [chunk('INAM', ascii(`${cleanTitle(about.title)}\0`)), chunk('ISFT', ascii('Riffmancer\0')), chunk('ICMT', ascii(`Made with Riffmancer (${about.made})\0`))]
  const info = new Uint8Array(4 + note.reduce((sum, part) => sum + part.length, 0))
  info.set(ascii('INFO'))
  let at = 4
  for (const part of note) { info.set(part, at); at += part.length }
  const list = chunk('LIST', info), pad = wav.byteLength & 1
  const out = new Uint8Array(wav.byteLength + pad + list.length)
  out.set(new Uint8Array(wav)); out.set(list, wav.byteLength + pad)
  new DataView(out.buffer).setUint32(4, out.length - 8, true)
  return out
}

/** What a file is, if Riffmancer made it. Reads only its last few kilobytes. */
export async function readSignature(file: Blob): Promise<Made | undefined> {
  const end = new TextDecoder('latin1').decode(await file.slice(-4096).arrayBuffer())
  return /Made with Riffmancer \((song|my-vocal|my-vocal-dry|part)\)/.exec(end)?.[1] as Made | undefined
}

/** Samples per second and length of a WAV, from its header. */
export async function wavFormat(file: Blob): Promise<{ rate: number; seconds: number } | undefined> {
  const view = new DataView(await file.slice(0, 65536).arrayBuffer())
  const id = (at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3))
  if (view.byteLength < 44 || id(0) !== 'RIFF' || id(8) !== 'WAVE') return undefined
  let rate = 0, perSecond = 0
  for (let at = 12; at + 8 <= view.byteLength;) {
    const size = view.getUint32(at + 4, true)
    if (id(at) === 'fmt ') { rate = view.getUint32(at + 12, true); perSecond = view.getUint32(at + 16, true) }
    if (id(at) === 'data') return rate && perSecond ? { rate, seconds: Math.min(size, file.size - at - 8) / perSecond } : undefined
    at += 8 + size + (size & 1)
  }
  return undefined
}
