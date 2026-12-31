import { it } from 'vitest'
import { analyzeSections } from './sectionFx'
import { fastSections } from './sectionFast'

it.runIf(process.env.RIFFMANCER_BENCH === '1')('measures section FX on synthetic audio', () => {
  // Synthetic voice-like input, four 12-second sections at 48 kHz. No user recordings.
  const rate = 48000
  const data = new Float32Array(rate * 48)
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, phase = 2 * Math.PI * (180 * t + 1.1 * Math.sin(2 * Math.PI * 0.8 * t))
    const env = Math.max(0, Math.sin(2 * Math.PI * 1.7 * t)) ** 0.6
    data[i] = 0.12 * env * (Math.sin(phase) + 0.4 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase)) + (data[i - 7200] ?? 0) * 0.2
  }
  const input = { sampleRate: rate, channels: [data] }
  const ranges = Array.from({ length: 4 }, (_, i) => ({ label: 'Part ' + i, start: i * 12, end: (i + 1) * 12 }))
  
  const full: number[] = [], fast: number[] = []
  for (let n = 0; n < 5; n++) {
    let start = performance.now()
    analyzeSections(input, ranges)
    full.push(Math.round(performance.now() - start))
    start = performance.now()
    fastSections(input, ranges)
    fast.push(Math.round(performance.now() - start))
  }
  process.stdout.write('Section FX benchmark (ms) ' + JSON.stringify({ full, fast }) + '\n')
}, 120000)
