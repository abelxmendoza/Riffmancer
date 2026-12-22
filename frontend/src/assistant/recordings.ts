import type { AudioPurpose } from '../components/audio/addAudioBus'
import type { Route } from '../lib/route'
import type { SongFeatures } from '../song/listen'

/**
 * Recordings from Fret's record button: kept in memory while you decide what they're for, with
 * Fret's best guess at what you recorded. Pure apart from the small in-memory store.
 */

export interface RecordingGuess {
  /** What Fret thinks it is, for the reply ("a full song", "a riff or a hum"). */
  what: string
  /** The choices to offer, best first. */
  purposes: AudioPurpose[]
}

/** Pages where a recording is almost surely you playing an instrument. */
const PLAYING_PAGES: Route[] = ['riff', 'instruments', 'learn']

export function guessRecording(features: Pick<SongFeatures, 'busyness' | 'lowEnd' | 'brightness' | 'seconds'> | undefined, route: Route): RecordingGuess {
  if (PLAYING_PAGES.includes(route)) return { what: 'you playing', purposes: ['tabs', 'sound', 'like'] }
  if (!features) return { what: 'something', purposes: ['tabs', 'like', 'sound', 'vocal'] }
  if (features.seconds < 4) return { what: 'a short sound', purposes: ['sound', 'beatbox', 'tabs'] }
  // Little low end: a voice or a hum (often with gaps between phrases).
  if (features.lowEnd < 0.1) return { what: 'a voice, a hum or a beatbox', purposes: ['tabs', 'beatbox', 'vocal', 'sound'] }
  // Nearly all bass and dark: a bass line or a low riff.
  if (features.lowEnd >= 0.7 && features.brightness < 200) return { what: 'a bass line or a low riff', purposes: ['tabs', 'like', 'sound', 'fx'] }
  // A full mix has kick and bass, bright cymbals and vocals on top, and lots of hits.
  const fullMix = features.brightness >= 300 && features.busyness >= 4
  if (fullMix) return { what: 'a full song with drums and bass', purposes: ['like', 'fx', 'karaoke', 'vocal'] }
  return { what: 'a riff or a beat', purposes: ['tabs', 'like', 'sound', 'fx'] }
}

const kept = new Map<number, { audio: Blob; label: string }>()

export function keepRecording(id: number, audio: Blob, label: string) {
  kept.set(id, { audio, label })
  // Hold the last few only; each can be minutes of audio.
  while (kept.size > 4) kept.delete(kept.keys().next().value as number)
}

export const recordingFor = (id: number) => kept.get(id)
