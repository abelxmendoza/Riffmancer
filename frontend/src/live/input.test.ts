import { describe, expect, it } from 'vitest'
import {
  BASS_PRESETS, clampGain, DEFAULT_INPUT_SETTINGS, feedbackRisk, getBassPreset,
  getVocalInputPreset, inputErrorMessage, latencyEstimateMs, latencyVerdict,
  loadInputSettings, saveInputSettings, VOCAL_INPUT_PRESETS,
} from './input'

describe('live input presets', () => {
  it('keeps bass presets in sane ranges', () => {
    for (const preset of BASS_PRESETS) {
      expect(preset.highPass).toBeGreaterThanOrEqual(20)
      expect(preset.highPass).toBeLessThanOrEqual(80)
      expect(preset.drive).toBeGreaterThanOrEqual(0)
      expect(preset.drive).toBeLessThanOrEqual(1)
      expect(preset.cabLowPass).toBeGreaterThan(1000)
      expect(preset.cabLowPass).toBeLessThan(8000)
    }
    expect(getBassPreset('nope').id).toBe('bass-clean')
    expect(getBassPreset('bass-drive').drive).toBeGreaterThan(0)
  })

  it('offers Studio lead/scream vocal presets, defaulting to Batcave Lead', () => {
    expect(VOCAL_INPUT_PRESETS.length).toBeGreaterThan(5)
    expect(getVocalInputPreset('darkwave-lead').name).toBe('Batcave Lead')
    expect(getVocalInputPreset('nope')).toBe(VOCAL_INPUT_PRESETS[0])
    expect(DEFAULT_INPUT_SETTINGS.vocalPresetId).toBe('darkwave-lead')
  })

  it('clamps gain', () => {
    expect(clampGain(1)).toBe(1)
    expect(clampGain(9)).toBe(2)
    expect(clampGain(-1)).toBe(0)
    expect(clampGain(Number.NaN)).toBe(1)
  })
})

describe('feedback and latency honesty', () => {
  it('warns only while monitoring unmuted without headphones', () => {
    expect(feedbackRisk({ muted: false, headphones: false }, true)).toBe(true)
    expect(feedbackRisk({ muted: false, headphones: true }, true)).toBe(false)
    expect(feedbackRisk({ muted: true, headphones: false }, true)).toBe(false)
    expect(feedbackRisk({ muted: false, headphones: false }, false)).toBe(false)
  })

  it('estimates latency from reported values and admits when unknown', () => {
    expect(latencyEstimateMs({ outputLatency: 0.005, baseLatency: 0.0025 })).toBe(15)
    expect(latencyEstimateMs({})).toBeUndefined()
    expect(latencyEstimateMs({ outputLatency: 0, baseLatency: 0 })).toBeUndefined()
    expect(latencyVerdict(10)).toContain('≈10 ms')
    expect(latencyVerdict(undefined)).toContain('unknown')
    expect(latencyVerdict(60)).toContain('noticeable')
  })
})

describe('error wording', () => {
  it('maps getUserMedia failures to actionable sentences', () => {
    const denied = new Error('Permission denied'); denied.name = 'NotAllowedError'
    expect(inputErrorMessage(denied)).toContain('Allow mic access')
    const missing = new Error('no device'); missing.name = 'NotFoundError'
    expect(inputErrorMessage(missing)).toContain('Plug in your audio interface')
    const busy = new Error('in use'); busy.name = 'NotReadableError'
    expect(inputErrorMessage(busy)).toContain('another app')
    expect(inputErrorMessage(new Error('boom'))).toContain('boom')
  })
})

describe('persistence', () => {
  it('round-trips and sanitizes stored settings', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
    }
    saveInputSettings({ ...DEFAULT_INPUT_SETTINGS, kind: 'vocal', gain: 1.4, headphones: true }, storage)
    const loaded = loadInputSettings(storage)
    expect(loaded.kind).toBe('vocal')
    expect(loaded.gain).toBe(1.4)
    expect(loaded.headphones).toBe(true)
    store.set('riffmancer.live.input', JSON.stringify({ kind: 'kazoo', gain: 99, bassPresetId: 'nope' }))
    const sanitized = loadInputSettings(storage)
    expect(sanitized.kind).toBe('bass')
    expect(sanitized.gain).toBe(2)
    expect(sanitized.bassPresetId).toBe('bass-clean')
  })
})
