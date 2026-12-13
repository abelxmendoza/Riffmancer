import type { ControlCommand } from './commands'

/** Things Fret (or the external AI control surface) can do to the Workstation. */
export type WorkstationAction =
  | { type: 'preset'; id: string }
  | { type: 'presetStep'; delta: 1 | -1 }
  | { type: 'arp'; on?: boolean; pattern?: string }
  | { type: 'octave'; shift: number }
  | { type: 'split'; note: number }
  | { type: 'genre'; id: string }
  | { type: 'band'; on?: boolean }
  | { type: 'control'; command: ControlCommand }

export interface WorkstationStatus {
  ready: boolean
  presetId: string
  genreId: string
  bpm: number
  bandPlaying: boolean
  arpOn: boolean
}

type Handler = (action: WorkstationAction) => void

let handler: Handler | undefined
const queue: WorkstationAction[] = []

export function dispatchWorkstation(action: WorkstationAction) {
  if (handler) handler(action)
  else queue.push(action)
}

export function registerWorkstationHandler(next: Handler): () => void {
  handler = next
  for (const action of queue.splice(0)) next(action)
  return () => { if (handler === next) handler = undefined }
}

let status: WorkstationStatus = { ready: false, presetId: 'grand-ish', genreId: 'darkwave', bpm: 128, bandPlaying: false, arpOn: false }
const listeners = new Set<(status: WorkstationStatus) => void>()

export function publishWorkstationStatus(next: WorkstationStatus) {
  status = next
  listeners.forEach((listener) => listener(next))
}

export function getWorkstationStatus(): WorkstationStatus {
  return status
}

export function subscribeWorkstationStatus(listener: (status: WorkstationStatus) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
