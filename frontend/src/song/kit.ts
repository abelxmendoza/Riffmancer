import { DRUM_VOICES, getGenre, type DrumPatternText, type GenreDefinition } from '../beatmaker/genres'
import { STEPS } from '../beatmaker/pattern'
import { designPatch } from './sound'
import { pick, seededRandom, type Random } from './random'
import { progressionPool, thinDrums } from './generate'
import { DEFAULT_DIALS, KIT_DIALS, type KitDials, type KitPatternName, type LineNote, type PartLine, type Section, type SectionKind, type SongKit, type SongSpec } from './spec'

/**
 * The song kit: a catchy two-bar bass hook, four drum patterns that sound like one drummer
 * (A verse, B chorus, C breakdown, D fill), a sparse guitar answer that plays in the hook's
 * gaps, and a 32-bar form. Four dials say how loose it gets. Everything comes from a seed, so
 * the same seed and dials always give the same kit, and any one piece can be rewritten alone.
 */

export type KitPiece = 'hook' | 'answer' | 'drums' | 'all'

export const KIT_FORM: { kind: SectionKind; bars: number }[] = [
  { kind: 'intro', bars: 4 }, { kind: 'verse', bars: 8 }, { kind: 'chorus', bars: 8 }, { kind: 'breakdown', bars: 4 }, { kind: 'chorus', bars: 8 },
]

const HOOK_STEPS = 32
const chance = (random: Random, dial: number, scale = 1) => random() < (dial / 100) * scale

// ---------- the bass hook ----------

/** Plucked rhythms for one bar: where notes start (8ths and a few 16ths), leaving beat 4 open. */
const HOOK_RHYTHMS = [
  [0, 2, 4, 6, 8, 10],
  [0, 3, 6, 8, 10],
  [0, 2, 3, 6, 8, 11],
  [0, 4, 6, 8, 9, 10],
  [0, 2, 6, 7, 8, 10],
]

/** Notes a catchy bass leans on: lots of root, the fifth and octave, a third, a step below. */
const HOOK_DEGREES = [0, 0, 0, 4, 7, 2, 4, -1, 3, 7]

export function writeHook(random: Random, dials: KitDials): PartLine {
  const rhythm = pick(random, HOOK_RHYTHMS)
  // Bar 1 is the motif. It always starts on the root.
  const motif: LineNote[] = rhythm.map((step, index) => {
    const degree = index === 0 ? 0 : pick(random, HOOK_DEGREES)
    return { step, length: 2, degree, velocity: 0.8 }
  })
  // Bar 2 repeats its first half, then answers with a new ending.
  const half = motif.filter((note) => note.step < 8).map((note) => ({ ...note, step: note.step + 16 }))
  const ending = pick(random, [[24, 26, 28], [24, 27, 30], [24, 26, 29, 30], [26, 28, 30]])
  const turn = ending.map((step, index) => ({ step, length: 2, degree: index === ending.length - 1 ? pick(random, [-1, 4, 2, 6]) : pick(random, HOOK_DEGREES), velocity: 0.8 }))
  let notes = [...motif, ...half, ...turn]

  // One surprise per two bars: an octave jump or a passing note in bar 2, never the first note.
  const surprise = notes.findIndex((note, index) => index > 0 && note.step >= 16 && note.step < 24)
  if (surprise > 0) notes[surprise] = { ...notes[surprise], degree: notes[surprise].degree < 7 ? notes[surprise].degree + 7 : notes[surprise].degree + 1 }

  // The dials: octave jumps, rests, accents.
  notes = notes.map((note) => (note.step !== 0 && note.degree < 7 && chance(random, dials.octaves, 0.35) ? { ...note, degree: note.degree + 7 } : note))
  notes = notes.filter((note) => note.step === 0 || note.step === 16 || !chance(random, dials.rests, 0.4))
  notes = notes.map((note) => {
    const downbeat = note.step % 4 === 0
    let velocity = downbeat ? 0.92 : 0.72
    if (note.step === 0 || note.step === 16) velocity = 1
    else if (chance(random, dials.accents, 0.3)) velocity = 1
    else if (!downbeat && chance(random, dials.accents, 0.3)) velocity = 0.55
    return { ...note, velocity }
  })
  // A note rings until the next one (at most a beat), so plucks stay tight.
  notes.sort((a, b) => a.step - b.step)
  notes = notes.map((note, index) => {
    const next = notes[index + 1]?.step ?? HOOK_STEPS
    return { ...note, length: Math.max(1, Math.min(next - note.step, note.step % 4 === 0 ? 3 : 2)) }
  })
  return { steps: HOOK_STEPS, notes, name: 'Bass hook' }
}

