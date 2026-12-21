import { analyzeLyrics } from '../lyrics/analyze'
import { guideSong, type GuideNote, type KeyScale } from '../lyrics/guide'
import type { Dict } from '../lyrics/words'
import { lyricLines, sectionBeats } from './songLyrics'
import { sectionName, type SongSpec } from './spec'

/**
 * A sung guide for one section's lyrics: a note per syllable, placed in the beats each line gets
 * on the song card, in the song's key. "Hear it" plays these over the band.
 */

export interface SectionGuide {
  /** Every note, timed in beats from the start of the section. */
  notes: GuideNote[]
  /** Where each written line starts, in beats (blank lines are skipped). */
  lineStarts: { line: number; beat: number }[]
  beats: number
}

const MAJOR_LIKE = /major|ionian|lydian|mixolydian/

export const keyScaleOf = (song: SongSpec): KeyScale => (MAJOR_LIKE.test(song.scale) ? 'major' : 'minor')

/** Low voices for the dark guitar genres, mid for the rest. */
const voiceFor = (genreId: string) => (/post-punk|metal|punk|darkwave|goth|doom|sludge|stoner/.test(genreId) ? 'low' : 'mid')

export function sectionGuide(song: SongSpec, index: number, dict?: Dict): SectionGuide {
  const lines = lyricLines(song.sections[index]?.lyrics)
  const sung = lines.map((text, line) => ({ text, line })).filter(({ text }) => text)
  const beats = sectionBeats(song, index)
  if (!sung.length) return { notes: [], lineStarts: [], beats }
  const per = Math.max(1, Math.floor(beats / sung.length))
  const name = sectionName(song, index)
  const report = analyzeLyrics(`[${name}]\n${sung.map(({ text }) => text).join('\n')}`, { bpm: song.bpm, beatsPerBar: 4, genreId: song.genreId, dict })
  // Each line gets its share of the section, so the guide matches the numbers beside the lines.
  for (const line of report.lines) line.bars = per / 4
  const guides = guideSong(report, [], { genreId: song.genreId, root: song.root, scale: keyScaleOf(song), voice: voiceFor(song.genreId), beatsPerBar: 4, dict })
  const notes: GuideNote[] = []
  const lineStarts = sung.map(({ line }, at) => ({ line, beat: at * per }))
  guides.forEach((guide, at) => {
    for (const note of guide.notes) if (note.beat < per) notes.push({ ...note, beat: note.beat + at * per, beats: Math.min(note.beats, per - note.beat) })
  })
  return { notes, lineStarts, beats }
}
