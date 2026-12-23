import { trackMelody } from './melody'

/** One held note in a recorded voice: [start seconds, end seconds, MIDI pitch]. Compact, it is saved with the session. */
export type VoiceNote = [start: number, end: number, midi: number]

const SHORTEST = 0.09
const JOIN = 0.08

/**
 * The melody a voice sings, as held notes for the pitch lane. Vibrato and slides are rounded to the
 * note they sit on; breaths and consonants leave gaps. An estimate: growls and spoken parts read badly.
 */
export function notesFromVoice(samples: Float32Array, sampleRate: number): VoiceNote[] {
  const notes: VoiceNote[] = []
  let run: { from: number; to: number; pitches: number[] } | undefined
  const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
  const close = () => {
    if (!run) return
    const midi = Math.round(middle(run.pitches))
    const last = notes[notes.length - 1]
    if (last && last[2] === midi && run.from - last[1] < JOIN) last[1] = run.to
    else if (run.to - run.from >= SHORTEST) notes.push([run.from, run.to, midi])
    run = undefined
  }
  for (const { seconds, midi } of trackMelody(samples, sampleRate)) {
    if (midi === undefined) { if (run && seconds - run.to > 0.05) close(); continue }
    // A new note once the pitch leaves the current one by most of a semitone.
    if (run && Math.abs(midi - middle(run.pitches.slice(-8))) > 0.8) close()
    run ??= { from: seconds, to: seconds, pitches: [] }
    run.to = seconds
    run.pitches.push(midi)
  }
  close()
  return foldOctaves(notes).map(([start, end, midi]) => [Math.round(start * 100) / 100, Math.round(end * 100) / 100, midi])
}

/** Pulls lone octave mistakes back to where the rest of the melody sits. */
function foldOctaves(notes: VoiceNote[]): VoiceNote[] {
  return notes.map(([start, end, midi], index) => {
    const near = notes.slice(Math.max(0, index - 6), index + 7).map((note) => note[2]).sort((a, b) => a - b)
    const centre = near[Math.floor(near.length / 2)]
    let pitch = midi
    while (pitch - centre > 9) pitch -= 12
    while (centre - pitch > 9) pitch += 12
    return [start, end, pitch]
  })
}

export interface TimedWord { text: string; at: number; line: number }

/** Spreads each line's words over the time it is really sung, by length, so they sit under their notes. */
export function placeWords(lines: { text: string }[], times: readonly number[], notes: readonly VoiceNote[], end: number): TimedWord[] {
  return lines.flatMap((line, index) => {
    const from = times[index]
    const until = Math.min(times[index + 1] ?? end, from + 9)
    const sung = notes.filter((note) => note[1] > from && note[0] < until - 0.05).map((note) => [Math.max(from, note[0]), Math.min(until, note[1])] as const)
    const spans = sung.length ? sung : [[from, Math.min(until, from + 3)] as const]
    const total = spans.reduce((sum, [a, b]) => sum + b - a, 0)
    const words = line.text.split(/\s+/).filter(Boolean)
    const letters = words.reduce((sum, word) => sum + word.length + 1, 0)
    let before = 0
    return words.map((text) => {
      let left = (before / letters) * total
      before += text.length + 1
      let at = spans[0][0]
      for (const [a, b] of spans) { if (left < b - a - 0.001) { at = a + left; break } left -= b - a; at = b }
      return { text, at, line: index }
    })
  })
}
