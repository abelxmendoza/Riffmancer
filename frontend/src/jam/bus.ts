import type { JamInstrument } from './listen'

/** Fret's requests to the jam: start listening, listen again, stop, or change who plays. */
export interface JamRequest {
  type: 'start' | 'again' | 'stop'
  instrument?: JamInstrument
  genre?: string
  drums?: boolean
  harmony?: boolean
}

type Handler = (request: JamRequest) => void
let handler: Handler | undefined
let pending: JamRequest | undefined

/** Sends a request to the jam panel, or holds it until the Riff Lab opens. */
export function dispatchJam(request: JamRequest) {
  if (handler) handler(request)
  else pending = request
}

export function registerJamHandler(next: Handler): () => void {
  handler = next
  if (pending) {
    const request = pending
    pending = undefined
    next(request)
  }
  return () => { if (handler === next) handler = undefined }
}
