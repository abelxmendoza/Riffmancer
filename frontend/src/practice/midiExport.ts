import type { TranscribedNote } from '../types'

function encodeVlq(value: number): number[] {
  let v = Math.max(0, Math.floor(value))
  const bytes = [v & 0x7f]
  v >>= 7
  while (v > 0) {
    bytes.push((v & 0x7f) | 0x80)
    v >>= 7
  }
  bytes.reverse()
  return bytes
}

function uint32BE(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]
}

function uint16BE(n: number): number[] {
  return [(n >>> 8) & 0xff, n & 0xff]
}

/**
 * Pure TypeScript Standard MIDI File (SMF Type 0, 480 PPQ) encoder.
 * Works completely offline so edited charts export directly to any DAW or notation app.
 */
export function encodeNotesToMidi(
  notes: TranscribedNote[],
  options: { bpm?: number; channel?: number; trackName?: string } = {},
): Uint8Array {
  const ppq = 480
  const bpm = Math.max(40, Math.min(240, options.bpm ?? 120))
  const channel = Math.max(0, Math.min(15, options.channel ?? 0))
  const trackName = (options.trackName ?? 'Riffmancer Chart').slice(0, 64)
  const tempoUs = Math.round(60_000_000 / bpm)

  const events: Array<{ tick: number; order: number; bytes: number[] }> = []
  for (const note of notes) {
    const startTick = Math.round((Math.max(0, note.start_seconds) * bpm / 60) * ppq)
    const endSec = Math.max(note.start_seconds + 0.05, note.end_seconds)
    const endTick = Math.max(startTick + 12, Math.round((endSec * bpm / 60) * ppq))
    const pitch = Math.max(0, Math.min(127, Math.round(note.pitch_midi)))
    const velocity = Math.max(35, Math.min(127, Math.round(65 + note.confidence * 55)))
    events.push({ tick: startTick, order: 1, bytes: [0x90 | channel, pitch, velocity] })
    events.push({ tick: endTick, order: 0, bytes: [0x80 | channel, pitch, 0] })
  }

  events.sort((a, b) => a.tick - b.tick || a.order - b.order)

  const track: number[] = []
  // Track name meta
  const nameBytes = Array.from(trackName).map((ch) => ch.charCodeAt(0) & 0x7f)
  track.push(...encodeVlq(0), 0xff, 0x03, nameBytes.length, ...nameBytes)
  // Tempo meta
  track.push(...encodeVlq(0), 0xff, 0x51, 0x03, (tempoUs >>> 16) & 0xff, (tempoUs >>> 8) & 0xff, tempoUs & 0xff)

  let lastTick = 0
  for (const event of events) {
    const delta = Math.max(0, event.tick - lastTick)
    track.push(...encodeVlq(delta), ...event.bytes)
    lastTick = event.tick
  }

  // End of track meta
  track.push(...encodeVlq(0), 0xff, 0x2f, 0x00)

  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    ...uint32BE(6),
    ...uint16BE(0), // Format 0
    ...uint16BE(1), // 1 track
    ...uint16BE(ppq),
  ]
  const trackChunk = [
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    ...uint32BE(track.length),
    ...track,
  ]

  return new Uint8Array([...header, ...trackChunk])
}
