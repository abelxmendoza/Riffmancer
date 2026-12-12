import { describe, expect, it } from 'vitest'
import { MUTE_VOCALS, PICK_PRESETS } from '../assistant/studioBrain'
import { mixStems, removeVocalsQuick } from './analysis/vocalRemoval'
import { analyzeVoice } from './analysis/voice'
import { addVocalTrack, createProject } from './project'
import { pickPresets, presetFor, tuneForVoice } from './presetPick'
import { getVocalPreset } from './presets'

const rate = 16000
const tone = (hz: number, seconds: number, amp = 0.5, harmonics = 1) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => {
  let sum = 0
  for (let h = 1; h <= harmonics; h++) sum += Math.sin(2 * Math.PI * hz * h * (i / rate)) / h
  return amp * sum
})
const energy = (signal: Float32Array, from = 0) => signal.slice(from).reduce((sum, value) => sum + value * value, 0)

describe('quick vocal removal', () => {
  it('cancels the centered voice and keeps panned instruments and bass', () => {
    const voice = tone(440, 2)
    const guitar = tone(330, 2, 0.4)
    const bass = tone(60, 2, 0.4)
    const left = voice.map((v, i) => v + guitar[i] + bass[i])
    const right = voice.map((v, i) => v + 0.2 * guitar[i] + bass[i])
    const out = removeVocalsQuick({ sampleRate: rate, channels: [left, right] })
    expect(out.works).toBe(true)
    // Correlation with the voice should be near zero, with the guitar clearly present.
    const corr = (a: Float32Array, b: Float32Array) => a.reduce((sum, value, i) => sum + value * b[i], 0) / Math.sqrt(energy(a) * energy(b))
    expect(Math.abs(corr(out.channels[0], voice))).toBeLessThan(0.1)
    expect(corr(out.channels[0], guitar)).toBeGreaterThan(0.3)
    expect(Math.abs(corr(out.channels[0], bass))).toBeGreaterThan(0.2)
  })

  it('says when a song is mono', () => {
    const mono = tone(220, 1)
    expect(removeVocalsQuick({ sampleRate: rate, channels: [mono, mono] }).works).toBe(false)
    expect(removeVocalsQuick({ sampleRate: rate, channels: [mono] }).works).toBe(false)
  })

  it('mixes stems back together without clipping', () => {
    const loud = tone(100, 1, 0.9)
    const mixed = mixStems([{ sampleRate: rate, channels: [loud, loud] }, { sampleRate: rate, channels: [loud, loud] }])
    expect(Math.max(...mixed.channels[0].map(Math.abs))).toBeLessThanOrEqual(0.991)
  })
})

describe('hearing your voice', () => {
  it('finds a low voice and a high voice', () => {
    expect(analyzeVoice({ sampleRate: rate, channels: [tone(110, 3, 0.5, 4)] }).range).toBe('low')
    expect(analyzeVoice({ sampleRate: rate, channels: [tone(330, 3, 0.5, 4)] }).range).toBe('high')
  })

  it('notices bright S sounds', () => {
    const hiss = Float32Array.from({ length: rate * 2 }, (_, i) => (i % 2 ? 0.3 : -0.3) * Math.sin(i / 3))
    const voice = tone(200, 2, 0.4, 3).map((value, i) => value + hiss[i])
    expect(analyzeVoice({ sampleRate: rate, channels: [voice] }).sibilance).toBeGreaterThan(analyzeVoice({ sampleRate: rate, channels: [tone(200, 2, 0.4, 3)] }).sibilance)
  })
})

describe("Fret's preset pick", () => {
  const voice = { pitch: 120, range: 'low' as const, sibilance: 0.5, dynamics: 20, grit: 0.2, voiced: 10 }

  it('picks by genre, job and voice', () => {
    expect(presetFor('metal', { role: 'lead' }, { ...voice, grit: 0.8 }).id).toBe('metal-scream')
    expect(presetFor('metal', { role: 'scream' }, voice).id).toBe('metal-guttural')
    expect(presetFor('post-punk', { role: 'lead' }, { ...voice, range: 'high', pitch: 300 }).id).toBe('post-punk-shout')
    expect(presetFor('reggaeton', { role: 'ad-lib' }).id).toBe('reggaeton-throw')
  })

  it('tunes the chain to the voice', () => {
    const chain = getVocalPreset('post-punk-baritone').chain
    const tuned = tuneForVoice(chain, voice, false)
    expect(tuned.changes.deess).toBeGreaterThan(chain.deess)
    expect(tuned.changes.compRatio).toBeGreaterThan(chain.compRatio)
    expect(tuned.why.join(' ')).toMatch(/S’s|jumps|deep/)
  })

  it('plans every vocal track, adds a double and sets the master', () => {
    const project = createProject('post-punk')
    const plan = pickPresets(project, { voice })
    expect(plan.picks.length).toBe(project.tracks.filter((track) => track.kind === 'vocal').length)
    expect(plan.addDouble).toBe(true)
    expect(plan.masterId).toBe('master-post-punk')
    const withDouble = addVocalTrack(project, 'double')
    expect(pickPresets(withDouble).addDouble).toBe(false)
  })

  it('uses the copied singer sound on the lead', () => {
    const plan = pickPresets(createProject('punk'), { referencePresetId: 'telephone' })
    expect(plan.picks[0].presetId).toBe('telephone')
    expect(plan.picks[0].why[0]).toMatch(/original singer/)
  })
})

describe('Fret commands', () => {
  it('knows mute-the-vocals and pick-my-presets', () => {
    for (const text of ['mute the vocals', 'remove the vocals from this song', 'karaoke version', "mute the song's vocals"]) expect(MUTE_VOCALS.test(text), text).toBe(true)
    for (const text of ['pick my presets', 'what preset should i use?', 'choose the best effects for me', 'recommend a vocal chain']) expect(PICK_PRESETS.test(text), text).toBe(true)
    for (const text of ['record a take', 'make a punk song', 'turn the click off']) { expect(MUTE_VOCALS.test(text), text).toBe(false); expect(PICK_PRESETS.test(text), text).toBe(false) }
  })
})
