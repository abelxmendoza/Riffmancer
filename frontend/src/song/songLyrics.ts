import { CLICHES } from '../lyrics/analyze'
import { checkLine } from '../lyrics/prosody'
import { cleanWord, rhymesByType, rhymeType, syllables, type Dict, type RhymeType } from '../lyrics/words'
import { isSpanishLine, spanishLineSyllables, spanishRhyme } from '../lyrics/spanish'
import { sectionName, type SongSpec } from './spec'

/**
 * Lyrics that live on the song, one block per section, and the checks shown beside each line
 * while you write: syllables against the beats the line gets, stresses, rhymes and clichés.
 */

export interface LineCheck {
  text: string
  syllables: number
  /** Beats this line gets if the section's lines share its bars evenly. */
  beats: number
  /** Letter for the rhyme sound at the end of the line (A, B…), shared with the lines it rhymes with. */
  rhyme?: string
  /** Problems worth fixing, shortest first. */
  issues: string[]
  /** 'ok' fits, 'tight' is a squeeze, 'over' won't fit. */
  fit: 'ok' | 'tight' | 'over' | 'empty'
}

export const lyricLines = (text: string | undefined) => (text ?? '').split('\n').map((line) => line.trim())

const lastWord = (line: string) => cleanWord(line.split(/\s+/).filter(Boolean).at(-1) ?? '')

/** Beats a section has to sing in (4/4). */
export const sectionBeats = (song: SongSpec, index: number) => (song.sections[index]?.bars ?? 0) * 4

/** The checks for each line of one section's lyrics. */
export function checkSectionLyrics(song: SongSpec, index: number, dict?: Dict): LineCheck[] {
  const lines = lyricLines(song.sections[index]?.lyrics)
  const sung = lines.filter(Boolean).length
  const beats = sung ? Math.max(1, Math.floor(sectionBeats(song, index) / sung)) : 0
  const letters = rhymeLetters(lines, dict)
  return lines.map((text, line) => {
    if (!text) return { text, syllables: 0, beats: 0, issues: [], fit: 'empty' }
    const spanish = isSpanishLine(text)
    // Spanish is counted by its own spelling rules, with sinalefa; the English stress check doesn't apply.
    const count = spanish ? spanishLineSyllables(text) : text.split(/\s+/).filter(Boolean).reduce((sum, word) => sum + syllables(word, dict), 0)
    const stress = spanish ? { issues: [] as string[] } : checkLine(text, { beatsAvailable: beats, dict })
    const issues = [...stress.issues]
    // About two syllables a beat is the most most singers can say clearly.
    if (count > beats * 2.5) issues.unshift(`${count} syllables in ${beats} beats is a lot to sing. Cut a few words or give this line more room.`)
    const lower = text.toLowerCase()
    for (const cliche of CLICHES) if (lower.includes(cliche)) issues.push(`"${cliche}" is a cliché. What would only you say here?`)
    const fit = count > beats * 2.5 ? 'over' : count > beats * 2 || stress.issues.length ? 'tight' : 'ok'
    return { text, syllables: count, beats, rhyme: letters[line], issues, fit }
  })
}

/** A, B, C… by end-rhyme sound; a line with no partner gets no letter. */
export function rhymeLetters(lines: string[], dict?: Dict): (string | undefined)[] {
  const groups: number[] = []
  const ends = lines.map(lastWord)
  // Spanish end words keep their accents (corazón), for Spanish rhyme rules.
  const spanishEnds = lines.map((line) => (isSpanishLine(line) ? line.split(/\s+/).filter(Boolean).at(-1) ?? '' : ''))
  const group: (number | undefined)[] = ends.map(() => undefined)
  ends.forEach((word, line) => {
    if (!word) return
    for (let earlier = 0; earlier < line; earlier++) {
      if (!ends[earlier]) continue
      if (spanishEnds[line] && spanishEnds[earlier]) {
        if (spanishRhyme(spanishEnds[line], spanishEnds[earlier])) { group[line] = group[earlier]; return }
        continue
      }
      const type = rhymeType(word, ends[earlier], dict)
      if (type && type !== 'consonance') { group[line] = group[earlier]; return }
    }
    group[line] = groups.length
    groups.push(line)
  })
  const sizes = new Map<number, number>()
  group.forEach((id) => { if (id !== undefined) sizes.set(id, (sizes.get(id) ?? 0) + 1) })
  const letterOf = new Map<number, string>()
  return group.map((id) => {
    if (id === undefined || (sizes.get(id) ?? 0) < 2) return undefined
    if (!letterOf.has(id)) letterOf.set(id, String.fromCharCode(65 + letterOf.size))
    return letterOf.get(id)
  })
}

/** Rhymes for the end of the line being written, perfect first, a few of each kind. */
export function rhymeIdeas(line: string, dict: Dict | undefined, perType = 6): { type: RhymeType; words: string[] }[] {
  const word = lastWord(line)
  // The rhyme dictionary is English; Spanish lines get their rhyme letters but no word list.
  if (!word || !dict || word.length < 2 || isSpanishLine(line)) return []
  return rhymesByType(word, dict, perType).filter((group) => group.words.length).slice(0, 3)
}

/** The whole song's lyrics with [Section] headers, for the Studio, karaoke and exports. */
export function songLyricsText(song: SongSpec): string {
  return song.sections
    .map((section, index) => (section.lyrics?.trim() ? `[${sectionName(song, index)}]\n${section.lyrics.trim()}` : ''))
    .filter(Boolean)
    .join('\n\n')
}

export const hasLyrics = (song: SongSpec) => song.sections.some((section) => section.lyrics?.trim())

/** The song with one section's lyrics changed. */
export function withSectionLyrics(song: SongSpec, index: number, text: string): SongSpec {
  return { ...song, sections: song.sections.map((section, at) => (at === index ? { ...section, lyrics: text } : section)) }
}

/**
 * After an edit rebuilds the song, puts each section's lyrics back on the section with the same
 * name ("Verse 2" to "Verse 2"). Sections that kept their words, or have new ones, are left alone.
 */
export function keepLyrics(before: SongSpec, after: SongSpec): SongSpec {
  if (before === after) return after
  if (before.story && !after.story) after = { ...after, story: before.story }
  if (before.lyricsFinal && !after.lyricsFinal) after = { ...after, lyricsFinal: before.lyricsFinal }
  if (!hasLyrics(before)) return after
  const byName = new Map(before.sections.map((section, index) => [sectionName(before, index), section.lyrics]))
  let changed = false
  const sections = after.sections.map((section, index) => {
    if (section.lyrics !== undefined) return section
    const words = byName.get(sectionName(after, index))
    if (!words?.trim()) return section
    changed = true
    return { ...section, lyrics: words }
  })
  return changed ? { ...after, sections } : after
}
