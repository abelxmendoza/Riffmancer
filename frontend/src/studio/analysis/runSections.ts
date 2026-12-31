import type { SectionFx, SectionRange } from './sectionFx'
import type { AudioInput } from './vocalMatch'

/** Copy audio before transfer so the browser's original recording stays intact. */
export function runSections(input: AudioInput, ranges: SectionRange[], progress: (done: number) => void): Promise<SectionFx[]> {
  if (typeof Worker === 'undefined') {
    return import('./sectionFast').then(({ fastSections }) => fastSections(input, ranges, progress))
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./sectionWorker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ done?: number; plan?: SectionFx[]; error?: string }>) => {
      if (data.done !== undefined) progress(data.done)
      if (data.plan) { worker.terminate(); resolve(data.plan) }
      else if (data.error) { worker.terminate(); reject(new Error(data.error)) }
    }
    worker.onerror = () => { worker.terminate(); reject(new Error('The section analysis worker could not start.')) }
    const channels = input.channels.map(channel => channel.slice())
    worker.postMessage({ input: { sampleRate: input.sampleRate, channels }, ranges }, channels.map(c => c.buffer))
  })
}
