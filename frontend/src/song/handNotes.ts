import { ENERGY_VELOCITY, SongConductor } from './player'
import { STEPS_PER_BAR, type HandNote, type LinePart, type SongSpec } from './spec'

/**
 * What a part plays in one section right now, as plain notes: the starting point when someone
 * begins writing that part by hand. Uses the real player, so it matches what you hear.
 */
export function playedNotes(song: SongSpec, index: number, part: LinePart): HandNote[] {
  const section = song.sections[index]
  if (!section) return []
  if (section.notes?.[part]) return section.notes[part]!.map((note) => ({ ...note }))
  // Play the section with the part switched on, so a muted part still has notes to start from.
  const probe: SongSpec = { ...song, practiceBass: undefined, sections: song.sections.map((other, i) => (i === index ? { ...other, parts: { ...other.parts, [part]: true } } : other)) }
  const conductor = new SongConductor(() => probe)
  conductor.startAt(index)
  const steps = section.bars * STEPS_PER_BAR
  const scale = ENERGY_VELOCITY[section.energy]
  const notes: HandNote[] = []
  for (let step = 0; step < steps; step++) {
    const tick = conductor.tick()
    for (const event of tick.events) {
      if (event.part !== part || !('notes' in event) || !event.notes) continue
      for (const midi of event.notes) {
        notes.push({
          step,
          length: Math.max(1, Math.min(steps - step, Math.round(event.steps ?? 1))),
          midi: Math.max(12, Math.min(108, Math.round(midi))),
          velocity: Math.max(0.05, Math.min(1, Math.round(((event.velocity ?? 0.8) / scale) * 100) / 100)),
        })
      }
    }
  }
  return notes
}

/** Adds a note, replacing anything that starts on the same step (one note at a time, like a bass). */
export function placeNote(notes: HandNote[], note: HandNote): HandNote[] {
  return [...notes.filter((other) => other.step !== note.step), note].sort((a, b) => a.step - b.step || a.midi - b.midi)
}

export function removeNote(notes: HandNote[], step: number, midi: number): HandNote[] {
  return notes.filter((note) => !(note.step === step && note.midi === midi))
}

/** The note sounding at this step and key, if any (started earlier and still held counts). */
export function noteAt(notes: HandNote[], step: number, midi: number): HandNote | undefined {
  return notes.find((note) => note.midi === midi && note.step <= step && step < note.step + note.length)
}
