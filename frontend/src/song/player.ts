import type { Tick } from '../beatmaker/conductor'
import { getGenre } from '../beatmaker/genres'
import { bassNoteFor, eventsForStep, holdLength, parseDrumPattern, STEPS, type BandEvent, type DrumGrid } from '../beatmaker/pattern'
import { scaleStepToMidi } from '../beatmaker/theory'
import { getAmp, getGuitarTuning, onTheNeck, voiceGuitarChord } from './guitar'
import { riffHit, riffNotes, riffRoot } from './metalRiffs'
import { sectionAtBar, sectionStarts, totalBars, type LinePart, type PartLine, type Section, type SongSpec } from './spec'

export interface SongTick extends Tick {
  sectionIndex: number
  barInSection: number
  /** True on the step where the song wrapped back to the start (or the looped section restarted). */
  wrapped: boolean
  /** The section is a lifted chorus: the instruments open up (see SynthChannel.setLift). */
  lift: boolean
}

const ENERGY_VELOCITY = { 1: 0.72, 2: 0.88, 3: 1 } as const

/** Melody note for one step, or undefined for a rest or hold. */
export function leadEvent(section: Section, stepInSection: number, degree: number, root: number, scale: SongSpec['scale']): BandEvent | undefined {
  const pattern = section.lead
  const index = stepInSection % pattern.length
  const symbol = pattern[index]
  if (!/[0-9]/.test(symbol)) return undefined
  const note = scaleStepToMidi(degree - 1 + Number(symbol), root, scale, 60)
  return { part: 'lead', notes: [note], steps: holdLength(pattern, index), velocity: 0.85 }
}

/** The riff's notes that start on this step of a section (it loops every riff.steps). */
export function riffEvents(riff: NonNullable<SongSpec['riff']>, stepInSection: number): BandEvent[] {
  const at = stepInSection % riff.steps
  const starting = riff.notes.filter((note) => note.step === at)
  if (!starting.length) return []
  const velocity = Math.max(...starting.map((note) => note.velocity))
  const steps = Math.max(...starting.map((note) => note.length))
  return [{ part: riff.part, notes: starting.map((note) => note.midi), steps, velocity }]
}

/** The MIDI note for a line note: degrees up from the chord's root, bass kept low, lead from middle C. */
export function lineMidi(part: LinePart, degree: number, harmony: { root: number; scale: SongSpec['scale']; degree: number }, lift = false): number {
  if (part === 'bass') {
    const rootNote = bassNoteFor('R', harmony)!
    return rootNote + scaleStepToMidi(harmony.degree - 1 + degree, harmony.root, harmony.scale, 24) - scaleStepToMidi(harmony.degree - 1, harmony.root, harmony.scale, 24)
  }
  return scaleStepToMidi(harmony.degree - 1 + degree, harmony.root, harmony.scale, 60) + (lift ? 12 : 0)
}

/** A written line's notes that start on this step of a section (it loops every line.steps). */
export function lineEvents(part: LinePart, line: PartLine, stepInSection: number, harmony: { root: number; scale: SongSpec['scale']; degree: number }, lift = false): BandEvent[] {
  const at = stepInSection % line.steps
  return line.notes.filter((note) => note.step === at).map((note) => ({ part, notes: [lineMidi(part, note.degree, harmony, lift)], steps: note.length, velocity: note.velocity }))
}

/**
 * Walks through a song's sections and says what plays on every 16th note. Pure, so the whole
 * arrangement logic is tested without audio.
 */
const isGuitar = (sample: string | undefined) => Boolean(sample && /guitar/.test(sample))

/** With a guitar set up, chords lie on the neck in its tuning and leads stay above the low string. */
export function guitarVoicer(song: SongSpec, voicing: string): (event: BandEvent) => BandEvent {
  if (!song.guitar) return (event) => event
  const tuning = getGuitarTuning(song.guitar.tuning)
  const power = getAmp(song.guitar.amp).power || voicing === 'power'
  const chords = isGuitar(song.sounds.chords?.sample)
  const lead = isGuitar(song.sounds.lead?.sample)
  return (event) => {
    if (event.part === 'chords' && chords && event.notes && !event.riff) return { ...event, notes: voiceGuitarChord(event.notes, tuning, power) }
    if (event.part === 'lead' && lead && event.notes) return { ...event, notes: event.notes.map((note) => onTheNeck(note, tuning)) }
    return event
  }
}

/** The guitar's lowest string: the tuning's, or low E. */
export function riffLowString(song: SongSpec): number {
  return song.guitar ? getGuitarTuning(song.guitar.tuning).strings[0] : 40
}

/** The riff's hit on this step of a section, on the low string under the bar's chord root. */
export function guitarRiffEvents(riff: string, stepInSection: number, harmony: { root: number; scale: SongSpec['scale']; degree: number }, lowString: number): BandEvent[] {
  const hit = riffHit(riff, stepInSection)
  if (!hit) return []
  const chordRoot = scaleStepToMidi(harmony.degree - 1, harmony.root, harmony.scale, 0) % 12
  const notes = riffNotes(hit, riffRoot(chordRoot, lowString))
  return [{ part: 'chords', notes, steps: hit.steps, velocity: hit.accent ? 1 : hit.muted ? 0.78 : 0.86, muted: hit.muted, riff: true }]
}

