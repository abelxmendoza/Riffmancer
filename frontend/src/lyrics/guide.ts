import { NOTE_NAMES, noteName, scaleStepToMidi } from '../beatmaker/theory'
import { analyzeSong, type Confidence, type SongInput } from '../song/listen'
import { deliveryFor, type LineReport, type LyricsReport } from './analyze'
import type { FeelingBank } from './brainstorm'
import { placeLine } from './prosody'
import { cleanWord, stresses, type Dict } from './words'

/**
 * Writing to the beat: listen to the instrumental for its tempo, key and sections, plan how many
 * lines each section wants (with repetition, delivery and effects), draft starter lines from a
 * feeling, and give every sung line a suggested melody, note lengths and effects for karaoke.
 *
 * All of it is a starting point. The suggestions follow common genre habits; the singer's ear wins.
 */

export type SectionRole = 'intro' | 'verse' | 'pre' | 'chorus' | 'drop' | 'bridge' | 'breakdown' | 'outro'
export type Voice = 'low' | 'mid' | 'high'
export type KeyScale = 'major' | 'minor'

export interface BeatSection {
  name: string
  role: SectionRole
  /** 1-based bar the section starts on. */
  startBar: number
  bars: number
  /** 0–1, relative to the rest of the song. */
  energy: number
  level: 'low' | 'mid' | 'high'
}

export interface BeatMap {
  /** Tempo the bars were measured at (the session's, unless asked otherwise). */
  bpm: number
  /** What the instrumental itself seems to be at. Can be half or double. */
  heardBpm: number
  bpmConfidence: Confidence
  root: number
  scale: KeyScale
  keyConfidence: Confidence
  beatsPerBar: number
  /** Loudness per bar, 0–1. */
  barEnergy: number[]
  sections: BeatSection[]
}

const ROLE_LABEL: Record<SectionRole, string> = { intro: 'Intro', verse: 'Verse', pre: 'Pre-chorus', chorus: 'Chorus', drop: 'Drop', bridge: 'Bridge', breakdown: 'Breakdown', outro: 'Outro' }

const percentile = (values: number[], p: number) => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))))]
}

/** Loudness of each bar of the song (0–1), with `start` = song time of the buffer's first sample. */
export function barEnergies(input: SongInput, options: { bpm: number; beatsPerBar: number; start?: number }): number[] {
  const { sampleRate, channels } = input
  const length = Math.min(...channels.map((channel) => channel.length))
  const start = options.start ?? 0
  const barSeconds = (60 / options.bpm) * options.beatsPerBar
  const total = Math.ceil((start + length / sampleRate) / barSeconds)
  const step = Math.max(1, Math.floor(sampleRate / 2000))
  const levels: number[] = []
  for (let bar = 0; bar < total; bar++) {
    const from = Math.max(0, Math.floor((bar * barSeconds - start) * sampleRate))
    const to = Math.min(length, Math.floor(((bar + 1) * barSeconds - start) * sampleRate))
    let sum = 0, count = 0
    for (let i = from; i < to; i += step) for (const channel of channels) { sum += channel[i] * channel[i]; count++ }
    levels.push(count ? 10 * Math.log10(Math.max(1e-10, sum / count)) : -100)
  }
  const audible = levels.filter((level) => level > -70)
  const low = percentile(audible, 3)
  const high = percentile(audible, 95)
  return levels.map((level) => (level <= -70 ? 0 : Math.max(0, Math.min(1, (level - low) / Math.max(3, high - low)))))
}

