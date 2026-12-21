/**
 * One way in for audio: the Add audio dialog takes an upload or a recording, asks what to do with
 * it, and hands it to the page that does that job (opening the page if needed).
 */
export type AudioPurpose = 'like' | 'fx' | 'sound' | 'tabs' | 'vocal' | 'stems' | 'karaoke' | 'backing' | 'listen'

export interface AudioHandOff {
  purpose: AudioPurpose
  audio: Blob
  /** How Fret refers to it: "your recording", "\"Song name\"". */
  label: string
  /** The original file name, when it was a file (the stem splitter keeps it). */
  fileName?: string
}

export const PURPOSE_ROUTE: Record<AudioPurpose, string> = { like: '#/create', fx: '#/create', sound: '#/create', tabs: '#/riff', vocal: '#/studio', stems: '#/player', karaoke: '#/studio', backing: '#/studio', listen: '#/player' }

export const OPEN_ADD_AUDIO_EVENT = 'riffmancer:add-audio'

/** Opens the dialog; with a purpose it skips the "what should I do with it?" question. */
export function openAddAudio(purpose?: AudioPurpose, audio?: { audio: Blob; label: string; fileName?: string }) {
  window.dispatchEvent(new CustomEvent(OPEN_ADD_AUDIO_EVENT, { detail: { purpose, audio } }))
}

type Handler = (handOff: AudioHandOff) => void
const handlers = new Map<AudioPurpose, Handler>()
const pending = new Map<AudioPurpose, AudioHandOff>()

/** Gives audio to the page for its purpose, or holds it until that page opens. */
export function handOffAudio(handOff: AudioHandOff) {
  const handler = handlers.get(handOff.purpose)
  if (handler) handler(handOff)
  else pending.set(handOff.purpose, handOff)
}

export function registerAudioHandler(purpose: AudioPurpose, handler: Handler): () => void {
  handlers.set(purpose, handler)
  const waiting = pending.get(purpose)
  if (waiting) {
    pending.delete(purpose)
    // Let the page finish mounting first.
    setTimeout(() => handler(waiting), 0)
  }
  return () => { if (handlers.get(purpose) === handler) handlers.delete(purpose) }
}