// ---------- the guitar answer ----------

/** Steps where the bass is silent (no note sounding). */
export function silentSteps(line: PartLine): Set<number> {
  const busy = new Set<number>()
  for (const note of line.notes) for (let step = note.step; step < note.step + note.length; step++) busy.add(step % line.steps)
  const silent = new Set<number>()
  for (let step = 0; step < line.steps; step++) if (!busy.has(step)) silent.add(step)
  return silent
}

/** High chord tones and colour notes for the guitar, an octave above the melody's home. */
const ANSWER_DEGREES = [7, 9, 11, 14, 4, 6, 8]

export function writeAnswer(hook: PartLine, random: Random, dials: KitDials): PartLine {
  const silent = silentSteps(hook)
  // The hook's strong notes (on the beat): the guitar picks other notes so the two don't double.
  const strong = new Set(hook.notes.filter((note) => note.step % 4 === 0).map((note) => ((note.degree % 7) + 7) % 7))
  const choices = ANSWER_DEGREES.filter((degree) => !strong.has(degree % 7))
  const pool = choices.length >= 2 ? choices : ANSWER_DEGREES
  const notes: LineNote[] = []
  for (let bar = 0; bar < hook.steps / STEPS; bar++) {
    const open = [...silent].filter((step) => step >= bar * STEPS && step < (bar + 1) * STEPS)
    // Off-beats first: call and response sits between the bass's hits.
    const offbeats = open.filter((step) => step % 2 === 1 || step % 4 === 2)
    const spots = (offbeats.length >= 2 ? offbeats : open).sort(() => random() - 0.5)
    const count = Math.min(spots.length, 2 + Math.floor(random() * 3) - (chance(random, dials.rests, 0.5) ? 1 : 0))
    const chosen = spots.slice(0, Math.max(count, Math.min(2, spots.length))).sort((a, b) => a - b)
    for (const step of chosen) {
      // Ring until the bass comes back in.
      let length = 1
      while (length < 4 && silent.has(step + length) && step + length < hook.steps) length++
      let degree = pick(random, pool)
      if (chance(random, dials.octaves, 0.25)) degree = degree >= 7 ? degree - 7 : degree + 7
      notes.push({ step, length, degree, velocity: chance(random, dials.accents, 0.4) ? 0.95 : 0.7 })
    }
  }
  return { steps: hook.steps, notes, name: 'Guitar answer' }
}

// ---------- the drums ----------

const blank = '................'
const set = (value: string, step: number, char: string) => value.slice(0, step) + char + value.slice(step + 1)

function tidy(text: DrumPatternText): DrumPatternText {
  const result: DrumPatternText = {}
  for (const voice of DRUM_VOICES) if (text[voice] && /[Xxo]/.test(text[voice]!)) result[voice] = text[voice]
  return result
}

/**
 * Four patterns on one kick skeleton: A verse, B chorus (same kick, open hats or ride, a heavier
 * snare), C breakdown (half time), D a fill bar whose busyness follows the fills dial.
 */