/** Groups bars into 4-bar phrases, merges phrases of the same energy, and names the sections. */
export function findSections(energy: number[], genreId?: string): BeatSection[] {
  if (!energy.length) return []
  const phrase = energy.length > 96 ? 8 : 4
  const blocks: { start: number; bars: number; energy: number }[] = []
  for (let start = 0; start < energy.length; start += phrase) {
    const slice = energy.slice(start, start + phrase)
    blocks.push({ start, bars: slice.length, energy: slice.reduce((a, b) => a + b, 0) / slice.length })
  }
  const level = (value: number): BeatSection['level'] => (value < 0.4 ? 'low' : value < 0.72 ? 'mid' : 'high')
  const merged: { start: number; bars: number; energy: number; level: BeatSection['level'] }[] = []
  for (const block of blocks) {
    const last = merged[merged.length - 1]
    const blockLevel = level(block.energy)
    if (last && last.level === blockLevel && last.bars + block.bars <= 16) {
      last.energy = (last.energy * last.bars + block.energy * block.bars) / (last.bars + block.bars)
      last.bars += block.bars
    } else merged.push({ ...block, level: blockLevel })
  }
  // A last fragment shorter than a phrase joins the section before it.
  if (merged.length > 1 && merged[merged.length - 1].bars < phrase) { const tail = merged.pop()!; merged[merged.length - 1].bars += tail.bars }

  const dance = genreId === 'drum-and-bass' || genreId === 'house'
  const counts = new Map<SectionRole, number>()
  return merged.map((block, index) => {
    const next = merged[index + 1]
    let role: SectionRole
    if (block.level === 'high') role = dance ? 'drop' : 'chorus'
    else if (index === 0 && block.level !== 'mid') role = 'intro'
    else if (index === merged.length - 1 && block.level === 'low') role = 'outro'
    else if (block.level === 'mid' && next?.level === 'high' && block.bars <= 4) role = 'pre'
    else if (block.level === 'low') role = genreId === 'metal' ? 'breakdown' : 'bridge'
    else role = 'verse'
    const count = (counts.get(role) ?? 0) + 1
    counts.set(role, count)
    const repeatable = role === 'verse' || role === 'chorus' || role === 'drop'
    return { name: repeatable ? `${ROLE_LABEL[role]} ${count}` : ROLE_LABEL[role], role, startBar: block.start + 1, bars: block.bars, energy: Math.round(block.energy * 100) / 100, level: block.level }
  })
}

/** Listens to the instrumental: tempo and key from the music, sections from how loud each bar is. */
export function mapBeat(input: SongInput, options: { bpm?: number; beatsPerBar: number; start?: number; genreId?: string }): BeatMap {
  const heard = analyzeSong(input)
  const bpm = options.bpm ?? heard.bpm
  const barEnergy = barEnergies(input, { bpm, beatsPerBar: options.beatsPerBar, start: options.start })
  return { bpm, heardBpm: heard.bpm, bpmConfidence: heard.bpmConfidence, root: heard.root, scale: heard.scale, keyConfidence: heard.keyConfidence, beatsPerBar: options.beatsPerBar, barEnergy, sections: findSections(barEnergy, options.genreId) }
}

export const keyLabel = (root: number, scale: KeyScale) => `${NOTE_NAMES[root]} ${scale}`

// ---- Planning lyrics for the beat ----

export interface PlanSection {
  section: BeatSection
  lines: number
  /** Syllables to aim for per line (leaves room to breathe). */
  syllables: number
  barsPerLine: number
  repeat: string
  delivery: string
  effects: string[]
  draft: string[]
}

type Random = () => number
const pick = <T,>(items: T[], random: Random): T => items[Math.floor(random() * items.length) % items.length]
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
/** "fade" → "fading", "echo" → "echoing", "snap" → "snapping". */
export const gerund = (verb: string) => (/ie$/.test(verb) ? `${verb.slice(0, -2)}ying` : /[^aeiou]e$/.test(verb) ? `${verb.slice(0, -1)}ing` : /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(verb) ? `${verb}${verb.slice(-1)}ing` : `${verb}ing`)

/** Bars per sung line for each genre and section. */
function barsPerLine(role: SectionRole, genreId?: string): number {
  const fast = genreId === 'punk' || genreId === 'reggaeton' || genreId === 'boom-bap'
  if (role === 'breakdown' || role === 'drop') return 2
  if (role === 'chorus') return fast ? 1 : 2
  return fast ? 1 : 2
}

