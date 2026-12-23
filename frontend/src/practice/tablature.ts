import { getTuning, type TuningDefinition, type TuningId } from '../beatmaker/fretboard'
import type { TranscribedNote } from '../types'

export interface TabPosition {
  stringIndex: number
  fret: number
}

const MAX_TAB_FRET = 20

export function candidateTabPositions(pitchMidi: number, tuning: TuningDefinition): TabPosition[] {
  const out: TabPosition[] = []
  for (let stringIndex = 0; stringIndex < tuning.strings.length; stringIndex += 1) {
    const fret = pitchMidi - tuning.strings[stringIndex]
    if (fret >= 0 && fret <= MAX_TAB_FRET) {
      out.push({ stringIndex, fret })
    }
  }
  return out
}

/**
 * Riffmancer-owned fretboard mapper: chooses ergonomic string/fret positions by minimizing
 * left-hand position shifts while preserving explicit valid musician edits.
 */
export function remapChartNotes(notes: TranscribedNote[], tuningId: TuningId, forceRemap = false): TranscribedNote[] {
  const tuning = getTuning(tuningId)
  let lastFret = 3
  let lastString = tuning.strings.length - 1

  return notes.map((note) => {
    const hasValid = !forceRemap
      && note.string_index !== null
      && note.fret !== null
      && note.string_index >= 0
      && note.string_index < tuning.strings.length
      && note.fret >= 0
      && note.fret <= MAX_TAB_FRET
      && tuning.strings[note.string_index] + note.fret === note.pitch_midi

    if (hasValid) {
      if (note.fret! > 0) lastFret = note.fret!
      lastString = note.string_index!
      return note
    }

    const candidates = candidateTabPositions(note.pitch_midi, tuning)
    if (candidates.length === 0) {
      return { ...note, string_index: null, fret: null }
    }

    let best = candidates[0]
    let bestCost = Infinity
    for (const pos of candidates) {
      const fretJump = pos.fret === 0 ? 0.6 : Math.abs(pos.fret - lastFret)
      const stringJump = Math.abs(pos.stringIndex - lastString) * 0.45
      const highPenalty = Math.max(0, pos.fret - 12) * 0.65
      const cost = fretJump + stringJump + highPenalty + pos.fret * 0.08
      if (cost < bestCost) {
        bestCost = cost
        best = pos
      }
    }
    if (best.fret > 0) lastFret = best.fret
    lastString = best.stringIndex
    return { ...note, string_index: best.stringIndex, fret: best.fret }
  })
}

/** Cycles a note through alternate valid strings/frets for the exact same MIDI pitch. */
export function cycleNoteStringPosition(note: TranscribedNote, tuningId: TuningId): TranscribedNote {
  const tuning = getTuning(tuningId)
  const candidates = candidateTabPositions(note.pitch_midi, tuning)
  if (candidates.length <= 1) return note
  const currentIdx = candidates.findIndex(
    (pos) => pos.stringIndex === note.string_index && pos.fret === note.fret,
  )
  const next = candidates[(currentIdx + 1) % candidates.length]
  return { ...note, string_index: next.stringIndex, fret: next.fret, edited: true }
}

/** Shifts a note's MIDI pitch by semitones and remaps it cleanly onto the active tuning. */
export function shiftChartNotePitch(note: TranscribedNote, semitones: number, tuningId: TuningId): TranscribedNote {
  const nextMidi = Math.max(21, Math.min(108, note.pitch_midi + semitones))
  const [remapped] = remapChartNotes([{ ...note, pitch_midi: nextMidi, edited: true }], tuningId, true)
  return remapped
}
