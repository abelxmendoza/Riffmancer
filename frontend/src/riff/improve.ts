import { inScale, SCALES, snapToScale, type ScaleName } from '../beatmaker/theory'
import type { SectionKind } from '../song/spec'
import { pick, type Random } from '../song/random'
import { sortNotes, STEPS_PER_BAR, MAX_BARS, riffSteps, type Riff, type RiffNote } from './notes'

/**
 * "Make it better", variations, and ideas for the next part of the song. Everything is built
 * from the player's own riff (its rhythm, its notes, its key), so the ideas sound like theirs.
 * Pure and seeded, so tests can check every idea is in key and on the grid.
 */

const mod = (value: number, size: number) => ((value % size) + size) % size
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

const scaleOf = (scale: ScaleName) => SCALES[scale] as readonly number[]

/** Which scale step a note is (0–6) and how many octaves of the scale up, from the riff's key. */
export function degreeOf(midi: number, root: number, scale: ScaleName): { degree: number; octave: number } {
  const steps = scaleOf(scale)
  const snapped = snapToScale(midi, root, scale)
  const relative = snapped - root
  const octave = Math.floor(relative / 12)
  return { degree: Math.max(0, steps.indexOf(mod(relative, 12))), octave }
}

/** Moves a note up or down the key by scale steps ("up a third" is +2). */
export function shiftInKey(midi: number, steps: number, root: number, scale: ScaleName): number {
  const notes = scaleOf(scale)
  const { degree, octave } = degreeOf(midi, root, scale)
  const total = degree + steps
  const chromatic = midi - snapToScale(midi, root, scale)
  return root + (octave + Math.floor(total / 7)) * 12 + notes[mod(total, 7)] + chromatic
}

/** The riff's root note in its own register (the lowest root it plays, or one near its lowest note). */
export function homeNote(riff: Riff): number {
  const roots = riff.notes.filter((note) => mod(note.midi - riff.root, 12) === 0)
  if (roots.length) return Math.min(...roots.map((note) => note.midi))
  const lowest = Math.min(...riff.notes.map((note) => note.midi))
  return lowest - mod(lowest - riff.root, 12)
}

/** One chord per bar, as scale degrees 1–7, read from the lowest note at the start of each bar. */
export function riffProgression(riff: Riff): number[] {
  const degrees: number[] = []
  for (let bar = 0; bar < riff.bars; bar += 1) {
    const inBar = riff.notes.filter((note) => note.step >= bar * STEPS_PER_BAR && note.step < (bar + 1) * STEPS_PER_BAR)
    if (!inBar.length) { degrees.push(degrees[degrees.length - 1] ?? 1); continue }
    // Weight low, long, early notes: that's what the ear hears as the chord.
    const scores = new Map<number, number>()
    for (const note of inBar) {
      const { degree } = degreeOf(note.midi, riff.root, riff.scale)
      const lowness = 1 + Math.max(0, 60 - note.midi) / 12
      const early = note.step % STEPS_PER_BAR < 4 ? 1.5 : 1
      scores.set(degree, (scores.get(degree) ?? 0) + note.length * lowness * early)
    }
    const best = [...scores.entries()].sort((a, b) => b[1] - a[1])[0][0]
    degrees.push(best + 1)
  }
  return degrees
}

const HEAVY = new Set(['metal', 'punk', 'post-punk', 'hardcore', 'grunge', 'rock'])

function genreFamily(genreId?: string): 'heavy' | 'punk' | 'post-punk' | 'groove' | 'other' {
  if (!genreId) return 'other'
  if (genreId === 'punk') return 'punk'
  if (genreId === 'post-punk') return 'post-punk'
  if (HEAVY.has(genreId)) return 'heavy'
  if (['drum-and-bass', 'reggaeton', 'boom-bap', 'house'].includes(genreId)) return 'groove'
  return 'other'
}

/** Groove accents: downbeats strongest, offbeat 8ths next, the 16ths in between lighter. */
function accent(step: number, velocity: number): number {
  const position = step % 4
  const shape = position === 0 ? 1 : position === 2 ? 0.82 : 0.66
  return clamp(0.25 + velocity * 0.35 + shape * 0.45, 0.2, 1)
}

