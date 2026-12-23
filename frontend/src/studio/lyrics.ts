import { allLines, parseLyrics as parseSungLines } from '../lyrics/analyze'

/**
 * Lyrics for the Studio sing-along view. Plain data and pure functions.
 *
 * Placement is ESTIMATED: lines are spread across the song by section, not
 * detected from audio. The UI labels it that way and the text stays editable.
 * Nothing here claims to know when a word is actually sung.
 */

export interface LyricSection {
  name: string
  lines: string[]
}

export interface PlacedLine {
  section: string
  lineIndex: number
  text: string
  /** Estimated start/end in seconds. */
  start: number
  end: number
  tip: string
}

export interface PlacedLyrics {
  lines: PlacedLine[]
  duration: number
  /** False only when every line follows a time the singer set; otherwise a layout estimate. */
  estimated: boolean
}

/** Parses lyric text. `[Verse]`, `[Chorus]` headers start sections; blank lines split too. */
export function parseLyrics(text: string): LyricSection[] {
  const sections: LyricSection[] = []
  let current: LyricSection = { name: 'Verse', lines: [] }
  const push = () => {
    if (current.lines.length) sections.push(current)
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    const header = line.match(/^\[([^\]]+)\]$/) ?? line.match(/^(verse|chorus|bridge|intro|outro|pre-chorus|hook|breakdown|solo)\s*:?$/i)
    if (header) {
      push()
      current = { name: titleCase(header[1]), lines: [] }
    } else if (!line) {
      if (current.lines.length) {
        push()
        current = { name: nextSectionName(sections.length), lines: [] }
      }
    } else {
      current.lines.push(line)
    }
  }
  push()
  return sections
}

function titleCase(value: string): string {
  return value.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase())
}

function nextSectionName(index: number): string {
  return ['Verse', 'Chorus', 'Verse', 'Chorus', 'Bridge', 'Chorus'][index] ?? 'Verse'
}

const SECTION_TIPS: Record<string, string> = {
  Intro: 'Quiet and close. Save the big voice for later.',
  Verse: 'Conversational, on the beat. End lines clean so the next one lands.',
  'Pre-chorus': 'Build: a little louder each line, lean into the last word.',
  Chorus: 'Full voice, open vowels, sing to the back wall. This is the hook.',
  Hook: 'Full voice, open vowels, sing to the back wall. This is the hook.',
  Bridge: 'Pull back or flip the energy — contrast makes the last chorus hit.',
  Breakdown: 'Short, percussive, rhythmic. Leave space between lines.',
  Solo: 'No singing — let the guitar talk. Breathe.',
  Outro: 'Let it decay. Softer each repeat.',
}

const GENRE_TIPS: Record<string, string> = {
  metal: 'Warm up before screams. Hydrate; stop if it hurts.',
  darkwave: 'Low, detached, lots of space. Let the reverb do the drama.',
  ebm: 'Bark it like an order. Rhythm over melody.',
  punk: 'Fast and raw beats pretty. Commit to every line.',
  'post-punk': 'Deadpan and low. Understatement is the style.',
}

export function deliveryTip(section: string, genre: string): string {
  const base = SECTION_TIPS[section] ?? SECTION_TIPS.Verse
  const genreTip = GENRE_TIPS[genre] ?? (genre.startsWith('metal-') ? GENRE_TIPS.metal : undefined)
  return genreTip ? `${base} ${genreTip}` : base
}

/**
 * Places lines across `durationSeconds`: each section gets time in proportion
 * to its line count, lines evenly inside their section. Estimated, editable.
 */
export function placeLyrics(text: string, durationSeconds: number, genre = ''): PlacedLyrics {
  const sections = parseLyrics(text)
  const totalLines = sections.reduce((sum, section) => sum + section.lines.length, 0)
  const duration = Math.max(1, durationSeconds)
  const lines: PlacedLine[] = []
  let cursor = 0
  for (const section of sections) {
    const sectionSpan = totalLines ? (section.lines.length / totalLines) * duration : 0
    const perLine = section.lines.length ? sectionSpan / section.lines.length : 0
    section.lines.forEach((line, index) => {
      lines.push({
        section: section.name,
        lineIndex: lines.length,
        text: line,
        start: cursor + index * perLine,
        end: cursor + (index + 1) * perLine,
        tip: deliveryTip(section.name, genre),
      })
    })
    cursor += sectionSpan
  }
  return { lines, duration, estimated: true }
}

/**
 * Moves placed lines onto the start times the karaoke strip uses (tapped where tapped, else auto),
 * so both displays show the same line. Falls back to the estimate if the line counts differ.
 */
export function placeLyricsAt(placed: PlacedLyrics, times: readonly number[], estimated: boolean): PlacedLyrics {
  if (!placed.lines.length || times.length !== placed.lines.length) return placed
  const lines = placed.lines.map((line, index) => {
    const start = times[index]
    const next = times[index + 1] ?? Math.max(start, Math.min(placed.duration, start + LAST_LINE_SECONDS))
    return { ...line, start, end: Math.max(start, next) }
  })
  return { ...placed, lines, estimated }
}

const LAST_LINE_SECONDS = 4

/** Index of the line being sung at `seconds` (-1 before the first line ends... never: clamps). */
export function currentLineIndex(placed: PlacedLyrics, seconds: number): number {
  if (!placed.lines.length) return -1
  const index = placed.lines.findIndex((line) => seconds < line.end)
  return index === -1 ? placed.lines.length - 1 : index
}

/** 0-1 progress through the current line, for karaoke-style fill. */
export function lineProgress(line: PlacedLine, seconds: number): number {
  if (line.end <= line.start) return 1
  return Math.min(1, Math.max(0, (seconds - line.start) / (line.end - line.start)))
}

const TIME_STAMP = /^\s*\[(\d{1,3}):([0-5]?\d(?:\.\d{1,3})?)\]\s*(\S.*)$/

/**
 * Reads lyrics with a start time on each line (the LRC style, "[01:23.4] words"): returns the plain
 * text and one time per sung line, null for lines without a stamp. Undefined when nothing is timed.
 */
export function readTimedLyrics(text: string): { text: string; times: (number | null)[] } | undefined {
  const stamped = text.split(/\r?\n/).map((raw) => {
    const match = raw.match(TIME_STAMP)
    return match ? { text: match[3].trim(), time: Number(match[1]) * 60 + Number(match[2]) } : { text: raw, time: null }
  })
  if (!stamped.some((line) => line.time !== null)) return undefined
  // Keep only sung lines, in the same order the rest of the Studio counts them.
  let sung = 0
  const times: (number | null)[] = []
  const total = allLines(parseSungLines(stamped.map((line) => line.text).join('\n')))
  for (const line of stamped) {
    if (sung < total.length && line.text.trim() === total[sung].text.trim()) { times.push(line.time); sung++ }
  }
  return { text: stamped.map((line) => line.text).join('\n'), times }
}

export const STARTER_LYRICS = `[Verse]
Write your first line here
Second line answers it
Keep the rhythm in your head
Sing it like you mean it

[Chorus]
This is the part they remember
Sing it louder than before
This is the part they remember
Open up and give it more`
