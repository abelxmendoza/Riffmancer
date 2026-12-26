import { cleanWord, guessSyllables, isVowel, type Dict } from './words.js'

/**
 * Stress check (prosody): where each syllable of a line falls against the beat when it is sung
 * naturally, with stressed syllables on beats and weak ones in between. Flags lines that start with
 * a pickup, lines with more stresses than beats, weak syllables piled up between stresses, and
 * lines that won't fit the same melody as the matching line of an earlier verse or chorus.
 * Pure functions, so the Lyrics panel, the singing guide, Fret and tests share them.
 */

/** Short words that are usually sung weak even though the dictionary gives them a stress. */
const FUNCTION_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'but', 'nor', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'by', 'from', 'as', 'than', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'it', 'its', "it's", 'i', "i'm", "i'll", "i've", "i'd", 'me', 'my', 'you', "you're", 'your', 'we', 'us', 'our', 'he', 'him', 'his', 'she', 'her', 'they', 'them', 'their', 'that', 'this', 'so', 'if', 'when', 'can', 'could', 'would', 'should', 'will', 'shall', 'do', 'does', 'did', 'have', 'has', 'had', 'just', 'some', 'up', 'out', 'like', 'into', 'onto', 'then', 'there', "there's", 'where', 'who', 'what', 'how', 'all', 'yeah', 'oh'])

export interface Syllable {
  word: string
  /** Position of the word in the line. */
  wordIndex: number
  /** Which syllable of the word, and how many it has. */
  syllable: number
  of: number
  /** 2 = stressed (a beat), 1 = secondary stress, 0 = weak. */
  level: 0 | 1 | 2
  /** Where it lands, in beats from the first stressed syllable (beat 1 of the line's first bar). Pickups are negative. */
  beat: number
}

export interface LineStress {
  syllables: Syllable[]
  /** Weak syllables sung before the first stress (a pickup). */
  pickup: number
  /** How many stressed syllables, so how many beats the line leans on. */
  stresses: number
  /** Beats from the first stress to the end of the line. */
  beatsNeeded: number
  /** Problems to fix, most important first. */
  issues: string[]
  /** A gentle tip (pickup), shown even when nothing is wrong. */
  hint?: string
}