const same = (a: RiffNote[], b: RiffNote[]) => {
  if (!a.length && !b.length) return 1
  const key = (note: RiffNote) => `${note.step % STEPS_PER_BAR}:${note.midi}`
  const left = new Set(a.map(key))
  const right = new Set(b.map(key))
  let shared = 0
  for (const item of left) if (right.has(item)) shared += 1
  return shared / Math.max(left.size, right.size)
}

const barNotes = (riff: Riff, bar: number) => riff.notes.filter((note) => note.step >= bar * STEPS_PER_BAR && note.step < (bar + 1) * STEPS_PER_BAR)

export interface Improved {
  riff: Riff
  changes: string[]
}

/**
 * "Make it better": keeps the riff and fixes what a producer would fix. Repeats that drifted are
 * made the same, accents give it a groove, the ending lands on the root, and the genre gets its
 * touch (power chords and palm-muted chugs for heavy music, driving 8ths for punk, octaves for
 * post-punk, tight short notes for groove music).
 */
export function makeBetter(riff: Riff, genreId?: string): Improved {
  const changes: string[] = []
  let notes = riff.notes.map((note) => ({ ...note }))

  // 1. Bars that were meant to repeat but drifted: copy the first take.
  for (let bar = 2; bar < riff.bars; bar += 1) {
    const model = barNotes({ ...riff, notes }, bar - 2)
    const current = barNotes({ ...riff, notes }, bar)
    const likeness = same(model, current)
    if (likeness >= 0.6 && likeness < 1) {
      notes = notes.filter((note) => note.step < bar * STEPS_PER_BAR || note.step >= (bar + 1) * STEPS_PER_BAR)
      notes.push(...model.map((note) => ({ ...note, step: note.step + 2 * STEPS_PER_BAR })))
      changes.push(`Made bar ${bar + 1} match bar ${bar - 1} (it was nearly the same)`)
    }
  }

  // 2. Everything in key.
  let fixed = 0
  notes = notes.map((note) => {
    if (inScale(note.midi, riff.root, riff.scale)) return note
    fixed += 1
    return { ...note, midi: snapToScale(note.midi, riff.root, riff.scale) }
  })
  if (fixed) changes.push(`Put ${fixed} off-key ${fixed === 1 ? 'note' : 'notes'} in key`)

  // 3. Groove accents.
  notes = notes.map((note) => ({ ...note, velocity: accent(note.step, note.velocity) }))
  changes.push('Added accents so the downbeats hit harder')

  const family = genreFamily(genreId)
  const home = homeNote(riff)
  const total = riffSteps(riff)
  const starts = () => new Set(notes.map((note) => note.step))

  if (family === 'heavy' || family === 'punk') {
    // Power chords: add the fifth over low notes that ring.
    let powered = 0
    const added: RiffNote[] = []
    for (const note of notes) {
      const alone = notes.filter((other) => other.step === note.step).length === 1
      if (alone && note.midi < 57 && (note.length >= 2 || family === 'punk')) {
        added.push({ ...note, midi: note.midi + 7 })
        powered += 1
      }
    }
    notes.push(...added)
    if (powered) changes.push(`Turned ${powered} low ${powered === 1 ? 'note' : 'notes'} into power chords`)
    // Fill the holes with chugs on the root (palm-muted 8ths for metal, straight 8ths for punk).
    let chugs = 0
    const taken = starts()
    for (let step = 0; step < total; step += 2) {
      const ringing = notes.some((note) => note.step < step && note.step + note.length > step)
      if (taken.has(step) || ringing) continue
      notes.push({ midi: home, step, length: family === 'punk' ? 2 : 1, velocity: family === 'punk' ? 0.8 : 0.62 })
      chugs += 1
    }
    if (chugs) changes.push(family === 'punk' ? `Filled ${chugs} gaps with driving 8th notes` : `Filled ${chugs} gaps with palm-muted chugs on the root`)
    notes = notes.map((note) => ({ ...note, length: family === 'heavy' ? Math.min(note.length, 4) : note.length }))
  } else if (family === 'post-punk') {
    const added = notes.filter((note) => note.length >= 2 && note.midi < 72).map((note) => ({ ...note, midi: note.midi + 12, velocity: note.velocity * 0.7 }))
    notes.push(...added)
    if (added.length) changes.push('Doubled the main notes an octave up for that ringing post-punk sound')
  } else if (family === 'groove') {
    notes = notes.map((note) => ({ ...note, length: Math.min(note.length, 2) }))
    changes.push('Tightened the note lengths so it bounces')
  } else {
    // Legato: let notes ring into the next one when there's a small gap.
    let joined = 0
    const byStep = sortNotes(notes)
    for (const note of byStep) {
      const next = byStep.find((other) => other.step > note.step)
      if (next && next.step - (note.step + note.length) === 1) { note.length += 1; joined += 1 }
    }
    notes = byStep
    if (joined) changes.push(`Let ${joined} ${joined === 1 ? 'note' : 'notes'} ring into the next`)
  }

  // 4. Land the ending on the root.
  const sorted = sortNotes(notes)
  const lastStep = sorted[sorted.length - 1]?.step
  const finals = sorted.filter((note) => note.step === lastStep)
  const lowestFinal = finals.reduce((low, note) => (note.midi < low.midi ? note : low), finals[0])
  if (lowestFinal && mod(lowestFinal.midi - riff.root, 12) !== 0 && riff.bars >= 2) {
    const target = lowestFinal.midi - mod(lowestFinal.midi - riff.root, 12)
    const up = target + 12
    const next = Math.abs(up - lowestFinal.midi) < Math.abs(target - lowestFinal.midi) ? up : target
    const shift = next - lowestFinal.midi
    for (const note of finals) note.midi += shift
    changes.push('Ended the riff on the root so it resolves')
  }

  return { riff: { ...riff, notes: dedupe(sortNotes(notes)) }, changes }
}