export function writeDrums(genre: GenreDefinition, random: Random, dials: KitDials): Record<KitPatternName, DrumPatternText> {
  const main = genre.drums.main
  let kick = main.kick ?? 'X.......X.......'
  // A little variation on the skeleton so each kit has its own drummer.
  if (random() < 0.5) kick = set(kick, 10, kick[10] === '.' ? 'x' : '.')
  if (random() < 0.3) kick = set(kick, 14, 'x')
  const snare = main.snare ?? '....X.......X...'
  const hats = main.closedHat ?? 'x.x.x.x.x.x.x.x.'
  const A: DrumPatternText = tidy({ kick, snare, closedHat: hats, rim: main.rim, clap: main.clap })

  const B: DrumPatternText = tidy({
    kick,
    snare: snare.replace(/x/g, 'X'),
    clap: main.clap,
    crash: 'X...............',
    ...(random() < 0.5
      ? { ride: 'X.x.X.x.X.x.X.x.' }
      : { closedHat: hats.split('').map((char, step) => (step % 4 === 2 ? '.' : char)).join(''), openHat: blank.split('').map((_, step) => (step % 4 === 2 ? 'x' : '.')).join('') }),
  })

  const C: DrumPatternText = random() < 0.5
    ? tidy({ kick: 'X.........x.....', snare: '........X.......', closedHat: 'x...x...x...x...' })
    : tidy({ kick: 'X.....x.X.......', tomLow: '....x.......x.x.', tomHigh: '..........x.....', ride: 'x...x...x...x...' })

  // D: groove for the first half, then a fill that gets busier with the dial.
  const busy = dials.fills / 100
  let fillSnare = snare.slice(0, 8) + '........'
  let toms = blank
  let tomsHigh = blank
  for (let step = 8; step < 16; step++) {
    const every = busy > 0.66 ? 1 : busy > 0.33 ? 2 : 4
    if ((step - 8) % every !== 0) continue
    const roll = random()
    if (step >= 14 || roll < 0.4) fillSnare = set(fillSnare, step, step >= 12 ? 'X' : 'x')
    else if (roll < 0.7) tomsHigh = set(tomsHigh, step, 'x')
    else toms = set(toms, step, 'x')
  }
  const D: DrumPatternText = tidy({ kick: kick.slice(0, 8) + '........', snare: fillSnare, tomHigh: tomsHigh, tomLow: toms, closedHat: hats.slice(0, 8) + '........' })
  return { A, B, C, D }
}

// ---------- the form ----------

const sectionId = (random: Random) => Math.floor(random() * 0xffffffff).toString(36)

function kitSection(kind: SectionKind, bars: number, drums: DrumPatternText, progression: number[], random: Random): Section {
  return {
    id: sectionId(random),
    kind,
    bars,
    energy: 2,
    progression: [...progression],
    drums,
    bass: 'R-------R-------',
    chords: 'X---------------',
    lead: '0-------........',
    parts: { drums: true, bass: true, chords: false, lead: true },
    fill: false,
  }
}

/** The 32-bar arrangement: which pattern drives each section, where fills land, the final lift. */
export function kitSections(kit: SongKit, progressions: { verse: number[]; chorus: number[] }, random: Random): Section[] {
  const { A, B, C, D } = kit.patterns
  const finalLayer = tidy({ ...B, openHat: undefined, closedHat: 'x.x.x.x.x.x.x.x.', ride: B.ride ?? 'X.x.X.x.X.x.X.x.' })
  const fillsEverywhere = kit.dials.fills >= 30
  return KIT_FORM.map(({ kind, bars }, index) => {
    const last = index === KIT_FORM.length - 1
    const chorus = kind === 'chorus'
    const section = kitSection(kind, bars, A, chorus ? progressions.chorus : progressions.verse, random)
    switch (kind) {
      case 'intro':
        return { ...section, drums: thinDrums(A), energy: 1, parts: { drums: true, bass: true, chords: false, lead: false } }
      case 'verse':
        return { ...section, fill: fillsEverywhere, fillDrums: D }
      case 'chorus':
        return last
          ? { ...section, drums: finalLayer, energy: 3, lift: true, parts: { drums: true, bass: true, chords: true, lead: true }, fill: false }
          : { ...section, drums: B, energy: 3, parts: { drums: true, bass: true, chords: true, lead: true }, fill: fillsEverywhere, fillDrums: D }
      case 'breakdown':
        // The breakdown always hands over to the final chorus with a fill.
        return { ...section, drums: C, energy: 1, parts: { drums: true, bass: true, chords: true, lead: false }, fill: true, fillDrums: D }
      default:
        return section
    }
  })
}