const word = (text: string) => text.replace(/[^A-Za-z'’¡!?-]/g, '') || text

/** Syllables of one word with their stress levels. */
export function wordStress(text: string, dict?: Dict): Omit<Syllable, 'wordIndex' | 'beat'>[] {
  const clean = cleanWord(text)
  const info = dict?.words.get(clean)
  let levels: (0 | 1 | 2)[]
  if (info) levels = info.phones.filter(isVowel).map((phone) => (phone.endsWith('1') ? 2 : phone.endsWith('2') ? 1 : 0))
  else levels = Array.from({ length: guessSyllables(text) }, (_, index) => (index === 0 ? 2 : 0))
  if (levels.length === 1) levels = [FUNCTION_WORDS.has(clean) ? 0 : 2]
  // Some long words only carry secondary stress in the dictionary: the strongest one leads.
  if (levels.length > 1 && !levels.includes(2)) levels[levels.indexOf(1) >= 0 ? levels.indexOf(1) : 0] = 2
  return levels.map((level, syllable) => ({ word: word(text), syllable, of: levels.length, level }))
}

/** Gaps of weak syllables between stresses take 8ths, or 16ths when there are more than one. */
const stepFor = (weak: number) => (weak <= 1 ? 0.5 : 0.25)

/**
 * Places a line's syllables: every stressed syllable on its own beat, weak syllables between them,
 * weak syllables before the first stress as a pickup.
 */
export function placeLine(text: string, dict?: Dict): Omit<LineStress, 'issues' | 'hint'> {
  const words = text.split(/\s+/).filter((part) => cleanWord(part))
  const syllables: Syllable[] = words.flatMap((part, wordIndex) => wordStress(part, dict).map((syllable) => ({ ...syllable, wordIndex, beat: 0 })))
  if (!syllables.length) return { syllables, pickup: 0, stresses: 0, beatsNeeded: 0 }
  let anchors = syllables.map((syllable, index) => (syllable.level === 2 ? index : -1)).filter((index) => index >= 0)
  if (!anchors.length) anchors = [0]
  const pickup = anchors[0]
  const pickupStep = stepFor(pickup)
  for (let index = 0; index < pickup; index += 1) syllables[index].beat = -(pickup - index) * pickupStep
  let beat = 0
  anchors.forEach((anchor, position) => {
    syllables[anchor].beat = beat
    const next = anchors[position + 1] ?? syllables.length
    const weak = next - anchor - 1
    const step = stepFor(weak)
    for (let offset = 1; offset <= weak; offset += 1) syllables[anchor + offset].beat = beat + offset * step
    beat += Math.max(1, Math.ceil((weak + 1) * step))
  })
  const last = syllables[syllables.length - 1]
  return { syllables, pickup, stresses: anchors.length, beatsNeeded: Math.max(1, Math.ceil(last.beat + 0.5)) }
}

const quote = (syllables: Syllable[]) => [...new Set(syllables.map((syllable) => syllable.word))].join(' ')

/** The stress check for one line, given how many beats it gets at this tempo. */
export function checkLine(text: string, options: { beatsAvailable: number; dict?: Dict }): LineStress {
  const placed = placeLine(text, options.dict)
  const { syllables, pickup, stresses } = placed
  const issues: string[] = []
  let hint: string | undefined
  if (!syllables.length) return { ...placed, issues }

  if (pickup) {
    const first = syllables[pickup]
    const lead = syllables.slice(0, pickup)
    const split = lead.some((syllable) => syllable.wordIndex === first.wordIndex)
    hint = split
      ? `“${first.word}” is stressed on its ${ordinal(first.syllable + 1)} syllable: sing the start as a pickup just before the beat, so the stress lands on 1, not the weak part.`
      : `“${quote(lead)}” is a pickup: start it just before the beat so “${first.word}” lands on 1.`
    if (pickup >= 4) issues.push(`${pickup} weak syllables before the first stress (“${quote(lead)}”). That is a long run-up: cut a word or start on a stronger one.`)
  }

  // Weak syllables piled up between two stresses blur together (a secondary stress breaks the run).
  let run: Syllable[] = []
  syllables.forEach((syllable, index) => {
    if (syllable.level === 0 && index >= pickup) { run.push(syllable); return }
    if (run.length >= 4) issues.push(`${run.length} weak syllables in a row (“${quote(run)}”) before “${syllable.word}”. They blur together: cut one, or use a word with a stress in it.`)
    run = []
  })
  if (run.length >= 4) issues.push(`The line ends on ${run.length} weak syllables in a row (“${quote(run)}”). End on a stressed word so it lands.`)

  if (placed.beatsNeeded > options.beatsAvailable) issues.unshift(`${stresses} stressed syllables need about ${placed.beatsNeeded} beats, one each, but the line gets ${options.beatsAvailable} at this tempo. Some stresses will land between beats: cut a word, or give the line another bar.`)
  return { ...placed, issues, hint }
}

const ordinal = (value: number) => (value === 1 ? 'first' : value === 2 ? 'second' : value === 3 ? 'third' : `${value}th`)

/** "Verse 2" → "verse": sections that are sung to the same melody. */
export const sectionKind = (name: string) => name.toLowerCase().replace(/\d+|[^a-z ]/g, '').replace(/\s+/g, ' ').trim()

/**
 * Lines sung to the same melody (line N of each verse, line N of each chorus) should lean on the
 * same number of stresses and enter the same way. Returns a note per later line that doesn't.
 */
export function matchRepeats(lines: { section: string; sectionIndex: number; position: number; text: string; stress: LineStress }[]): Map<number, string> {
  const notes = new Map<number, string>()
  const first = new Map<string, (typeof lines)[number]>()
  for (const line of lines) {
    const key = `${sectionKind(line.section)}#${line.position}`
    const earlier = first.get(key)
    if (!earlier) { first.set(key, line); continue }
    if (earlier.sectionIndex === line.sectionIndex || earlier.text.toLowerCase() === line.text.toLowerCase()) continue
    const where = `line ${line.position + 1} of ${earlier.section}`
    if (Math.abs(earlier.stress.stresses - line.stress.stresses) >= 2) notes.set(line.sectionIndex * 1000 + line.position, `Leans on ${line.stress.stresses} stresses where ${where} has ${earlier.stress.stresses}. Sung to the same melody, some stresses will land off the beat. Match the count.`)
    else if (earlier.stress.pickup !== line.stress.pickup && Math.abs(earlier.stress.pickup - line.stress.pickup) >= 2) notes.set(line.sectionIndex * 1000 + line.position, `Starts with ${line.stress.pickup} weak syllable${line.stress.pickup === 1 ? '' : 's'} before the first stress where ${where} has ${earlier.stress.pickup}. Make them enter the same way so the melody fits both.`)
  }
  return notes
}

/** Marks for display: ● stressed, ○ secondary, · weak. */
export const stressMarks = (syllables: Pick<Syllable, 'level'>[]) => syllables.map((syllable) => (syllable.level === 2 ? '●' : syllable.level === 1 ? '○' : '·')).join('')

/** Which beat of the bar (1-based) a placed beat falls on, or "" when it is between beats. */
export function beatLabel(beat: number, beatsPerBar: number): string {
  if (beat < 0) return '↗'
  if (Math.abs(beat - Math.round(beat)) > 0.01) return ''
  return String((Math.round(beat) % beatsPerBar) + 1)
}
