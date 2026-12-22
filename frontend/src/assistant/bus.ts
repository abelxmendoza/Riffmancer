import type { ArrangementPart } from '../beatmaker/arrangement/types'
import type { SynthPart } from '../beatmaker/engine/types'
import type { FretboardPlayMode, InstrumentView, TuningId } from '../beatmaker/fretboard'
import type { KeyboardMode } from '../beatmaker/input/keymap'
import type { ScaleName } from '../beatmaker/theory'
import type { StemFocusPresetId } from '../practice/types'
import type { VocalFxRecipe } from '../practice/vocalFx'
import type { VocalGuideRegister, VocalGuideStyle, VocalGuideVowel } from '../practice/vocalGuide'
import type { ChartTarget } from '../types'
import type { CreateSubview } from '../workstation/types'

/** Things the assistant can do to the Beat Maker. */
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
  | { type: 'instrument'; view?: InstrumentView; tuning?: TuningId; playMode?: FretboardPlayMode }
  | { type: 'synth'; part?: SynthPart; tweak: SynthTweak }
  | { type: 'preset'; part: SynthPart; patchName: string }
  | { type: 'cyclePreset'; part: SynthPart; direction: 1 | -1 }
  | { type: 'undoPreset'; part?: SynthPart }
  | { type: 'record'; on: boolean }
  | { type: 'ingestTake'; separate?: boolean }
  | { type: 'previewArrangement'; scope: 'song' | ArrangementPart }
  | { type: 'applyArrangement' }
  | { type: 'discardArrangement' }
  | { type: 'undoArrangement' }

/** Things the assistant can do in Practice & Mix workspaces (vocals, stems, speed, pitch). */
export type WorkstationAction =
  | { type: 'stemPreset'; presetId: StemFocusPresetId }
  | { type: 'pitchShift'; semitones?: number; delta?: number }
  | { type: 'speed'; rate?: number; delta?: number }
  | { type: 'extractLyrics' }
  | { type: 'openVocalTuner' }
  | { type: 'startVocalOverdub' }
  | { type: 'analyzeVocalTake' }
  | { type: 'applyVocalFx'; recipe: VocalFxRecipe; takeId?: string }
  | { type: 'soundOutVocal'; style?: VocalGuideStyle; register?: VocalGuideRegister; vowel?: VocalGuideVowel }
  | { type: 'transcribeChart'; target?: ChartTarget }

export type SynthTweak = 'darker' | 'brighter' | 'heavier' | 'cleaner' | 'spacier' | 'drier' | 'wider'

export interface BeatStatus {
  ready: boolean
  playing: boolean
  recording?: boolean
  recordingStartedAt?: number | null
  genreId: string
  bpm: number
  root: number
  scale: ScaleName
  patches?: Partial<Record<SynthPart, string>>
}

type Handler = (action: BeatAction) => void
type WorkstationHandler = (action: WorkstationAction) => void

let handler: Handler | undefined
const queue: BeatAction[] = []

let workstationHandler: WorkstationHandler | undefined
const workstationQueue: WorkstationAction[] = []

/** Sends an action to the Beat Maker, or holds it until the Beat Maker is on screen. */
export function dispatchBeat(action: BeatAction) {
  if (handler) handler(action)
  else queue.push(action)
}

export function registerBeatHandler(next: Handler): () => void {
  handler = next
  for (const action of queue.splice(0)) next(action)
  return () => { if (handler === next) handler = undefined }
}

/** Sends an action to Practice/Mix workspaces, or queues it until mounted. */
export function dispatchWorkstation(action: WorkstationAction) {
  if (workstationHandler) workstationHandler(action)
  else workstationQueue.push(action)
}

export function registerWorkstationHandler(next: WorkstationHandler): () => void {
  workstationHandler = next
  for (const action of workstationQueue.splice(0)) next(action)
  return () => { if (workstationHandler === next) workstationHandler = undefined }
}

let status: BeatStatus = { ready: false, playing: false, recording: false, recordingStartedAt: null, genreId: 'post-punk', bpm: 142, root: 4, scale: 'minor' }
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

/** Opens Fret's chat from anywhere (the nav bar, the landing page, SynthPanel). */
export const OPEN_ASSISTANT_EVENT = 'riffmancer:open-assistant'

export function openAssistant(prompt?: unknown) {
  const detail = typeof prompt === 'string' ? prompt : undefined
  window.dispatchEvent(new CustomEvent<string | undefined>(OPEN_ASSISTANT_EVENT, { detail }))
}

/** Opens the collapsible Recorder dock from anywhere (Global Transport, Practice workspace). */
export const OPEN_RECORDER_EVENT = 'riffmancer:open-recorder'

export function openRecorder() {
  window.dispatchEvent(new Event(OPEN_RECORDER_EVENT))
}

/** Switches Create workspace to a specific subview (band, arrangement, tracks). */
export const OPEN_CREATE_SUBVIEW_EVENT = 'riffmancer:open-create-subview'

export function openCreateSubview(subview: CreateSubview) {
  window.dispatchEvent(new CustomEvent<CreateSubview>(OPEN_CREATE_SUBVIEW_EVENT, { detail: subview }))
}
