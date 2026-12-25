import { listen, truePeak } from './listen'
import { checkMix, type MixKind, type MixReport, type MixTrack } from './mixCheck'

/** Tracks arrive one at a time and are let go as soon as they're measured, so a long song fits in memory. */
export type ToWorker = { track: { name: string; kind: MixKind; left: Float32Array; right: Float32Array; rate: number; /** Heard in the mix, not only compared with. */ counts: boolean } } | { finish: true }
export type FromWorker = { measured: string } | { report: MixReport } | { error: string }

const scope = self as unknown as { onmessage: ((event: MessageEvent<ToWorker>) => void) | null; postMessage: (message: FromWorker) => void }
const tracks: MixTrack[] = []
let left = new Float32Array(0), right = new Float32Array(0)

const longer = (samples: Float32Array<ArrayBuffer>, length: number) => { if (samples.length >= length) return samples; const next = new Float32Array(length); next.set(samples); return next }
const peakOf = (samples: Float32Array) => { let top = 0; for (let i = 0; i < samples.length; i++) { const value = Math.abs(samples[i]); if (value > top) top = value } return top }

scope.onmessage = ({ data }) => {
  try {
    if ('track' in data) {
      const { name, kind, rate, counts } = data.track
      tracks.push({ name, kind, print: listen(data.track.left, data.track.right, rate) })
      if (counts) {
        left = longer(left, data.track.left.length); right = longer(right, data.track.right.length)
        for (let i = 0; i < data.track.left.length; i++) { left[i] += data.track.left[i]; right[i] += data.track.right[i] }
      }
      scope.postMessage({ measured: name })
      return
    }
    scope.postMessage({ report: checkMix(tracks, Math.max(truePeak(left, peakOf(left)), truePeak(right, peakOf(right)))) })
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : 'It stopped partway.' })
  }
}
