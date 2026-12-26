import { addPitchBendsToNoteEvents, noteFramesToTime, outputToNotesPoly } from '@spotify/basic-pitch/esm/toMidi'
import type { RawNote } from '../notes'

export interface NoteOptions {
  /** 0–1, how sure the model must be that a note starts. Lower finds more (and more junk). */
  onsetThreshold?: number
  frameThreshold?: number
}

/** Turns what the model heard, frame by frame, into notes. */
export function findNotes(frames: number[][], onsets: number[][], contours: number[][], options: NoteOptions = {}): RawNote[] {
  // About 70 ms minimum note length (6 frames at 86 fps) drops most pick noise.
  const events = outputToNotesPoly(frames, onsets, options.onsetThreshold ?? 0.5, options.frameThreshold ?? 0.3, 6)
  return noteFramesToTime(addPitchBendsToNoteEvents(contours, events)).map((note) => ({
    midi: note.pitchMidi,
    start: note.startTimeSeconds,
    duration: note.durationSeconds,
    velocity: Math.max(0.05, Math.min(1, note.amplitude)),
  }))
}