const REPEAT: Record<SectionRole, string> = {
  intro: 'Optional: one tag line or ad-libs, or let the beat breathe.',
  verse: 'No repeats: verses tell the story. Rhyme in pairs (AABB) or every other line (ABAB).',
  pre: 'Build up: the same short phrase twice, rising, so the chorus feels like a release.',
  chorus: 'The hook: sing the main line, answer it, sing it again. Same words every chorus; change one word in the last one.',
  drop: 'Few words: one chopped hook phrase repeated, or leave the drop to the beat.',
  bridge: 'Something new: a different angle, a question, or one line repeated quietly.',
  breakdown: 'One short, heavy line (2–5 words) repeated so it hits like a riff.',
  outro: 'Fade out on the hook, or a spoken last line.',
}

function deliveryText(role: SectionRole, genreId: string | undefined): string {
  const g = genreId ?? ''
  if (g === 'post-punk') return role === 'chorus' ? 'Open up a little: same cool tone, held last words.' : 'Talk-sing, flat and close, behind the beat.'
  if (g === 'metal') return role === 'chorus' ? 'Cleans or gang vocals: long held vowels.' : role === 'breakdown' ? 'Lowest scream or guttural, rhythmic with the kick.' : 'Screams: punchy, consonants on the snare.'
  if (g === 'punk') return role === 'chorus' ? 'Shout it, gang-vocal style, so a crowd can yell it back.' : 'Fast and snotty, half-shouted.'
  if (g === 'reggaeton') return role === 'chorus' ? 'Melodic coro, smooth and repeated, ad-libs answering.' : 'Ride the dembow: stressed syllables on the boom and the chick.'
  if (g === 'drum-and-bass') return role === 'drop' ? 'MC double-time chops, or one held hook word.' : 'Long floating notes at half-time.'
  if (role === 'chorus') return 'Bigger and higher than the verse; hold the last word.'
  return 'Conversational, the key word on beat 1.'
}

function sectionEffects(role: SectionRole, genreId: string | undefined): string[] {
  const g = genreId ?? ''
  const out: string[] = []
  if (role === 'intro' || role === 'outro') out.push('Dry and close, or a whisper')
  if (role === 'verse') out.push(g === 'post-punk' ? 'Slapback echo, dry room' : g === 'metal' ? 'Scream preset, tight gate' : 'Lead preset, a little room')
  if (role === 'pre') out.push('Add a quiet double', 'Filter sweep opening up')
  if (role === 'chorus' || role === 'drop') out.push('Double track', 'Harmony a third up on the repeat', 'Bigger reverb than the verse')
  if (role === 'bridge') out.push('Telephone/lo-fi filter or spoken')
  if (role === 'breakdown') out.push('Guttural or lowest scream, octave-down layer')
  if (g === 'reggaeton' && role !== 'intro') out.push('Ad-libs in the gaps (eh, yeah, dale)')
  if (g === 'drum-and-bass' && role === 'drop') out.push('Stutter-chop the last word')
  return out
}

/** Short starter lines from the feeling's images, sized for the section. Meant to be rewritten. */
function draftLines(role: SectionRole, count: number, feeling: FeelingBank, random: Random): string[] {
  if (count <= 0) return []
  const name = feeling.label.toLowerCase()
  const image = () => capital(pick(feeling.images, random))
  const place = () => pick(feeling.places, random)
  const object = () => pick(feeling.objects, random)
  const verb = () => pick(feeling.verbs, random)
  if (role === 'chorus' || role === 'drop' || role === 'outro') {
    const hook = pick([`I ${verb()} and I ${verb()}`, `Still ${gerund(verb())}`, `You left me ${object()}`, `This ${name} won’t ${verb()}`, `Don’t ${verb()} me now`, `${capital(gerund(verb()))} out`], random)
    const answer = pick([`and I can’t get it out`, `over and over again`, `like ${object()} in the dark`, `${image()}`], random)
    return Array.from({ length: count }, (_, index) => (index % 2 === 0 ? capital(hook) : capital(answer)))
  }
  if (role === 'breakdown') return Array.from({ length: count }, () => capital(`${verb()} it down`))
  if (role === 'pre') return Array.from({ length: count }, (_, index) => (index === count - 1 ? `And I ${verb()}…` : `Closer to ${place()}`))
  if (role === 'intro') return [capital(`${place()}`)].slice(0, count)
  const templates = [
    () => image(),
    () => `In ${place()}, I ${verb()}`,
    () => `${capital(object())} on the floor`,
    () => `I ${verb()} like ${object()}`,
    () => `${capital(place())}, nobody there`,
    () => `You ${verb()}, I don’t`,
  ]
  const out: string[] = []
  let guard = 0
  while (out.length < count && guard++ < 50) { const line = pick(templates, random)(); if (!out.includes(line)) out.push(line) }
  return out
}