export class SongConductor {
  /** Absolute bar from the top of the song. */
  bar = 0
  step = 0
  /** While set, playback repeats this section (by index) instead of moving on. */
  loopSection: number | undefined
  private startBar = 0
  private gridCache = new Map<string, DrumGrid>()

  constructor(private readonly song: () => SongSpec) {}

  /** Starts from the top of a section next time playback (re)starts. */
  startAt(sectionIndex: number) {
    const starts = sectionStarts(this.song())
    this.startBar = starts[Math.max(0, Math.min(starts.length - 1, sectionIndex))] ?? 0
    this.reset()
  }

  reset() {
    this.bar = this.startBar
    this.step = 0
  }

  private grid(drums: Section['drums']): DrumGrid {
    const key = JSON.stringify(drums)
    let grid = this.gridCache.get(key)
    if (!grid) {
      grid = parseDrumPattern(drums)
      if (this.gridCache.size > 200) this.gridCache.clear()
      this.gridCache.set(key, grid)
    }
    return grid
  }

  tick(): SongTick {
    const song = this.song()
    let wrapped = false
    const total = totalBars(song)
    if (this.bar >= total) { this.bar = 0; wrapped = true }
    let { index, barInSection } = sectionAtBar(song, this.bar)
    if (this.loopSection !== undefined && this.loopSection < song.sections.length && index !== this.loopSection) {
      // Jump into the looped section (it may have been chosen mid-song, or the song was edited).
      this.bar = sectionStarts(song)[this.loopSection]
      ;({ index, barInSection } = sectionAtBar(song, this.bar))
      wrapped = this.step === 0
    }
    const section = song.sections[index]
    const genre = getGenre(song.genreId)
    const degree = section.progression[barInSection % section.progression.length] ?? 1
    const lastBar = barInSection === section.bars - 1
    const fill = section.fill && lastBar && section.parts.drums
    const grid = fill ? this.grid(section.fillDrums ?? genre.drums.fill) : this.grid(section.drums)
    const harmony = { root: song.root, scale: song.scale, degree }
    const riff = song.riff
    const riffPlays = Boolean(riff && section.parts[riff.part])
    let events = eventsForStep({ step: this.step, grid, bass: section.bass, chords: section.chords, voicing: genre.voicing, harmony, parts: section.parts })
    if (riff && riffPlays) {
      // The person's riff replaces the written pattern for its part, looping from the section start.
      events = events.filter((event) => event.part !== riff.part)
      events.push(...riffEvents(riff, barInSection * STEPS + this.step))
    }

    // Lines written as notes (the song kit) replace that part's pattern, unless the person's riff plays it.
    const step = barInSection * STEPS + this.step
    const bassLine = song.lines?.bass
    if (bassLine && section.parts.bass && !(riffPlays && riff?.part === 'bass')) {
      events = events.filter((event) => event.part !== 'bass')
      events.push(...lineEvents('bass', bassLine, step, harmony))
    }
    if (section.riff && section.parts.chords) {
      // A guitar riff plays instead of chord hits, and the bass doubles it an octave down.
      events = events.filter((event) => event.part !== 'chords')
      const played = guitarRiffEvents(section.riff, step, harmony, riffLowString(song))
      events.push(...played)
      const bassOwned = Boolean((riffPlays && riff?.part === 'bass') || bassLine)
      if (section.parts.bass && !bassOwned) {
        events = events.filter((event) => event.part !== 'bass')
        for (const event of played) if (event.part === 'chords') events.push({ part: 'bass', notes: [event.notes[0] - 12], steps: event.muted ? 1 : event.steps, velocity: event.velocity })
      }
    }
    const leadLine = song.lines?.lead
    const leadByLine = Boolean(leadLine && section.parts.lead && !(riffPlays && riff?.part === 'lead'))
    if (leadByLine) events.push(...lineEvents('lead', leadLine!, step, harmony, section.lift))

    if (this.step === 0 && barInSection === 0 && section.parts.drums && index > 0) {
      const previous = song.sections[index - 1]
      const loud = section.energy >= 2 || previous.fill
      if (loud && !events.some((event) => event.part === 'drums' && event.voice === 'crash')) events.push({ part: 'drums', voice: 'crash', velocity: 1 })
    }
    if (section.parts.lead && !leadByLine && !(riffPlays && riff?.part === 'lead')) {
      const lead = leadEvent(section, barInSection * STEPS + this.step, degree, song.root, song.scale)
      if (lead) events.push(lead)
    }
    const scale = ENERGY_VELOCITY[section.energy]
    const guitar = guitarVoicer(song, genre.voicing)
    const scaled = events.map((event) => guitar({ ...event, velocity: Math.min(1, event.velocity * scale) }))

    const tick: SongTick = { step: this.step, bar: this.bar, degree, fill, events: scaled, sectionIndex: index, barInSection, wrapped, lift: Boolean(section.lift) }
    this.step += 1
    if (this.step >= STEPS) {
      this.step = 0
      this.bar += 1
      if (this.loopSection !== undefined && lastBar) this.bar = sectionStarts(song)[index]
    }
    return tick
  }
}
