import type { RawNote } from '../notes'
import type { NoteOptions } from './notes'
import { cutWindow, windowCount, type Heard } from './windows'
import type { ToPitchWorker } from './worker'

/** A few workers that read notes together. They're let go after a quiet minute. */
interface Reader { ask: <T>(message: ToPitchWorker, move?: Transferable[]) => Promise<T>; stop: () => void }

function hire(): Reader {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let settle: { resolve: (value: never) => void; reject: (reason: Error) => void } | undefined
  worker.onmessage = ({ data }: MessageEvent<{ done: never } | { error: string }>) => { if ('error' in data) settle?.reject(new Error(data.error)); else settle?.resolve(data.done) }
  worker.onerror = () => settle?.reject(new Error('The note reader stopped.'))
  return {
    ask: (message, move = []) => new Promise((resolve, reject) => { settle = { resolve, reject }; worker.postMessage(message, move) }),
    stop: () => worker.terminate(),
  }
}

let crew: Promise<Reader[]> | undefined
let quiet: ReturnType<typeof setTimeout> | undefined
let turn: Promise<unknown> = Promise.resolve()

async function gather(model: string): Promise<Reader[]> {
  // Half the processor at most: the song may be playing.
  const readers = Array.from({ length: Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2))) }, hire)
  try { await Promise.all(readers.map((reader) => reader.ask({ model }))) } catch (error) { readers.forEach((reader) => reader.stop()); throw error }
  return readers
}

function dismiss() {
  const leaving = crew
  crew = undefined
  void leaving?.then((readers) => readers.forEach((reader) => reader.stop()), () => undefined)
}

async function read(samples: Float32Array, model: string, options: NoteOptions, onProgress?: (fraction: number) => void): Promise<RawNote[]> {
  clearTimeout(quiet)
  try {
    const readers = await (crew ??= gather(model))
    const count = windowCount(samples.length), pieces = new Array<Heard>(count)
    let next = 0, finished = 0
    await Promise.all(readers.map(async (reader) => {
      while (next < count) {
        const index = next++, window = cutWindow(samples, index)
        pieces[index] = await reader.ask<Heard>({ window }, [window.buffer])
        onProgress?.(++finished / count)
      }
    }))
    const notes = await readers[0].ask<RawNote[]>({ pieces, length: samples.length, options }, pieces.flatMap((piece) => [piece.frames.buffer as ArrayBuffer, piece.onsets.buffer as ArrayBuffer, piece.contours.buffer as ArrayBuffer]))
    quiet = setTimeout(dismiss, 60_000)
    return notes
  } catch (error) { dismiss(); throw error }
}

/** Reads one recording at a time, in the order asked. */
export function readNotes(samples: Float32Array, model: string, options: NoteOptions = {}, onProgress?: (fraction: number) => void): Promise<RawNote[]> {
  const mine = turn.then(() => read(samples, model, options, onProgress))
  turn = mine.catch(() => undefined)
  return mine
}
