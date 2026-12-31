import type { VocalAsk } from '../studio/vocalCheck'
import type { AutomationAsk } from '../studio/automation'
import type { VocalChain } from '../studio/presets'
import type { KeyboardMode } from '../beatmaker/input/keymap'
import type { ScaleName } from '../beatmaker/theory'
import type { SynthTweak } from '../beatmaker/tweak'

export type { SynthTweak }

/** Beat Maker intents Fret parses. There is no Beat Maker screen anymore:
 * FretChat routes any reply carrying these to Create via dispatchSongPrompt,
 * where songBrain handles them (genre, tempo, shred → solo section,
 * nextSong → next_song edit, …). Do not add a handler here. */
export type BeatAction =
  | { type: 'genre'; id: string }
  | { type: 'play' }
  | { type: 'stop' }
  | { type: 'tempo'; bpm?: number; delta?: number }
  | { type: 'fill' }
  | { type: 'variation'; which: 'main' | 'alt' | 'toggle' }
  | { type: 'mutate' }
  | { type: 'reset' }
  | { type: 'key'; root?: number; scale?: ScaleName }
  | { type: 'part'; part: 'drums' | 'bass' | 'chords'; on: boolean }
  | { type: 'keyboardMode'; mode: KeyboardMode }
  | { type: 'synth'; tweak: SynthTweak }
  | { type: 'record'; on: boolean }
  | { type: 'solo' }
  | { type: 'nextSong' }

export interface BeatStatus {
  ready: boolean
  playing: boolean
  genreId: string
  bpm: number
  root: number
  scale: ScaleName
}

let status: BeatStatus = { ready: false, playing: false, genreId: 'post-punk', bpm: 142, root: 4, scale: 'minor' }
const listeners = new Set<(status: BeatStatus) => void>()

export function publishBeatStatus(next: BeatStatus) {
  status = next
  listeners.forEach((listener) => listener(next))
}

export function getBeatStatus(): BeatStatus {
  return status
}

