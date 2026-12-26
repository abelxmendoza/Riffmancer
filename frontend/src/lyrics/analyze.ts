import { checkLine, matchRepeats, type LineStress } from './prosody.js'
import { cleanWord, rhymeKind, rhymeType, stresses, syllables, type Dict, type RhymeType } from './words.js'

/**
 * Reads lyrics against the beat: syllables and stress per line, how many bars each line takes at
 * the genre's delivery speed, the rhyme scheme, repetition, the hook, imagery and clichés. Pure
 * functions, so Fret, the Studio and tests share them.
 */

export interface LyricLine {
  /** Position among all sung lines, counting from 0 (headers and blank lines don't count). */
  index: number
  text: string
  section: string
}

export interface LyricSection {
  name: string
  lines: LyricLine[]
}

const HEADER = /^\s*(?:\[(.+?)\]|\((.+?)\)|((?:intro|verse|pre-?chorus|chorus|hook|bridge|breakdown|outro|coro|verso|puente|refrain)(?:\s*\d+)?)\s*:?)\s*$/i

export function parseLyrics(text: string): LyricSection[] {
  const sections: LyricSection[] = []
  let current: LyricSection | undefined
  let index = 0
  for (const raw of text.split('\n')) {
    const header = raw.match(HEADER)
    if (header) {
      current = { name: (header[1] ?? header[2] ?? header[3]).trim(), lines: [] }
      sections.push(current)
      continue
    }
    const line = raw.trim()
    if (!line) continue
    if (!current) { current = { name: sections.length ? `Part ${sections.length + 1}` : 'Verse', lines: [] }; sections.push(current) }
    current.lines.push({ index: index++, text: line, section: current.name })
  }
  return sections.filter((section) => section.lines.length)
}

export const allLines = (sections: LyricSection[]) => sections.flatMap((section) => section.lines)

/** How fast the genre usually delivers words, in syllables per second (sung or rapped). */
export const DELIVERY: Record<string, { rate: number; tip: string }> = {
  'post-punk': { rate: 3, tip: 'Post punk vocals sit back and talk-sing: flat, cool delivery, few words per bar, lots of space. Land the key word on beat 1 and let the bass fill the gaps.' },
  metal: { rate: 2.6, tip: 'Metal lines are short and punchy so screams stay clear. Put the hardest consonants (k, t, g) on the snare, hold the vowels in cleans, and breathe before the riff changes.' },
  punk: { rate: 4, tip: 'Punk is fast and shouted: short lines, simple words, chant-able choruses. Repeat the chorus line so a crowd can yell it back.' },
  'drum-and-bass': { rate: 4.5, tip: 'Over drum and bass you can MC double-time over the breaks, or sing long floating lines at half-time. Pick one per section, and leave the drop to the bass.' },
  reggaeton: { rate: 4.5, tip: 'Ride the dembow: stress lands on the "boom-ch-boom-chick" pattern. Short repeated hooks, call-and-response ad-libs, and a melodic coro.' },
  'boom-bap': { rate: 5, tip: 'Boom bap is about flow: stack internal rhymes, end bars on the snare, and vary the rhythm so it is not one long run of 16th notes.' },
  house: { rate: 2.4, tip: 'House vocals are few words, long notes and lots of repetition. One strong phrase can carry the whole track.' },
}

const DEFAULT_DELIVERY = { rate: 3.2, tip: 'Aim to land the most important word of each line on a strong beat, and leave a breath between lines.' }

export const deliveryFor = (genreId: string | undefined) => DELIVERY[genreId ?? ''] ?? DEFAULT_DELIVERY

/** Common phrases that are worn out in lyrics; better to swap in something only you would say. */
export const CLICHES = [
  'heart of stone', 'tears like rain', 'fire in my soul', 'burning desire', 'broken heart', 'end of the road', 'light at the end of the tunnel', 'cold as ice', 'set me free', 'pain inside', 'deep inside', 'all alone', 'falling apart', 'through the night', 'one more time', 'never let you go', 'lost without you', 'can\'t live without', 'time will tell', 'meant to be', 'shattered dreams', 'the pain is real', 'tear me apart', 'demons inside', 'rise from the ashes', 'eyes like the ocean', 'heart on my sleeve', 'only time will tell', 'walk away', 'feel alive',
]