export function planLyrics(map: Pick<BeatMap, 'bpm' | 'beatsPerBar' | 'sections'>, options: { genreId?: string; feeling: FeelingBank; random?: Random }): PlanSection[] {
  const random = options.random ?? Math.random
  const rate = deliveryFor(options.genreId).rate
  const barSeconds = (60 / map.bpm) * map.beatsPerBar
  return map.sections.map((section) => {
    const per = barsPerLine(section.role, options.genreId)
    let lines = Math.floor(section.bars / per)
    if (section.role === 'intro' || section.role === 'outro') lines = Math.min(lines, 2)
    if (section.role === 'pre') lines = Math.min(lines, 2)
    if (section.role === 'breakdown') lines = Math.min(lines, 4)
    const syllables = Math.max(3, Math.round(per * barSeconds * rate * 0.8))
    return {
      section,
      lines,
      syllables: section.role === 'breakdown' ? Math.min(syllables, 5) : syllables,
      barsPerLine: per,
      repeat: REPEAT[section.role],
      delivery: deliveryText(section.role, options.genreId),
      effects: sectionEffects(section.role, options.genreId),
      draft: draftLines(section.role, lines, options.feeling, random),
    }
  })
}

/** The plan as lyrics text with section headers, ready for the Write tab. */
export function planText(plan: PlanSection[]): string {
  return plan.filter((part) => part.draft.length).map((part) => `[${part.section.name}]\n${part.draft.join('\n')}`).join('\n\n')
}

/** The first bar of the first section that has lines, for karaoke's auto timing. */
export const firstSungBar = (plan: PlanSection[]) => plan.find((part) => part.draft.length)?.section.startBar ?? 1

// ---- Per-line guide for karaoke ----

export interface GuideNote {
  word: string
  /** Syllable within the word, from 0. */
  syllable: number
  /** null = unpitched (scream, spoken). */
  midi: number | null
  /** Beats from the line's start. */
  beat: number
  beats: number
}

export interface LineGuide {
  notes: GuideNote[]
  range: string
  contour: '→' | '↗' | '↘' | '↗↘'
  hold?: { word: string; beats: number }
  effects: string[]
  delivery: string
  repeat?: string
  /** True when the line is screamed or spoken rather than sung on a pitch. */
  unpitched: boolean
}

export interface GuideOptions {
  genreId?: string
  root: number
  scale: KeyScale
  voice: Voice
  beatsPerBar: number
  dict?: Dict
}

const HOME: Record<Voice, number> = { low: 48, mid: 48, high: 60 }

/** The home note (the key's root) in the singer's range. */
export function homeNote(root: number, voice: Voice): number {
  const midi = HOME[voice] + root
  return voice === 'low' && root >= 7 ? midi - 12 : voice === 'mid' && root < 4 ? midi + 12 : midi
}