export function subscribeBeatStatus(listener: (status: BeatStatus) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Opens Fret's chat from anywhere (the nav bar, the landing page). */
export const OPEN_ASSISTANT_EVENT = 'riffmancer:open-assistant'

export function openAssistant() {
  window.dispatchEvent(new Event(OPEN_ASSISTANT_EVENT))
}

export const ASK_FRET_EVENT = 'riffmancer:ask-fret'

/** Sends a request to Fret's chat as if typed (the lyric sheet's "Ask Fret" buttons). */
export function askFret(text: string) {
  window.dispatchEvent(new CustomEvent<string>(ASK_FRET_EVENT, { detail: text }))
}

/** Things the assistant can do in the Studio (vocal recording workspace). */
export type StudioAction =
  | { type: 'play' }
  /** Plays one lyric line (counted from 0) with a short run-up, then stops. */
  | { type: 'playLine'; line: number }
  | { type: 'stop' }
  | { type: 'record'; on: boolean }
  | { type: 'genre'; id: string }
  | { type: 'preset'; id: string }
  | { type: 'addTrack'; role: 'lead' | 'double' | 'ad-lib' | 'scream' | 'gang' | 'harmony' | 'fx' }
  | { type: 'export'; what: 'mix' | 'stems' | 'dawPack' | 'vocal' | 'dryVocal' | 'sunoPack' | 'songFile' }
  | { type: 'metronome'; on: boolean }
  | { type: 'countIn'; bars: number }
  | { type: 'loop'; on: boolean }
  | { type: 'tempo'; bpm?: number; delta?: number }
  | { type: 'import' }
  | { type: 'lyrics'; op: 'darker' | 'brighter' | 'shorter' | 'rhyme' | 'metal' | 'goth' | 'hook' }
  | { type: 'draftLyrics'; topic: string }
  /** Saves a described or copied vocal sound as one of the person's presets and puts it on the selected track. */
  | { type: 'customPreset'; name: string; chain: VocalChain; description?: string }
  /** Opens "copy a song's vocal sound" on the selected vocal track. */
  | { type: 'matchReference' }
  /** Saves the selected track's current effects as a preset. */
  | { type: 'savePreset'; name: string }
  /** Mutes a song's vocals (Demucs on the local server, or a quick in-browser removal) for karaoke. */
  | { type: 'muteVocals' }
  /** Fret picks presets for every vocal track from the genre, the song and your voice. */
  | { type: 'pickPresets' }
  /** Pitch correction on the selected vocal track; no amount turns it off. */
  | { type: 'tune'; amount?: 'subtle' | 'natural' | 'hard' }
  /** Words from an attached lyric sheet: added under the lyrics already there. */
  | { type: 'addLyrics'; text: string; source: string }
  /** Replaces the session's lyrics (the song's own lyrics, sent with Sing over it). */
  | { type: 'setLyrics'; text: string }
  /** Edits the selected clip (or the one under the playhead): split for comping, trim to the playhead, fades. */
  | { type: 'edit'; op: 'split' | 'trimStart' | 'trimEnd' | 'fadeIn' | 'fadeOut'; seconds?: number }
  /** Listen to, fix or change the voice recorded in sing mode. Fret answers in the chat. */
  | { type: 'vocal'; ask: VocalAsk }
  /** Your own vocal, recorded somewhere else, onto the vocal track. */
  | { type: 'myVocal'; audio: Blob; name: string }
  /** Shows sing mode. */
  | { type: 'sing' }
  /** Shows the way in to a new song. The session you had stays until a new one is set up. */
  | { type: 'newSong' }
  /** Files for a new song to sing. */
  | { type: 'singFiles'; files: File[] }
  /** Volume automation from words: fade the song out, duck the beat, push the vocal up for a part. */
  | { type: 'automate'; ask: AutomationAsk }

export interface StudioStatus {
  ready: boolean
  playing: boolean
  recording: boolean
  genre: string
  bpm: number
  tracks: number
  armedTrack?: string
  /** Singing over a song in sing mode. */
  singing?: boolean
  /** There's a take to listen to. */
  hasTake?: boolean
}

/** The sing page as an AI assistant reads it (agent/pageTools.ts). Asked for when needed, never published. */
export interface StudioView {
  loaded: boolean
  song?: string
  settingUp: boolean
  lines: { words: string; at?: number }[]
  takes: number
  finish?: 'light' | 'medium' | 'tight' | 'singer' | 'out of date'
  playing: boolean
  recording: boolean
  busy?: string
  error?: string
  notice?: string
  /** Which song this is, so a chat about it stays with it. */
  projectId?: string
  /** Sing mode or the full multitrack Studio. */
  mode?: 'sing' | 'full'
  /** Where the playhead is, and how long the song is, in seconds. */
  position?: number
  duration?: number
  /** Track names, with their group and whether they're muted. */
  tracks?: { name: string; kind: string; group?: string; muted?: boolean }[]
}

/** What the person has open on the Sing screen right now: a panel, a line's card. */
export interface ScreenNote {
  panel?: string
  /** The lyric line big on the screen. */
  showing?: string
  /** The line whose card is open on the song map. */
  card?: { line: string; at: number; part?: string }
}
let screenNote: ScreenNote = {}
export const readScreenNote = () => screenNote
export function publishScreenNote(note: ScreenNote) { screenNote = note }

let studioView: (() => StudioView) | undefined
export const readStudioView = () => studioView?.()
export function registerStudioView(read: () => StudioView): () => void {
  studioView = read
  return () => { if (studioView === read) studioView = undefined }
}

let micHolds = 0
let micRefused = false

/**
 * While an outside AI's request runs, nothing sent through this bus can start a recording, however it was
 * worded. Returns a function that lets go, and says whether something was stopped.
 */
export function holdMic(): () => boolean {
  if (!micHolds) micRefused = false
  micHolds += 1
  let held = true
  return () => { if (held) { held = false; micHolds -= 1 } return micRefused }
}
const refuseMic = () => { if (!micHolds) return false; micRefused = true; return true }

type StudioHandler = (action: StudioAction) => void

let studioHandler: StudioHandler | undefined
const studioQueue: StudioAction[] = []

/** Sends an action to the Studio, or holds it until the Studio is on screen. */
export function dispatchStudio(action: StudioAction) {
  if (((action.type === 'record' && action.on) || (action.type === 'vocal' && action.ask.kind === 'redo')) && refuseMic()) return
  if (studioHandler) studioHandler(action)
  else studioQueue.push(action)
}

export function registerStudioHandler(next: StudioHandler): () => void {
  studioHandler = next
  for (const action of studioQueue.splice(0)) next(action)
  return () => { if (studioHandler === next) studioHandler = undefined }
}

let studioStatus: StudioStatus = { ready: false, playing: false, recording: false, genre: 'post-punk', bpm: 142, tracks: 1 }
const studioListeners = new Set<(status: StudioStatus) => void>()

export function publishStudioStatus(next: StudioStatus) {
  studioStatus = next
  studioListeners.forEach((listener) => listener(next))
}

export function getStudioStatus(): StudioStatus {
  return studioStatus
}

export function subscribeStudioStatus(listener: (status: StudioStatus) => void): () => void {
  studioListeners.add(listener)
  return () => { studioListeners.delete(listener) }
}

type PromptHandler = (text: string) => void
let promptHandler: PromptHandler | undefined
let pendingPrompt: string | undefined

/** Sends a request to Fret on the Create screen, or holds it until that screen opens. */
export function dispatchSongPrompt(text: string) {
  if (promptHandler) promptHandler(text)
  else pendingPrompt = text
}

export function registerSongPromptHandler(next: PromptHandler): () => void {
  promptHandler = next
  if (pendingPrompt) {
    const text = pendingPrompt
    pendingPrompt = undefined
    next(text)
  }
  return () => { if (promptHandler === next) promptHandler = undefined }
}

/** A riff from the Riff Lab, on its way to the Create screen to become a whole song. */
export interface SongRiffRequest {
  genre?: string
  bpm: number
  root: number
  scale: ScaleName
  instrument: string
  progression: number[]
  riff: import('../song/spec').SongRiff
}

type RiffHandler = (request: SongRiffRequest) => void
let riffHandler: RiffHandler | undefined
let pendingRiff: SongRiffRequest | undefined

/** Sends a riff to the Create screen, or holds it until that screen opens. */
export function dispatchSongRiff(request: SongRiffRequest) {
  if (riffHandler) riffHandler(request)
  else pendingRiff = request
}

export function registerSongRiffHandler(next: RiffHandler): () => void {
  riffHandler = next
  if (pendingRiff) {
    const request = pendingRiff
    pendingRiff = undefined
    next(request)
  }
  return () => { if (riffHandler === next) riffHandler = undefined }
}

let riffPromptHandler: PromptHandler | undefined
let pendingRiffPrompt: string | undefined

/** Sends a request to Fret in the Riff Lab, or holds it until the Riff Lab opens. */
export function dispatchRiffPrompt(text: string) {
  if (riffPromptHandler) riffPromptHandler(text)
  else pendingRiffPrompt = text
}

export function registerRiffPromptHandler(next: PromptHandler): () => void {
  riffPromptHandler = next
  if (pendingRiffPrompt) {
    const text = pendingRiffPrompt
    pendingRiffPrompt = undefined
    next(text)
  }
  return () => { if (riffPromptHandler === next) riffPromptHandler = undefined }
}

export const START_RECORDING_EVENT = 'riffmancer:start-recording'

/** Starts Fret's recorder (the red button in the chat bar), from a page's own Record button. */
export function startFretRecording(purpose?: string) {
  if (refuseMic()) return
  window.dispatchEvent(new CustomEvent<string | undefined>(START_RECORDING_EVENT, { detail: purpose }))
}

/** Things Fret can do on the Practice page (stems, speed, pitch, lyrics, tuner, overdub). */
export type PracticeAction =
  | { type: 'stemPreset'; presetId: import('../practice/types').StemFocusPresetId }
  | { type: 'pitchShift'; semitones?: number; delta?: number }
  | { type: 'speed'; rate?: number; delta?: number }
  | { type: 'splitSong' }
  | { type: 'extractLyrics' }
  | { type: 'openVocalTuner' }
  | { type: 'startVocalOverdub' }
  | { type: 'analyzeVocalTake' }
  | { type: 'transcribeChart'; target?: 'bass' | 'guitar' }

let practiceHandler: ((action: PracticeAction) => void) | undefined
const practiceQueue: PracticeAction[] = []

/** Sends an action to the Practice page, or holds it until the page is on screen. */
export function dispatchPractice(action: PracticeAction) {
  if ((action.type === 'startVocalOverdub' || action.type === 'openVocalTuner') && refuseMic()) return
  if (practiceHandler) practiceHandler(action)
  else practiceQueue.push(action)
}

export function registerPracticeHandler(next: (action: PracticeAction) => void): () => void {
  practiceHandler = next
  for (const action of practiceQueue.splice(0)) next(action)
  return () => { if (practiceHandler === next) practiceHandler = undefined }
}

/** The Practice page's record buttons use Fret's one recorder; Fret asks what the take is for. */
export function openRecorder() {
  startFretRecording()
}