/** Abstract feeling words (they tell) versus concrete sensory words (they show). */
const ABSTRACT = new Set(['love', 'pain', 'hate', 'sad', 'sadness', 'happy', 'happiness', 'lonely', 'loneliness', 'fear', 'hope', 'despair', 'anger', 'angry', 'emotion', 'emotions', 'feel', 'feeling', 'feelings', 'soul', 'heart', 'life', 'forever', 'everything', 'nothing', 'truth', 'freedom', 'darkness', 'misery', 'sorrow', 'grief', 'joy', 'beauty', 'passion', 'desire', 'faith', 'destiny', 'fate', 'dream', 'dreams', 'memory', 'memories', 'hurt', 'broken', 'lost'])
export const SENSORY = /\b(red|blue|black|white|grey|gray|gold|silver|neon|rust|smoke|ash|glass|chrome|concrete|asphalt|rain|snow|frost|salt|blood|bone|teeth|skin|hands?|fingers?|mouth|lips|eyes|hair|breath|sweat|cigarettes?|coffee|whiskey|beer|wine|bottle|kitchen|street|streetlights?|bus|train|car|engine|radio|tv|phone|screen|window|door|mirror|bed|sheets|floor|ceiling|stairs|roof|parking|motel|bar|club|basement|church|river|ocean|sea|beach|sand|desert|highway|bridge|city|sirens?|thunder|static|hum|buzz|scream|whisper|knock|crack|shatter|burn|freeze|bleed|drip|rot|rust|stink|smell|taste|bitter|sour|sweet|cold|hot|wet|sharp|heavy|velvet|leather|denim|paper|ink|candle|match|lighter|flame|ember|moon|sun|stars?|clouds?|fog|dust|dirt|mud|grass|trees?|leaves|flowers?|roses?|thorns?|knife|gun|chain|wire|needle|pill|ghost|shadow|ceiling fan|tile|keys)\b/

export interface LineReport extends LyricLine {
  syllables: number
  /** Stress per syllable (1 stressed). */
  stress: number[]
  /** Seconds and bars it takes at the genre's delivery speed. */
  seconds: number
  bars: number
  endWord: string
  /** Rhyme letter within its section (A, B, …), or "" for a line with no rhyme partner. */
  rhyme: string
  /** How settled the rhyme with its partner line is (perfect … consonance). */
  rhymeType?: RhymeType
  /** Stress check: where the syllables land against the beat, and what to fix. */
  prosody: LineStress
  /** How many times this exact line appears in the song. */
  repeats: number
  notes: string[]
}

export interface LyricsReport {
  lines: LineReport[]
  sections: { name: string; scheme: string; averageBars: number }[]
  hook?: string
  repeatedLines: { text: string; count: number }[]
  overused: { word: string; count: number }[]
  cliches: string[]
  /** 0–1: share of concrete, sensory words among the feeling-and-image words. */
  imagery: number
  abstractWords: string[]
  delivery: { rate: number; tip: string }
  /** Overall tips, most useful first. */
  tips: string[]
}

export const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'i', 'you', 'me', 'my', 'your', 'we', 'it', 'is', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'be', 'am', 'are', 'was', 'that', 'this', 'so', 'just', 'oh', 'yeah', 'im', "i'm", 'all', 'up', 'down', 'like', 'dont', "don't", 'no', 'not', 'do', 'its', "it's", 'when', 'what', 'if', 'out', 'can', 'get', 'got', 'now', 'they', 'he', 'she', 'his', 'her', 'our', 'us', 'from', 'as', 'by', 'will', 'cause', 'gonna', 'wanna'])

