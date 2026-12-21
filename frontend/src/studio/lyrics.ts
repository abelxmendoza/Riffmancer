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
  /** Always true: placement is a layout estimate, never detected timing. */
  estimated: true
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
