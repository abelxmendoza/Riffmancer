import type { StemName } from '../types'

/** Things the assistant can do in Live Mode (garage rehearsal). */
export type LiveAction =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'previous' }
  | { type: 'loop'; on?: boolean }
  | { type: 'click'; on?: boolean }
  | { type: 'muteStem'; stem: StemName; muted: boolean }
  | { type: 'countIn'; beats: number }
  /** Show or hide the vocal viewer (you sing). */
  | { type: 'vocals'; on?: boolean }
  /** Switch the vocal pedalboard stomp (Phantom/Demon/Cyberpunk/Darkwave/Industrial/Clean). */
  | { type: 'pedalboard'; presetId: string }

export interface LiveStatus {
  ready: boolean
  playing: boolean
  title: string
  nextTitle?: string
  loopOn: boolean
  clickOn: boolean
  songs: number
}

type Handler = (action: LiveAction) => void
let handler: Handler | undefined
const queue: LiveAction[] = []

/** Sends an action to Live Mode, or holds it until Live Mode is on screen. */
export function dispatchLive(action: LiveAction) {
  if (handler) handler(action)
  else queue.push(action)
}

export function registerLiveHandler(next: Handler): () => void {
  handler = next
  for (const action of queue.splice(0)) next(action)
  return () => { if (handler === next) handler = undefined }
}

let status: LiveStatus = { ready: false, playing: false, title: '', loopOn: false, clickOn: false, songs: 0 }
const listeners = new Set<(status: LiveStatus) => void>()

export function publishLiveStatus(next: LiveStatus) {
  status = next
  listeners.forEach((listener) => listener(next))
}

export function getLiveStatus(): LiveStatus {
  return status
}

export function subscribeLiveStatus(listener: (status: LiveStatus) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