const norm = (line: string) => line.toLowerCase().replace(/[^a-z' ]/g, '').replace(/\s+/g, ' ').trim()

export function analyzeLyrics(text: string, options: { bpm: number; beatsPerBar?: number; genreId?: string; dict?: Dict }): LyricsReport {
  const { bpm, beatsPerBar = 4, genreId, dict } = options
  const sections = parseLyrics(text)
  const lines = allLines(sections)
  const delivery = deliveryFor(genreId)
  const barSeconds = (60 / Math.max(30, bpm)) * beatsPerBar
  const counts = new Map<string, number>()
  for (const line of lines) counts.set(norm(line.text), (counts.get(norm(line.text)) ?? 0) + 1)

  const reports: LineReport[] = lines.map((line) => {
    const words = line.text.split(/\s+/).filter((word) => cleanWord(word))
    const stress = words.flatMap((word) => stresses(word, dict))
    const count = words.reduce((sum, word) => sum + syllables(word, dict), 0)
    const seconds = count / delivery.rate
    const bars = seconds / barSeconds
    const prosody = checkLine(line.text, { beatsAvailable: Math.max(1, Math.ceil(bars - 0.15)) * beatsPerBar, dict })
    return { ...line, syllables: count, stress, seconds, bars, endWord: cleanWord(words[words.length - 1] ?? ''), rhyme: '', prosody, repeats: counts.get(norm(line.text)) ?? 1, notes: [] }
  })
  // Line N of each verse (or chorus) is sung to the same melody, so its stresses should match.
  const repeatNotes = matchRepeats(sections.flatMap((section, sectionIndex) => section.lines.map((line, position) => ({ section: section.name, sectionIndex, position, text: line.text, stress: reports[line.index].prosody }))))
  sections.forEach((section, sectionIndex) => section.lines.forEach((line, position) => {
    const note = repeatNotes.get(sectionIndex * 1000 + position)
    if (note) reports[line.index].prosody.issues.push(note)
  }))

  const sectionSummaries = sections.map((section) => {
    const inSection = reports.filter((line) => line.section === section.name && section.lines.some((other) => other.index === line.index))
    // Rhyme letters: lines whose end words rhyme share a letter.
    const letters: string[] = []
    let next = 0
    inSection.forEach((line, position) => {
      const partner = inSection.slice(0, position).findIndex((other) => rhymeKind(other.endWord, line.endWord, dict))
      if (partner >= 0) letters[position] = letters[partner]
      else letters[position] = String.fromCharCode(65 + (next++ % 26))
    })
    inSection.forEach((line, position) => {
      const shared = letters.filter((letter) => letter === letters[position]).length > 1
      line.rhyme = shared ? letters[position] : ''
      const partner = inSection.find((other, index) => index !== position && letters[index] === letters[position])
      if (shared && partner) line.rhymeType = rhymeType(partner.endWord, line.endWord, dict)
    })
    const average = inSection.reduce((sum, line) => sum + line.bars, 0) / Math.max(1, inSection.length)
    // A line far longer or shorter than its neighbours breaks the flow.
    for (const line of inSection) {
      if (inSection.length >= 2 && line.bars > average * 1.45 && line.syllables - Math.round(average * barSeconds * delivery.rate) >= 3) line.notes.push(`Crowded: about ${line.syllables} syllables where the others have ${Math.round(average * barSeconds * delivery.rate)}. Cut a word or split it into two lines.`)
      else if (inSection.length >= 2 && line.bars < average * 0.55 && line.syllables >= 1) line.notes.push('Short next to its neighbours: hold a note, repeat a word, or leave the gap on purpose.')
      if (line.bars > 2.2) line.notes.push(`Takes about ${line.bars.toFixed(1)} bars at this tempo. Most lines fit in 1 or 2.`)
      const lower = line.text.toLowerCase()
      for (const cliche of CLICHES) if (lower.includes(cliche)) line.notes.push(`"${cliche}" is a cliché. What would only you say here?`)
      line.notes.push(...line.prosody.issues)
    }
    return { name: section.name, scheme: letters.map((letter, position) => (inSection[position].rhyme ? letter : 'x')).join(''), averageBars: average }
  })

  const repeatedLines = [...counts.entries()].filter(([, count]) => count > 1).map(([line, count]) => ({ text: lines.find((other) => norm(other.text) === line)!.text, count })).sort((a, b) => b.count - a.count)
  const chorus = sections.find((section) => /chorus|hook|coro|refrain/i.test(section.name))
  const hook = repeatedLines[0]?.text ?? chorus?.lines[0]?.text

  const wordCounts = new Map<string, number>()
  const abstractWords = new Set<string>()
  let abstract = 0
  let sensory = 0
  for (const line of lines) {
    for (const word of line.text.split(/\s+/).map(cleanWord).filter(Boolean)) {
      if (!STOP.has(word) && word.length > 2) wordCounts.set(word, (wordCounts.get(word) ?? 0) + 1)
      if (ABSTRACT.has(word)) { abstract += 1; abstractWords.add(word) }
    }
    sensory += (line.text.toLowerCase().match(new RegExp(SENSORY.source, 'g')) ?? []).length
  }
  const repeatedWords = new Set(repeatedLines.flatMap((line) => line.text.split(/\s+/).map(cleanWord)))
  const overused = [...wordCounts.entries()].filter(([word, count]) => count >= 4 && !repeatedWords.has(word)).map(([word, count]) => ({ word, count })).sort((a, b) => b.count - a.count).slice(0, 5)
  const cliches = CLICHES.filter((cliche) => text.toLowerCase().includes(cliche))
  const imagery = abstract + sensory ? sensory / (abstract + sensory) : 0

  const tips: string[] = []
  if (!lines.length) tips.push('Start with one true line about what happened. Rhyme and polish come later.')
  else {
    if (!hook) tips.push('No hook yet. Pick your strongest line and repeat it: it becomes the chorus.')
    if (lines.length >= 4 && imagery < 0.35) tips.push(`Lots of telling words (${[...abstractWords].slice(0, 4).join(', ')}). Show it instead: what did you see, hear, touch? A cold coffee says "lonely" better than "lonely".`)
    if (sectionSummaries.some((section) => section.scheme.length >= 4 && !/[A-Z]/.test(section.scheme.replace(/x/g, '')))) tips.push('Some sections have no rhymes at all. Near rhymes count: "home" and "alone", "fire" and "tired".')
    if (cliches.length) tips.push(`Swap the clichés (${cliches.slice(0, 3).join(', ')}) for something only you would say.`)
    if (overused.length) tips.push(`"${overused[0].word}" shows up ${overused[0].count} times outside the hook. Save repetition for the hook so it hits harder.`)
    if (reports.some((line) => line.notes.some((note) => note.startsWith('Crowded')))) tips.push('A few lines are crowded for this tempo (marked below). Fewer words, more punch.')
    const stressed = reports.filter((line) => line.prosody.issues.length).length
    if (stressed) tips.push(`Stress check: ${stressed} line${stressed === 1 ? '' : 's'} won't sit right on the beat (marked below). Stressed syllables (●) belong on beats, and lines sung to the same melody need the same number of them.`)
  }
  tips.push(delivery.tip)
  return { lines: reports, sections: sectionSummaries, hook, repeatedLines, overused, cliches, imagery, abstractWords: [...abstractWords], delivery, tips }
}

/**
 * When each line starts, for karaoke without tapping: lines follow each other from `startBar`,
 * each taking the whole bars it needs (at least one), with sections starting on a fresh bar.
 * When a [Section] matches a section heard in the beat (`beatSections`, by name), its lines start
 * where that section starts and share its bars evenly.
 */
export function autoTimes(report: LyricsReport, options: { bpm: number; beatsPerBar?: number; startBar?: number; beatSections?: { name: string; startBar: number; bars: number }[] }): number[] {
  const barSeconds = (60 / Math.max(30, options.bpm)) * (options.beatsPerBar ?? 4)
  let bar = Math.max(1, options.startBar ?? 1) - 1
  let section: string | undefined
  let share = 0
  return report.lines.map((line) => {
    if (line.section !== section) {
      section = line.section
      bar = Math.ceil(bar)
      share = 0
      const heard = options.beatSections?.find((part) => part.name.toLowerCase() === line.section.toLowerCase())
      if (heard) {
        const count = report.lines.filter((other) => other.section === line.section).length
        bar = Math.max(bar, heard.startBar - 1)
        share = Math.floor(heard.bars / Math.max(1, count))
      }
    }
    const start = bar * barSeconds
    bar += Math.max(1, share, Math.ceil(line.bars - 0.15))
    return start
  })
}

/** The line being sung at `seconds` (or -1 before the first) given each line's start time. */
export function lineAt(times: (number | null | undefined)[], seconds: number): number {
  let current = -1
  times.forEach((time, index) => { if (typeof time === 'number' && time <= seconds + 0.02 && (current < 0 || time >= (times[current] ?? -Infinity))) current = index })
  return current
}