function dedupe(notes: RiffNote[]): RiffNote[] {
  const seen = new Set<string>()
  return notes.filter((note) => {
    const key = `${note.step}:${note.midi}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export interface Variation {
  id: string
  name: string
  description: string
  riff: Riff
}

const within = (riff: Riff, notes: RiffNote[]): Riff => {
  const total = riffSteps(riff)
  return { ...riff, notes: dedupe(sortNotes(notes.filter((note) => note.step >= 0 && note.step < total).map((note) => ({ ...note, length: Math.max(1, Math.min(note.length, total - note.step)) })))) }
}

type Maker = (riff: Riff, random: Random) => Variation | undefined

const MAKERS: Maker[] = [
  (riff) => {
    // Passing notes: walk by step between notes that leap.
    const sorted = sortNotes(riff.notes)
    const added: RiffNote[] = []
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const a = sorted[i]
      const b = sorted.find((note) => note.step > a.step)
      if (!b || b.step - a.step < 2) continue
      const middle = a.step + Math.floor((b.step - a.step) / 2)
      if (sorted.some((note) => note.step === middle)) continue
      const direction = b.midi > a.midi ? 1 : b.midi < a.midi ? -1 : 1
      added.push({ midi: shiftInKey(a.midi, direction, riff.root, riff.scale), step: middle, length: 1, velocity: a.velocity * 0.75 })
      if (a.length > middle - a.step) a.length = middle - a.step
    }
    if (!added.length) return undefined
    return { id: 'busier', name: 'Busier', description: 'Passing notes between the big jumps.', riff: within(riff, [...riff.notes.map((note) => ({ ...note })), ...added]) }
  },
  (riff) => {
    const kept = riff.notes.filter((note) => note.step % 4 === 0 || (note.step % 2 === 0 && note.velocity > 0.6))
    if (kept.length === riff.notes.length || kept.length < 2) return undefined
    const sorted = sortNotes(kept).map((note) => ({ ...note }))
    sorted.forEach((note) => {
      const next = sorted.find((other) => other.step > note.step)
      note.length = Math.max(note.length, Math.min(4, (next?.step ?? riffSteps(riff)) - note.step))
    })
    return { id: 'simpler', name: 'Simpler', description: 'Only the strong notes, held longer. Great for a verse.', riff: within(riff, sorted) }
  },
  (riff) => {
    const total = riffSteps(riff)
    return { id: 'shifted', name: 'Pushed', description: 'Same notes, an 8th later, so it pushes against the beat.', riff: within(riff, riff.notes.map((note) => ({ ...note, step: (note.step + 2) % total }))) }
  },
  (riff) => ({ id: 'higher', name: 'Up a third', description: 'The same shape, moved up the key.', riff: within(riff, riff.notes.map((note) => ({ ...note, midi: shiftInKey(note.midi, 2, riff.root, riff.scale) }))) }),
  (riff) => {
    if (riff.scale === 'phrygian') return undefined
    const darker: ScaleName = riff.scale === 'major' || riff.scale === 'mixolydian' ? 'minor' : 'phrygian'
    const steps = scaleOf(darker)
    const notes = riff.notes.map((note) => {
      const { degree, octave } = degreeOf(note.midi, riff.root, riff.scale)
      return { ...note, midi: riff.root + octave * 12 + steps[degree] }
    })
    return { id: 'darker', name: 'Darker', description: darker === 'phrygian' ? 'Moved to phrygian: the flat second that heavy riffs love.' : 'Moved to the minor key.', riff: { ...within(riff, notes), scale: darker } }
  },
  (riff) => {
    // Call and answer: play it, then answer with a changed ending that lands on the fifth.
    const bars = Math.min(MAX_BARS, Math.max(2, riff.bars * 2))
    const half = (bars / 2) * STEPS_PER_BAR
    const source = riff.bars * 2 > MAX_BARS ? riff.notes.filter((note) => note.step < half) : riff.notes
    const copy = source.map((note) => ({ ...note, step: note.step + half }))
    const endStart = bars * STEPS_PER_BAR - 4
    const tail = copy.filter((note) => note.step >= endStart)
    for (const note of tail) note.midi = shiftInKey(note.midi, 1, riff.root, riff.scale)
    const last = sortNotes(copy).pop()
    if (last) {
      const fifth = riff.root + 7
      last.midi = fifth + 12 * Math.round((last.midi - fifth) / 12)
    }
    return { id: 'answer', name: 'Question and answer', description: 'Plays your riff, then answers it with a new ending.', riff: within({ ...riff, bars }, [...source.map((note) => ({ ...note })), ...copy]) }
  },
  (riff) => {
    if (riff.bars * 2 > MAX_BARS) return undefined
    const bars = riff.bars * 2
    return { id: 'half-time', name: 'Half-time', description: 'Twice as slow and heavy, same tempo.', riff: within({ ...riff, bars }, riff.notes.map((note) => ({ ...note, step: note.step * 2, length: note.length * 2 }))) }
  },
  (riff) => {
    // Gallop: 8th then two 16ths on each 8th-note hit.
    const added: RiffNote[] = []
    const notes = riff.notes.map((note) => ({ ...note }))
    for (const note of notes) {
      if (note.step % 4 !== 0 || note.length < 4) continue
      if (notes.some((other) => other.step > note.step && other.step < note.step + 4)) continue
      note.length = 2
      added.push({ ...note, step: note.step + 2, length: 1, velocity: note.velocity * 0.8 }, { ...note, step: note.step + 3, length: 1, velocity: note.velocity * 0.8 })
    }
    if (!added.length) return undefined
    return { id: 'gallop', name: 'Gallop', description: 'The classic metal gallop rhythm on the long notes.', riff: within(riff, [...notes, ...added]) }
  },
  (riff) => {
    const notes = riff.notes.map((note) => ({ ...note, midi: note.midi - 12 }))
    if (Math.min(...notes.map((note) => note.midi)) < 28) return undefined
    return { id: 'lower', name: 'Octave down', description: 'Same riff an octave lower: heavier, or a bass line.', riff: within(riff, notes) }
  },
  (riff, random) => {
    // Swap the order of the bar's beats: same notes, new phrase.
    const beats = Array.from({ length: riff.bars * 4 }, (_, beat) => beat)
    const order = [...beats]
    for (let i = order.length - 1; i > 0; i -= 1) {
      if (i % 4 === 0) continue
      const j = i - (i % 4) + Math.floor(random() * ((i % 4) + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    const notes = riff.notes.map((note) => {
      const beat = Math.floor(note.step / 4)
      return { ...note, step: order.indexOf(beat) * 4 + (note.step % 4), length: Math.min(note.length, 4) }
    })
    return { id: 'reshuffle', name: 'Reshuffled', description: 'The same notes in a new order, beat by beat.', riff: within(riff, notes) }
  },
]

/** A handful of variations, picked at random from the ones that make sense for this riff. */
export function variations(riff: Riff, random: Random, count = 4): Variation[] {
  const all = MAKERS.map((make) => make(riff, random)).filter((item): item is Variation => Boolean(item && item.riff.notes.length))
  const chosen: Variation[] = []
  const pool = [...all]
  while (chosen.length < count && pool.length) {
    const index = Math.floor(random() * pool.length)
    chosen.push(pool.splice(index, 1)[0])
  }
  return chosen
}

export interface NextPart {
  kind: SectionKind | 'solo'
  name: string
  why: string
  riff: Riff
  /** Chords as scale degrees, one per bar. */
  progression: number[]
}

/** The riff's rhythm in its first bar: which steps it hits, and how long. */
function rhythmOf(riff: Riff): { step: number; length: number; velocity: number }[] {
  const firstBar = barNotes(riff, 0)
  const seen = new Map<number, { step: number; length: number; velocity: number }>()
  for (const note of firstBar) {
    const old = seen.get(note.step)
    if (!old || note.length > old.length) seen.set(note.step, { step: note.step, length: note.length, velocity: note.velocity })
  }
  const rhythm = [...seen.values()].sort((a, b) => a.step - b.step)
  return rhythm.length ? rhythm : [{ step: 0, length: 4, velocity: 0.9 }]
}

const degreeNote = (degree: number, riff: Riff, near: number) => {
  const steps = scaleOf(riff.scale)
  const pc = riff.root + steps[mod(degree - 1, 7)]
  return pc + 12 * Math.round((near - pc) / 12)
}

function powerChord(midi: number, heavy: boolean): number[] {
  return heavy ? [midi, midi + 7] : [midi]
}

/**
 * Ideas for what comes next, built from the riff: a chorus that opens up, a build that climbs,
 * a bridge that goes somewhere new, a breakdown, and a lead line to play over the riff.
 */
export function nextParts(riff: Riff, random: Random, genreId?: string): NextPart[] {
  const family = genreFamily(genreId)
  const heavy = family === 'heavy' || family === 'punk'
  const home = homeNote(riff)
  const rhythm = rhythmOf(riff)
  const minorish = riff.scale !== 'major' && riff.scale !== 'mixolydian'
  const parts: NextPart[] = []

  // Chorus: bigger chords, longer notes, a lift in the harmony.
  {
    const progression = minorish ? pick(random, [[6, 7, 1, 1], [6, 3, 7, 1], [1, 6, 3, 7]]) : pick(random, [[4, 1, 5, 6], [1, 5, 6, 4], [6, 4, 1, 5]])
    const notes: RiffNote[] = []
    const simple = rhythm.filter((hit) => hit.step % 4 === 0 || hit.length >= 3)
    const hits = simple.length >= 2 ? simple : [{ step: 0, length: 6, velocity: 1 }, { step: 6, length: 4, velocity: 0.9 }, { step: 10, length: 6, velocity: 0.9 }]
    progression.forEach((degree, bar) => {
      const root = degreeNote(degree, riff, home + 5)
      hits.forEach((hit, index) => {
        const next = hits[index + 1]?.step ?? STEPS_PER_BAR
        for (const midi of powerChord(root, heavy)) notes.push({ midi, step: bar * STEPS_PER_BAR + hit.step, length: Math.max(hit.length, next - hit.step), velocity: 0.95 })
      })
      if (!heavy) {
        for (const up of [2, 4]) notes.push({ midi: shiftInKey(root, up, riff.root, riff.scale), step: bar * STEPS_PER_BAR, length: STEPS_PER_BAR, velocity: 0.6 })
      }
    })
    parts.push({ kind: 'chorus', name: 'Chorus', why: 'Your riff\'s rhythm, simplified and held longer, on chords that lift. Leaves room for a big vocal.', riff: within({ ...riff, bars: 4 }, notes), progression })
  }

  // Build / pre-chorus: the first beat of the riff, climbing the key, getting louder.
  {
    const motif = barNotes(riff, 0).filter((note) => note.step < 8)
    const cell = motif.length ? motif : [{ midi: home, step: 0, length: 2, velocity: 0.8 }]
    const notes: RiffNote[] = []
    const climb = [0, 1, 2, 3]
    climb.forEach((up, bar) => {
      for (const half of [0, 8]) {
        for (const note of cell) notes.push({ ...note, midi: shiftInKey(note.midi, up, riff.root, riff.scale), step: bar * STEPS_PER_BAR + half + note.step, length: Math.min(note.length, 8), velocity: clamp(0.55 + bar * 0.13, 0, 1) })
      }
    })
    // Last bar: straight 8ths on the fifth into the chorus.
    const fifth = degreeNote(5, riff, home + 7)
    for (let step = 3 * STEPS_PER_BAR + 8; step < 4 * STEPS_PER_BAR; step += 2) notes.push({ midi: fifth, step, length: 2, velocity: 1 })
    parts.push({ kind: 'build', name: 'Build-up', why: 'The start of your riff, moved one step up the key each bar, getting louder and ending on the fifth so the chorus hits.', riff: within({ ...riff, bars: 4 }, notes), progression: [1, 2, 3, 5] })
  }

  // Bridge: somewhere new. Half-time feel on the fourth or sixth.
  {
    const progression = minorish ? pick(random, [[4, 4, 6, 5], [6, 6, 4, 5], [4, 6, 7, 5]]) : pick(random, [[6, 4, 2, 5], [4, 4, 6, 5], [2, 4, 6, 5]])
    const notes: RiffNote[] = []
    progression.forEach((degree, bar) => {
      const root = degreeNote(degree, riff, home + 3)
      const third = shiftInKey(root, 2, riff.root, riff.scale)
      const fifth = shiftInKey(root, 4, riff.root, riff.scale)
      // Arpeggio in 8ths: a calmer, contrasting texture.
      ;[root, fifth, root + 12, third + 12, fifth, root + 12, third + 12, fifth + 12].forEach((midi, index) => notes.push({ midi, step: bar * STEPS_PER_BAR + index * 2, length: 2, velocity: index % 2 ? 0.6 : 0.78 }))
    })
    parts.push({ kind: 'bridge', name: 'Bridge', why: 'New chords and a picked arpeggio instead of the riff, so it feels like a different place before the last chorus.', riff: within({ ...riff, bars: 4 }, notes), progression })
  }

  // Breakdown: low and syncopated on the root.
  {
    const pattern = pick(random, ['x..x..x.x..x.x..', 'x..x..x...x..x..', 'x.x..x..x.x..x..'])
    const low = home - (home > 50 ? 12 : 0)
    const notes: RiffNote[] = []
    for (let bar = 0; bar < 4; bar += 1) {
      for (let step = 0; step < STEPS_PER_BAR; step += 1) {
        if (pattern[step] !== 'x') continue
        for (const midi of powerChord(low, true)) notes.push({ midi, step: bar * STEPS_PER_BAR + step, length: 2, velocity: step === 0 ? 1 : 0.85 })
      }
      // A dissonant hit at the end of every other bar.
      if (bar % 2 === 1) notes.push({ midi: low + 1, step: bar * STEPS_PER_BAR + 14, length: 2, velocity: 0.9 })
    }
    parts.push({ kind: 'breakdown', name: 'Breakdown', why: 'Your lowest note, chugged in a stop-start rhythm, with a sour half-step hit to end every other bar.', riff: within({ ...riff, bars: 4 }, notes), progression: [1, 1, 1, 1] })
  }

  // Lead line: a pentatonic melody over the riff's own chords.
  {
    const progression = riffProgression(riff)
    const penta = minorish ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9]
    const top = home + 24
    const notes: RiffNote[] = []
    let current = top
    const bars = Math.max(2, Math.min(4, riff.bars))
    for (let bar = 0; bar < bars; bar += 1) {
      let step = 0
      while (step < STEPS_PER_BAR) {
        const length = pick(random, [2, 2, 2, 4, 1, 1, 3])
        if (random() < 0.15 && step > 0) { step += 2; continue }
        const options = penta.map((pc) => riff.root + pc).flatMap((pc) => [pc + 12 * Math.floor((current - pc) / 12), pc + 12 * Math.ceil((current - pc) / 12)])
        const near = options.filter((midi) => Math.abs(midi - current) <= 5 && midi >= top - 7 && midi <= top + 12)
        current = near.length ? pick(random, near) : top
        notes.push({ midi: current, step: bar * STEPS_PER_BAR + step, length: Math.min(length, STEPS_PER_BAR - step), velocity: step % 4 === 0 ? 0.9 : 0.72 })
        step += length
      }
    }
    // End each phrase on the root.
    const last = sortNotes(notes).pop()
    if (last) last.midi = riff.root + 12 * Math.round((last.midi - riff.root) / 12)
    parts.push({ kind: 'solo', name: 'Lead line', why: 'A melody to play over your riff, using the pentatonic scale of its key and ending on the root.', riff: within({ ...riff, bars }, notes), progression: progression.slice(0, bars) })
  }

  return parts
}
