import type { FinishInput, FinishReport } from './finish'

export interface Finished { samples: Float32Array<ArrayBuffer>; report: FinishReport }

/** Finishes a vocal in the background, saying what it's doing as it goes. */
export function runFinish(input: FinishInput, onStage: (text: string) => void): Promise<Finished> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ stage?: string; result?: Finished; error?: string }>) => {
      if (data.stage) { onStage(data.stage); return }
      worker.terminate()
      if (data.result) resolve(data.result)
      else reject(new Error(data.error))
    }
    worker.onerror = () => { worker.terminate(); reject(new Error('It stopped partway.')) }
    worker.postMessage(input)
  })
}
