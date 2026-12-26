import type { KeyJob } from './worker'

/** Moves a recording to another key in the background. The samples handed in are left as they were. */
export function changeKey(channels: readonly Float32Array[], sampleRate: number, semitones: number, voice: boolean, onProgress?: (fraction: number) => void): Promise<Float32Array<ArrayBuffer>[]> {
  const copies = channels.map((channel) => new Float32Array(channel))
  if (!semitones) return Promise.resolve(copies)
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const end = () => worker.terminate()
    worker.onmessage = ({ data }: MessageEvent<{ progress?: number; channels?: Float32Array<ArrayBuffer>[]; error?: string }>) => {
      if (data.progress !== undefined) onProgress?.(data.progress)
      else if (data.channels) { end(); resolve(data.channels) }
      else { end(); reject(new Error(data.error ?? 'The key change stopped partway.')) }
    }
    worker.onerror = () => { end(); reject(new Error('The key change stopped partway. This song may be too long for the memory left.')) }
    worker.postMessage({ channels: copies, sampleRate, semitones, voice } satisfies KeyJob, copies.map((channel) => channel.buffer))
  })
}
