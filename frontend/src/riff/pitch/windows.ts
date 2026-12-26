/**
 * Basic Pitch listens in windows of just under two seconds that overlap a little. Cutting and joining them
 * here gives the same frames as its own code (esm/inference.js), but lets several workers share a song.
 */
const HOP = 256
const RATE = 22050
export const WINDOW = RATE * 2 - HOP
const OVERLAP = 30
const STEP = WINDOW - OVERLAP * HOP
const FRAMES_A_SECOND = Math.floor(RATE / HOP)

export const windowCount = (length: number) => Math.ceil((length + (OVERLAP * HOP) / 2) / STEP)

/** One window, with silence before the song starts and after it ends. */
export function cutWindow(samples: Float32Array, index: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(WINDOW), from = index * STEP - (OVERLAP * HOP) / 2
  const start = Math.max(0, from), end = Math.min(samples.length, from + WINDOW)
  if (end > start) out.set(samples.subarray(start, end), start - from)
  return out
}

/** What the model hears in one window: rows of `width` numbers, one row a frame. */
export interface Heard { frames: Float32Array; onsets: Float32Array; contours: Float32Array }

/** Joins one kind of output into rows, without the overlaps, as long as the song. */
export function joinRows(pieces: readonly Float32Array[], width: number, length: number): number[][] {
  const wanted = Math.floor(length * (FRAMES_A_SECOND / RATE)), rows: number[][] = []
  for (const piece of pieces) {
    const count = piece.length / width
    for (let row = OVERLAP / 2; row < count - OVERLAP / 2 && rows.length < wanted; row++) rows.push(Array.from(piece.subarray(row * width, (row + 1) * width)))
  }
  return rows
}
