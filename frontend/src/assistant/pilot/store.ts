import { useSyncExternalStore } from 'react'

/** What the on-screen pilot overlay shows: Fret's cursor, the current step and a Stop button. */
export interface PilotState {
  running: boolean
  goal: string
  step: number
  status: string
  /** Where Fret's cursor points, in viewport pixels. */
  cursor?: { x: number; y: number }
  /** The control being used, outlined on screen. */
  target?: { left: number; top: number; width: number; height: number }
  clicking: boolean
}

const IDLE: PilotState = { running: false, goal: '', step: 0, status: '', clicking: false }
let state: PilotState = IDLE
let stopRequested = false
const listeners = new Set<() => void>()

export const getPilot = () => state

export function updatePilot(patch: Partial<PilotState>) {
  state = { ...state, ...patch }
  listeners.forEach((listener) => listener())
}

export function beginPilot(goal: string) {
  stopRequested = false
  state = { ...IDLE, running: true, goal, status: 'Looking at the screen…' }
  listeners.forEach((listener) => listener())
}

export function endPilot() {
  state = IDLE
  listeners.forEach((listener) => listener())
}

export function stopPilot() {
  stopRequested = true
  updatePilot({ status: 'Stopping…' })
}

export const stopWasRequested = () => stopRequested

export function usePilot(): PilotState {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener) } }, getPilot, getPilot)
}
