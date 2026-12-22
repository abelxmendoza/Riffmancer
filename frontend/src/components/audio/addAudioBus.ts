import { addBot } from '../../assistant/fretChat'

/**
 * One way in for audio: the Add audio dialog takes an upload or a recording, asks what to do with
 * it, and hands it to the page that does that job (opening the page if needed).
 */
export type AudioPurpose = 'like' | 'fx' | 'sound' | 'beatbox' | 'tabs' | 'vocal' | 'stems' | 'karaoke' | 'backing' | 'listen'

export interface AudioHandOff {
  purpose: AudioPurpose
  audio: Blob
  /** How Fret refers to it: "your recording", "\"Song name\"". */
  label: string
  /** The original file name, when it was a file (the stem splitter keeps it). */
  fileName?: string
}

export const PURPOSE_ROUTE: Record<AudioPurpose, string> = { like: '#/create', fx: '#/create', sound: '#/create', beatbox: '#/create', tabs: '#/riff', vocal: '#/studio', stems: '#/player', karaoke: '#/studio', backing: '#/studio', listen: '#/player' }

export const AUDIO_PURPOSES: { id: AudioPurpose; title: string; text: string; reply: (label: string) => string }[] = [
  { id: 'like', title: '🎧 Make a song like it', text: "I'll hear its tempo, key and sound and write a brand-new song in that spirit.", reply: (label) => `🎧 Got ${label}. Writing a new song in that spirit on Create.` },
  { id: 'fx', title: '🎛️ Make my band sound like this', text: 'Copy the drum tone (kick, snare, room), the closest bass rig and the guitar effects onto your song. Your notes stay.', reply: (label) => `🎛️ Got ${label}. Listening to its instrument effects on Create.` },
  { id: 'sound', title: '🥁 Use it as a sound (sampler)', text: 'A drum hit goes on the drum it sounds like, a loop gets sliced into a kit, a note becomes an instrument.', reply: (label) => `🥁 Got ${label}. Putting it in the sampler on Create.` },
  { id: 'beatbox', title: '👄 Beatbox into drums', text: 'Your mouth sounds become the kit and your rhythm becomes the drum beat.', reply: (label) => `👄 Got ${label}. Turning your beatbox into drums on Create.` },
  { id: 'tabs', title: '🎸 Notes and tabs', text: 'Turn playing or humming into notes and tabs you can clean up, improve and build on.', reply: (label) => `🎸 Got ${label}. Working out the notes and tabs in the Riff Lab.` },
  { id: 'backing', title: '🎚️ Record over it', text: 'Put it in the Studio as the backing track, as it is, and record your vocals on top.', reply: (label) => `🎚️ Got ${label}. It's the backing track in the Studio now.` },
  { id: 'karaoke', title: '🎙️ Sing over it (karaoke)', text: 'Mute the vocals, show your lyrics karaoke-style, and record yourself over it in the Studio.', reply: (label) => `🎙️ Got ${label}. Muting its vocals in the Studio so you can sing over it.` },
  { id: 'vocal', title: '🎤 Copy the vocal sound', text: 'Estimate the reverb, echo, tone and grit on the voice and make it a preset for yours.', reply: (label) => `🎤 Got ${label}. Copying its vocal sound in the Studio.` },
  { id: 'listen', title: '▶️ Just play it', text: 'Add it to the Player and watch the visuals move to it.', reply: (label) => `▶️ Got ${label}. Playing it in the Player.` },
  { id: 'stems', title: '🎚️ Split into stems', text: 'Pull out vocals, drums, bass and the rest. Needs the Riffmancer server on your computer.', reply: (label) => `🎚️ Got ${label}. Splitting it into stems in the Player.` },
]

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

/** Says what's happening, hands the audio to its page and opens that page. */
export function deliverAudio(handOff: AudioHandOff) {
  const choice = AUDIO_PURPOSES.find((item) => item.id === handOff.purpose)!
  addBot(choice.reply(handOff.label))
  handOffAudio(handOff)
  if (window.location.hash !== PURPOSE_ROUTE[handOff.purpose]) window.location.hash = PURPOSE_ROUTE[handOff.purpose]
}