/** Which kind of section a line is in: from its [header], else from where it falls in the beat. */
export function roleOf(sectionName: string, seconds?: number, map?: Pick<BeatMap, 'bpm' | 'beatsPerBar' | 'sections'>): SectionRole {
  const name = sectionName.toLowerCase()
  if (/pre[- ]?(chorus|coro|hook)|build/.test(name)) return 'pre'
  if (/chorus|hook|coro|refrain/.test(name)) return 'chorus'
  if (/drop/.test(name)) return 'drop'
  if (/break ?down/.test(name)) return 'breakdown'
  if (/bridge|puente/.test(name)) return 'bridge'
  if (/intro/.test(name)) return 'intro'
  if (/outro/.test(name)) return 'outro'
  if (/verse|verso/.test(name)) return 'verse'
  if (map && seconds !== undefined) {
    const bar = Math.floor(seconds / ((60 / map.bpm) * map.beatsPerBar)) + 1
    const found = map.sections.find((section) => bar >= section.startBar && bar < section.startBar + section.bars)
    if (found) return found.role
  }
  return 'verse'
}

/** Melody shape per genre: steps through the scale (0 = root) for a syllable at position 0–1. */
function stepFor(genreId: string | undefined, role: SectionRole, position: number, stressed: boolean, last: boolean, lastInSection: boolean): number {
  const lift = role === 'chorus' || role === 'drop' ? 2 : role === 'pre' ? 1 : 0
  const g = genreId ?? ''
  if (last) return lastInSection ? 0 : lift + (g === 'post-punk' ? 0 : 1)
  if (g === 'post-punk') return (stressed ? 2 : 0) + (lift ? 2 : 0)
  if (g === 'punk') return 4 + (stressed ? 0 : -1) + (lift ? 1 : 0) - Math.round(position * 2)
  if (g === 'metal') return lift + 2 + Math.round(Math.sin(position * Math.PI) * 3) + (stressed ? 1 : 0)
  // Melodic genres: an arch that rises to the middle of the line and comes home.
  const arch = Math.round(Math.sin(position * Math.PI) * (role === 'chorus' ? 4 : 3))
  return lift + arch + (stressed ? 0 : arch > 1 ? -1 : 0)
}

