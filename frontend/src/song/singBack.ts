/**
 * Sing it back: compare a sung take with the guide rhythm for the section's lyrics. Each
 * syllable the guide expects is matched to the nearest heard syllable onset; each word then
 * says whether it landed, came early or late, or went missing (too quiet, or skipped).
 */
import type { GuideNote } from '../lyrics/guide'
import type { HeardSyllable } from './mumble'

export type WordTiming = 'on' | 'early' | 'late' | 'missing'

export interface SungWord {
  word: string
  /** Beats from the section start where the guide puts it. */
  beat: number
  status: WordTiming
  /** Beats off the guide (negative = early). */
  off?: number
}

export interface SingBackLine {
  line: number
  words: SungWord[]
}

export interface SingBack {
  lines: SingBackLine[]
  /** Share of words that landed. */
  landed: number
  /** One sentence on what to fix. */
  summary: string
}

/** How far off (in beats) still counts as on the beat, and how far a heard onset may be to match. */
const ON = 0.2
const WINDOW = 0.6

export function singBack(input: {
  notes: GuideNote[]
  lineStarts: { line: number; beat: number }[]
  heard: HeardSyllable[]
  bpm: number
  /** Seconds from the start of the recording to the section's first beat. */
  offset: number
}): SingBack {
  const { notes, lineStarts, heard, bpm, offset } = input
  const beatOf = (time: number) => ((time - offset) * bpm) / 60
  const onsets = heard.map((syllable) => beatOf(syllable.time)).filter((beat) => beat > -WINDOW)
  const used = new Set<number>()
  const lineOf = (beat: number) => [...lineStarts].reverse().find((start) => beat >= start.beat - 1e-6)?.line ?? 0

  // Match every guide syllable, in order, to the nearest free onset.
  const matched = notes.map((note) => {
    let best = -1
    let gap = Infinity
    onsets.forEach((onset, index) => {
      if (used.has(index)) return
      const distance = Math.abs(onset - note.beat)
      if (distance < gap) { gap = distance; best = index }
    })
    if (best < 0 || gap > WINDOW) return { note, off: undefined as number | undefined }
    used.add(best)
    return { note, off: onsets[best] - note.beat }
  })

  // A word is judged by its first syllable.
  const byLine = new Map<number, SungWord[]>()
  for (const { note, off } of matched) {
    if (note.syllable !== 0) continue
    const status: WordTiming = off === undefined ? 'missing' : off < -ON ? 'early' : off > ON ? 'late' : 'on'
    const line = lineOf(note.beat)
    if (!byLine.has(line)) byLine.set(line, [])
    byLine.get(line)!.push({ word: note.word, beat: note.beat, status, off: off === undefined ? undefined : Math.round(off * 100) / 100 })
  }
  const lines = [...byLine.entries()].sort((a, b) => a[0] - b[0]).map(([line, words]) => ({ line, words }))
  const all = lines.flatMap((line) => line.words)
  const count = (status: WordTiming) => all.filter((word) => word.status === status).length
  const landed = all.length ? count('on') / all.length : 0
  const late = count('late')
  const early = count('early')
  const missing = count('missing')
  const summary = !all.length ? 'Write some lyrics first, then sing them back.'
    : landed >= 0.85 ? 'Tight. Almost every word lands where the guide puts it.'
    : missing > all.length / 2 ? 'I could hardly hear the words. Sing closer to the mic, or louder.'
    : late > early ? `${late} ${late === 1 ? 'word comes' : 'words come'} in late. Breathe earlier, before the line starts.`
    : early > 0 ? `${early} ${early === 1 ? 'word rushes' : 'words rush'} ahead. Sit back on the beat.`
    : `${missing} ${missing === 1 ? 'word' : 'words'} got lost. Either cut them or give them more room.`
  return { lines, landed, summary }
}
