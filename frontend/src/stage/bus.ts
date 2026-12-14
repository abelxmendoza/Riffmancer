import type { DrumVoice } from '../beatmaker/genres'

/**
 * What the band just played, for the 3D stage to animate. The audio engine publishes these at the
 * moment each sound is heard (band notes on the Tone draw clock, live notes when pressed), so the
 * picture follows the real playback: Create songs, the Keys page, MIDI input and Fret alike.
 */
export type StagePart = 'bass' | 'chords' | 'lead'

export type StageEvent =
  | { kind: 'hit'; voice: DrumVoice; velocity: number }
  /** Notes start. With `seconds` they end on their own; without, an `off` ends them. */
  | { kind: 'on'; part: StagePart; notes: number[]; velocity: number; seconds?: number; muted?: boolean }
  | { kind: 'off'; part: StagePart; notes: number[] }
  /** Playback stopped: let everything ring out. */
  | { kind: 'stop' }

type Listener = (event: StageEvent) => void
const listeners = new Set<Listener>()

export function publishStage(event: StageEvent) {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch {
      // A broken picture must never stop the music.
    }
  }
}

export function subscribeStage(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True while something is watching, so the engine can skip the work when no stage is open. */
export const stageWatched = () => listeners.size > 0
