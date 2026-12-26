import { sectionGuide } from '../song/lyricGuide'
import { lyricLines } from '../song/songLyrics'
import { sectionStarts, type SongSpec } from '../song/spec'
import type { Dict } from '../lyrics/words'

/**
 * The vocal chart for Live: every sung syllable of the song as a note on a scrolling lane, the
 * way rhythm games show vocals, plus the lyric lines and a simple score for how close you sing.
 * Notes come from the same guide melody as "Hear it" on the song card, in the song's key.
 */

export interface ChartNote {
  /** Beats from the start of the song. */
  beat: number
  beats: number
  /** null = spoken or screamed: any sound counts. */
  midi: number | null
  word: string
  /** Syllable within the word, from 0. */
  syllable: number
  /** Index into `lines`. */
  line: number
}

export interface ChartLine {
  text: string
  beat: number
  end: number
  section: number
}

export interface VocalChart {
  notes: ChartNote[]
  lines: ChartLine[]
  /** Lowest and highest pitch on the lane, with a little room around the notes. */
  low: number
  high: number
  beats: number
}

export function buildVocalChart(song: SongSpec, dict?: Dict): VocalChart {
  const starts = sectionStarts(song)
  if (song.sung) return sungChart(song.sung, starts, song)
  const notes: ChartNote[] = []
  const lines: ChartLine[] = []
  song.sections.forEach((section, index) => {
    if (!section.lyrics?.trim()) return
    const offset = (starts[index] ?? 0) * 4
    const guide = sectionGuide(song, index, dict)
    const texts = lyricLines(section.lyrics)
    const first = lines.length
    guide.lineStarts.forEach(({ line, beat }, at) => {
      const end = guide.lineStarts[at + 1]?.beat ?? guide.beats
      lines.push({ text: texts[line] ?? '', beat: offset + beat, end: offset + end, section: index })
    })
    for (const note of guide.notes) {
      const local = note.beat
      let at = guide.lineStarts.length - 1
      while (at > 0 && guide.lineStarts[at].beat > local) at--
      notes.push({ beat: offset + local, beats: Math.max(0.125, note.beats), midi: note.midi, word: note.word, syllable: note.syllable, line: first + Math.max(0, at) })
    }
  })
  const pitched = notes.map((note) => note.midi).filter((midi): midi is number => midi !== null)
  const low = pitched.length ? Math.min(...pitched) - 3 : 48
  const high = pitched.length ? Math.max(...pitched) + 3 : 72
  const beats = starts.length ? ((starts[starts.length - 1] ?? 0) + (song.sections[song.sections.length - 1]?.bars ?? 0)) * 4 : 0
  return { notes, lines, low, high: Math.max(high, low + 12), beats }
}

/** A song from a recording: the words exactly where, and how high, they were sung. */
function sungChart(sung: NonNullable<SongSpec['sung']>, starts: number[], song: SongSpec): VocalChart {
  const section = (beat: number) => Math.max(0, starts.filter((bar) => bar * 4 <= beat + 2).length - 1)
  const pitches = sung.notes.map((note) => note[2])
  const low = Math.min(...pitches) - 3, high = Math.max(...pitches) + 3
  return {
    notes: sung.notes.map(([beat, beats, midi, word, line]) => ({ beat, beats: Math.max(0.125, beats), midi, word, syllable: 0, line })),
    lines: sung.lines.map((line) => ({ ...line, section: section(line.beat) })),
    low, high: Math.max(high, low + 12), beats: ((starts.at(-1) ?? 0) + (song.sections.at(-1)?.bars ?? 0)) * 4,
  }
}

/** The note under the now-line, if any. */
export function noteAt(chart: VocalChart, beat: number): ChartNote | undefined {
  return chart.notes.find((note) => beat >= note.beat && beat < note.beat + note.beats)
}

/** The line being sung (or the next one coming up), and the one after it. */
export function linesAround(chart: VocalChart, beat: number): { now?: ChartLine; next?: ChartLine } {
  const index = chart.lines.findIndex((line) => beat < line.end)
  if (index < 0) return {}
  return { now: chart.lines[index], next: chart.lines[index + 1] }
}

/**
 * How far (in semitones) a sung pitch is from the target, ignoring octaves, so a low voice can
 * sing a high line. Always 0 to 6.
 */
export function pitchDistance(target: number, sung: number): number {
  const diff = (((sung - target) % 12) + 12) % 12
  return Math.min(diff, 12 - diff)
}

export type Judgement = 'hit' | 'close' | 'miss' | 'rest'

/** Within 1 semitone is a hit, within 2 is close. Unpitched notes only need a voice. */
export function judge(note: ChartNote | undefined, sung: number | undefined): Judgement {
  if (!note) return 'rest'
  if (sung === undefined) return 'miss'
  if (note.midi === null) return 'hit'
  const distance = pitchDistance(note.midi, sung)
  return distance <= 1 ? 'hit' : distance <= 2 ? 'close' : 'miss'
}

/** Running score: a percent of the sung time that was on pitch (close counts half). */
export class VocalScore {
  private heard = 0
  private total = 0
  add(judgement: Judgement, seconds: number) {
    if (judgement === 'rest' || seconds <= 0 || seconds > 0.5) return
    this.total += seconds
    if (judgement === 'hit') this.heard += seconds
    else if (judgement === 'close') this.heard += seconds / 2
  }
  get percent(): number {
    return this.total ? Math.round((this.heard / this.total) * 100) : 0
  }
  reset() { this.heard = 0; this.total = 0 }
}

/** A word for the score, like the rating at the end of a song. */
export function scoreWord(percent: number): string {
  if (percent >= 90) return 'Legendary'
  if (percent >= 75) return 'Awesome'
  if (percent >= 55) return 'Strong'
  if (percent >= 35) return 'Getting there'
  return 'Warming up'
}
