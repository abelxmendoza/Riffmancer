// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as tf from '@tensorflow/tfjs'
import { MODEL_SAMPLE_RATE, toModelRate, transcribeSamples } from './transcribe'
import { cleanUp } from './notes'
import { fingerRiff, renderTab, suggestTuning } from './tab'

function loadModel() {
  const dir = new URL('../../public/models/basic-pitch/', import.meta.url)
  const json = JSON.parse(readFileSync(new URL('model.json', dir), 'utf8'))
  const weights = readFileSync(new URL('group1-shard1of1.bin', dir))
  return tf.loadGraphModel({
    load: async () => ({
      modelTopology: json.modelTopology,
      weightSpecs: json.weightsManifest[0].weights,
      weightData: weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.byteLength),
      format: json.format,
      generatedBy: json.generatedBy,
      convertedBy: json.convertedBy,
      signature: json.signature,
      userDefinedMetadata: json.userDefinedMetadata,
    }),
  })
}

/** A plucked-string riff at 44.1 kHz: harmonics that decay, a little late or early here and there. */
function pluckedRiff(grid: [number, number, number][], bpm: number, rate = 44100): Float32Array {
  const step = 60 / bpm / 4
  const out = new Float32Array(Math.ceil((grid.reduce((end, [, at, len]) => Math.max(end, at + len), 0) * step + 0.5) * rate))
  grid.forEach(([midi, at, length], index) => {
    const frequency = 440 * 2 ** ((midi - 69) / 12)
    const start = Math.floor((0.2 + at * step + (index % 3 === 1 ? 0.012 : index % 3 === 2 ? -0.01 : 0)) * rate)
    const count = Math.floor(length * step * 0.95 * rate)
    for (let i = 0; i < count; i += 1) {
      const t = i / rate
      let value = 0
      for (let h = 1; h <= 8; h += 1) value += Math.sin(2 * Math.PI * frequency * h * t) / (h * h * 0.6 + 0.4)
      out[start + i] += 0.2 * value * Math.exp(-2.5 * t) * Math.min(1, i / 40)
    }
  })
  return out
}

describe('transcribing a recording (Basic Pitch)', () => {
  it('resamples to the model rate', () => {
    const left = new Float32Array(44100).fill(0.5)
    const right = new Float32Array(44100).fill(-0.5)
    const out = toModelRate([left, right], 44100)
    expect(out.length).toBe(MODEL_SAMPLE_RATE)
    expect(Math.abs(out[1000])).toBeLessThan(1e-6)
  })

  it('hears a played riff and gets its notes, timing and tab right', async () => {
    const grid: [number, number, number][] = [[40, 0, 2], [40, 2, 2], [43, 4, 2], [45, 6, 2], [40, 8, 2], [47, 10, 2], [45, 12, 4], [50, 16, 4], [48, 20, 4], [47, 24, 8]]
    const audio = pluckedRiff(grid, 120)
    const raw = await transcribeSamples(toModelRate([audio], 44100), { model: loadModel() })
    const { riff } = cleanUp(raw, { bpm: 120 })
    expect(riff.notes.map((note) => [note.midi, note.step])).toEqual(grid.map(([midi, step]) => [midi, step]))
    expect(riff.root).toBe(4)
    const tab = renderTab(fingerRiff(riff, suggestTuning(riff, 'guitar')), riff.bars)
    expect(tab.split('\n')[5]).toMatch(/^E\|0---0---3-------0-/)
  }, 120_000)
})