export function clampDials(dials: Partial<KitDials> = {}, base: KitDials = DEFAULT_DIALS): KitDials {
  const next = { ...base }
  for (const key of KIT_DIALS) {
    const value = dials[key]
    if (typeof value === 'number' && Number.isFinite(value)) next[key] = Math.round(Math.max(0, Math.min(100, value)))
  }
  return next
}

/**
 * Writes (or rewrites) the song kit into a song. `piece` keeps the rest: rewriting only the
 * drums leaves the hook and the answer as they were.
 */
export function applySongKit(song: SongSpec, options: { seed: number; dials?: Partial<KitDials>; piece?: KitPiece; fresh?: boolean }): SongSpec {
  const genre = getGenre(song.genreId)
  const piece = options.piece ?? 'all'
  const dials = clampDials(options.dials, song.songKit?.dials)
  const previous = song.songKit
  // Each piece has its own random stream, so rewriting one never moves the others.
  const stream = (salt: number) => seededRandom((options.seed ^ salt) >>> 0)
  const keep = (wanted: KitPiece) => previous && piece !== 'all' && piece !== wanted
  const hook = keep('hook') && song.lines?.bass ? song.lines.bass : writeHook(stream(0x1f2e), dials)
  const answer = keep('answer') && song.lines?.lead && piece !== 'hook' ? song.lines.lead : writeAnswer(hook, stream(0x3c4d), dials)
  const patterns = keep('drums') ? previous!.patterns : writeDrums(genre, stream(0x5a6b), dials)
  const kit: SongKit = { seed: options.seed, dials, patterns }

  const formRandom = stream(0x7d8e)
  const pool = progressionPool(genre)
  const verse = previous && !options.fresh ? song.sections.find((section) => section.kind === 'verse')?.progression ?? pool[0] : pool[0]
  const chorus = previous && !options.fresh ? song.sections.find((section) => section.kind === 'chorus')?.progression ?? pick(formRandom, pool) : pick(formRandom, pool.slice(1))
  const sections = kitSections(kit, { verse, chorus }, formRandom)

  let sounds = song.sounds
  if (!previous || options.fresh) {
    const bass = designPatch('plucked vaporbass', song.sounds.bass, 'bass')?.patch
    const lead = designPatch('clean guitar', song.sounds.lead, 'lead')?.patch
    const chords = designPatch('dark pad', song.sounds.chords, 'chords')?.patch
    // A compressed bass that sits forward, and a guitar answer through a filtered (dub) delay.
    sounds = {
      bass: bass ? { ...bass, compress: 0.45 } : song.sounds.bass,
      lead: lead ? { ...lead, name: 'Clean guitar answer', compress: 0.3, delay: Math.max(lead.delay, 0.3), delayTone: 0.3 } : song.sounds.lead,
      chords: chords ?? song.sounds.chords,
    }
  }
  const { riff: _riff, ...rest } = song
  return { ...rest, sections, sounds, lines: { bass: hook, lead: answer }, songKit: kit }
}

/** "Bass hook: 9 notes · Guitar answer: 5 notes · Drums A–D · fills 40, octaves 30…" */
export function describeKit(song: SongSpec): string {
  const kit = song.songKit
  if (!kit) return ''
  const dials = KIT_DIALS.map((key) => `${key} ${kit.dials[key]}`).join(', ')
  return `a ${song.lines?.bass?.notes.length ?? 0}-note two-bar bass hook, a guitar answer in its gaps, drum patterns A to D, and the 32-bar form (intro, verse, chorus, breakdown, final chorus). Dials: ${dials}`
}