/** Suggested notes, lengths, effects and delivery for one sung line. */
export function guideLine(line: LineReport, context: GuideOptions & { role: SectionRole; positionInSection: number; sectionLength: number }): LineGuide {
  const { genreId, root, scale, voice, beatsPerBar, dict, role } = context
  const words = line.text.split(/\s+/).filter((word) => cleanWord(word))
  const syllables = words.flatMap((word) => stresses(word, dict).map((stress, syllable) => ({ word: word.replace(/[^A-Za-z'’¡!?-]/g, '') || word, syllable, stressed: stress > 0 })))
  const lastInSection = context.positionInSection === context.sectionLength - 1
  const unpitched = genreId === 'metal' && (role === 'verse' || role === 'breakdown')
  const totalBeats = Math.max(1, Math.ceil(line.bars - 0.15)) * beatsPerBar
  const room = totalBeats > 3 ? totalBeats - 1 : totalBeats

  // Rhythm: every stressed syllable on a beat, weak ones between, a weak start as a pickup on the
  // "and" before the first stress (see prosody.ts). The last syllable is held.
  const placed = placeLine(line.text, dict).syllables
  const shift = placed.length ? Math.ceil(-Math.min(0, placed[0].beat)) : 0
  const starts = placed.map((syllable) => syllable.beat + shift)
  const onBeat = starts.length === syllables.length && starts.length > 0 && starts[starts.length - 1] + 0.5 <= room
  let lengths: number[]
  if (onBeat) {
    lengths = starts.map((start, index) => (index < starts.length - 1 ? starts[index + 1] - start : Math.max(0.5, Math.min(4, Math.floor((room - start) * 2) / 2))))
  } else {
    // Too many stresses for the room: stressed syllables a beat, the rest half a beat, squeezed to fit.
    lengths = syllables.map((syllable) => (syllable.stressed ? 1 : 0.5))
    const used = () => lengths.slice(0, -1).reduce((a, b) => a + b, 0)
    for (const smaller of [[1, 0.5], [0.5, 0.25], [1, 0.25]] as const) {
      if (used() + 0.5 <= room) break
      lengths = lengths.map((length, index) => (index < lengths.length - 1 && length === smaller[0] ? smaller[1] : length))
    }
    if (used() + 0.25 > room && lengths.length > 1) { const scale = (room - 0.5) / used(); lengths = lengths.map((length, index) => (index < lengths.length - 1 ? Math.max(0.25, Math.floor(length * scale * 4) / 4) : length)) }
    if (lengths.length) lengths[lengths.length - 1] = Math.max(lengths[lengths.length - 1], Math.min(4, Math.floor((room - used()) * 2) / 2))
  }

  const home = homeNote(root, voice)
  let beat = onBeat ? starts[0] : 0
  const notes: GuideNote[] = syllables.map((syllable, index) => {
    const position = syllables.length > 1 ? index / (syllables.length - 1) : 0
    const step = stepFor(genreId, role, position, syllable.stressed, index === syllables.length - 1, lastInSection)
    const midi = unpitched ? null : scaleStepToMidi(step, 0, scale, home)
    const note = { word: syllable.word, syllable: syllable.syllable, midi, beat, beats: lengths[index] }
    beat += lengths[index]
    return note
  })

  const pitched = notes.map((note) => note.midi).filter((midi): midi is number => midi !== null)
  const low = Math.min(...pitched)
  const high = Math.max(...pitched)
  const first = pitched[0] ?? 0
  const peak = pitched.indexOf(high)
  const end = pitched[pitched.length - 1] ?? 0
  const contour: LineGuide['contour'] = !pitched.length || high - low <= 2 ? '→' : peak > 0 && peak < pitched.length - 1 && high - Math.max(first, end) >= 2 ? '↗↘' : end > first ? '↗' : '↘'
  const lastNote = notes[notes.length - 1]
  const hold = lastNote && lastNote.beats >= 1.5 ? { word: lastNote.word, beats: lastNote.beats } : undefined

  const effects: string[] = []
  const chorusLike = role === 'chorus' || role === 'drop'
  if (chorusLike) effects.push(line.repeats > 1 ? 'Double + harmony a 3rd up' : 'Double it')
  if (lastInSection && line.endWord) effects.push(genreId === 'metal' && unpitched ? `Let “${line.endWord}” ring into the riff` : `Delay throw on “${line.endWord}”`)
  if (role === 'intro' || role === 'outro') effects.push('Whisper or dry')
  if (role === 'bridge') effects.push('Lo-fi filter')
  if (role === 'breakdown') effects.push('Octave-down layer')
  if (genreId === 'reggaeton' && !lastInSection && context.positionInSection % 2 === 1) effects.push('Ad-lib in the gap')
  if (genreId === 'drum-and-bass' && role === 'drop') effects.push(`Stutter “${line.endWord}”`)

  let delivery = deliveryText(role, genreId)
  if (unpitched) delivery = role === 'breakdown' ? 'Guttural, on the kick pattern' : 'Scream: rhythm, not pitch'
  if (line.notes.some((note) => note.startsWith('Crowded'))) delivery += ' Crowded line: rap it or cut a word.'
  const repeat = line.repeats > 1 ? `Hook (×${line.repeats}): same melody every time; change one word on the last.` : undefined

  return { notes, range: pitched.length ? (low === high ? noteName(low) : `${noteName(low)}–${noteName(high)}`) : 'no pitch', contour, hold, effects, delivery, repeat, unpitched }
}

/** Guides for every line of the song, timed with the karaoke times. */
export function guideSong(report: LyricsReport, times: number[], options: GuideOptions & { map?: Pick<BeatMap, 'bpm' | 'beatsPerBar' | 'sections'> }): LineGuide[] {
  return report.lines.map((line, index) => {
    const inSection = report.lines.filter((other) => other.section === line.section)
    return guideLine(line, { ...options, role: roleOf(line.section, times[index], options.map), positionInSection: inSection.indexOf(line), sectionLength: inSection.length })
  })
}

/** Note name plus length, for display: "E3 ·2". */
export const noteLabel = (note: GuideNote) => `${note.midi === null ? '✕' : noteName(note.midi)}${note.beats >= 1 ? ` ·${note.beats}` : ''}`
