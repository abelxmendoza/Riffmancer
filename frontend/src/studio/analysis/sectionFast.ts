import { PitchDetector } from 'pitchy'
import { analyzeSections, type SectionFx, type SectionRange } from './sectionFx'
import type { AudioInput } from './vocalMatch'

/** Area-average downsampling retains channel timing and avoids simple sample skipping. */
export function analysisRate(input: AudioInput, target = 24000): AudioInput {
  if (input.sampleRate <= target) return input
  const ratio = input.sampleRate / target
  const channels = input.channels.map(data => {
    const out = new Float32Array(Math.floor(data.length / ratio))
    for (let i = 0; i < out.length; i++) {
      const left = i * ratio, right = (i + 1) * ratio
      let sum = 0
      for (let j = Math.floor(left); j < Math.ceil(right); j++) {
        sum += data[j] * (Math.min(right, j + 1) - Math.max(left, j))
      }
      out[i] = sum / ratio
    }
    return out
  })
  return { sampleRate: target, channels }
}

/** Pitchy supplies clarity for representative-window selection. Unpitched vocals retain an energy fallback. */
export function chooseVocalWindow(data: Float32Array, rate: number, from: number, to: number, length: number): number {
  const size = 1024
  if (to - from <= length || length < size) return from
  const detector = PitchDetector.forFloat32Array(size)
  const frame = new Float32Array(size)
  const candidates = Math.min(6, Math.ceil((to - from - length) / rate) + 1)
  let best = from, highest = -Infinity
  for (let n = 0; n < candidates; n++) {
    const at = Math.round(from + (to - from - length) * n / Math.max(1, candidates - 1))
    let energy = 0, clarity = 0
    for (let k = 0; k < 8; k++) {
      const offset = Math.min(at + Math.floor((length - size) * (k + 0.5) / 8), data.length - size)
      if (offset < 0) continue
      frame.set(data.subarray(offset, offset + size))
      let power = 0
      for (const x of frame) power += x * x
      energy += power / size
      if (power / size > 1e-6) {
        const [hz, confidence] = detector.findPitch(frame, rate)
        if (hz >= 65 && hz <= 1200 && confidence >= 0.75) clarity += confidence
      }
    }
    const score = Math.log(Math.max(energy, 1e-12)) + clarity * 0.15
    if (score > highest) { highest = score; best = at }
  }
  return best
}

export function fastSections(input: AudioInput, ranges: readonly SectionRange[], progress?: (done: number) => void): SectionFx[] {
  const compact = analysisRate(input)
  const plan: SectionFx[] = []
  for (const range of ranges) {
    plan.push(...analyzeSections(compact, [range], { fast: true, chooseStart: chooseVocalWindow }))
    progress?.(plan.length)
  }
  return plan
}
