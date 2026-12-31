import { SCALES, type ScaleName } from '../beatmaker/theory.js'
import { detectKey } from '../riff/notes'
import type { VoiceNote } from './voiceNotes'

/**
 * Harmony notes for a melody: the same rhythm, a third (or a sixth below) away, kept inside the song's key.
 * Diatonic, like a backing singer would sing it, so a third is sometimes major and sometimes minor.
 * Pure: melody in, harmony out.
 */

export type HarmonyKind = 'third-above' | 'third-below' | 'fifth-above'

export const HARMONY_NAMES: Record<HarmonyKind, string> = {
  'third-above': 'A third above',
  'third-below': 'A third below',
  'fifth-above': 'A fifth above',
}

const STEPS: Record<HarmonyKind, number> = { 'third-above': 2, 'third-below': -2, 'fifth-above': 4 }

const mod = (value: number, by: number) => ((value % by) + by) % by

/** The key the melody sits in, from how long each pitch is held. */
export function melodyKey(notes: readonly VoiceNote[]): { root: number; scale: ScaleName } {
  const { root, scale } = detectKey(notes.map(([start, end, midi]) => ({ midi, weight: Math.max(0.05, end - start) })))
  return { root, scale }
}

/** Moves a note by scale steps inside the key. A note outside the key moves from the nearest note below it. */
export function stepInKey(midi: number, steps: number, root: number, scale: ScaleName): number {
  const degrees = SCALES[scale] as readonly number[]
  const pc = mod(midi - root, 12)
  let index = degrees.length - 1
  for (let i = 0; i < degrees.length; i++) if (degrees[i] <= pc) index = i
  const target = index + steps
  const octave = Math.floor(target / degrees.length)
  // From the scale note at or below, so a passing note outside the key still gets a harmony inside it.
  return midi - (pc - degrees[index]) + degrees[mod(target, degrees.length)] + octave * 12 - degrees[index]
}

/** A harmony line for the melody. Same timing; each note moved in the key. */
export function harmonyFor(notes: readonly VoiceNote[], kind: HarmonyKind, key = melodyKey(notes)): VoiceNote[] {
  return notes.map(([start, end, midi]) => [start, end, stepInKey(midi, STEPS[kind], key.root, key.scale)] as VoiceNote)
}
