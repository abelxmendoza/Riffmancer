import { describe, expect, it } from 'vitest'
import { respond, type EngineContext } from '../../assistant/engine'
import { addTakes, audioIdsIn, createProject, playableAudioId, setTakeTuned, setTrackTune, takesToTune } from '../project'
import { hzToMidi, trackPitch, yin } from './pitch'
import { correctionCurve, nearestNote, tuneAudio, tuneSignature } from './tune'

const RATE = 44100

/** A buzzy, voice-like tone (decaying harmonics) whose pitch can glide. */
function voice(hz: (t: number) => number, seconds = 1.5, rate = RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate))
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    phase += (2 * Math.PI * hz(i / rate)) / rate
    let sample = 0
    for (let h = 1; h <= 8; h++) sample += Math.sin(phase * h) / h
    out[i] = 0.3 * sample
  }
  return out
}

const medianPitch = (samples: Float32Array) => {
  const voiced = trackPitch(samples, RATE).frames.map((frame) => frame.hz).filter((hz) => hz > 0).sort((a, b) => a - b)
  return voiced[Math.floor(voiced.length / 2)]
}

describe('pitch tracking (YIN)', () => {
  it('finds the fundamental of a harmonic tone', () => {
    const tone = voice(() => 220, 0.2)
    expect(yin(tone, RATE, 0, 2048)).toBeCloseTo(220, 0)
    expect(medianPitch(voice(() => 329.63))).toBeGreaterThan(327)
    expect(medianPitch(voice(() => 329.63))).toBeLessThan(332)
  })
  it('calls silence unvoiced', () => {
    expect(trackPitch(new Float32Array(RATE), RATE).frames.every((frame) => frame.hz === 0)).toBe(true)
  })
})

describe('pitch correction', () => {
  it('snaps to the nearest note of the key', () => {
    expect(nearestNote(69.3)).toBe(69)
    expect(nearestNote(70.4, 9, 'minor')).toBe(71) // A minor has B (71), not B flat (70)
    expect(nearestNote(66.4, 9, 'minor')).toBe(67)
  })

  it('pulls a flat note into tune and keeps the length', () => {
    // A4 sung 40 cents flat.
    const flatHz = 440 * Math.pow(2, -0.4 / 12)
    const input = voice(() => flatHz)
    const result = tuneAudio([input], RATE, { amount: 'hard' })
    expect(result.channels[0].length).toBe(input.length)
    expect(Math.abs(hzToMidi(medianPitch(result.channels[0])) - 69)).toBeLessThan(0.1)
    expect(result.centsBefore).toBeGreaterThan(30)
    expect(result.centsAfter).toBeLessThan(15)
  })

  it('subtle moves it part of the way', () => {
    const flatHz = 440 * Math.pow(2, -0.4 / 12)
    const out = tuneAudio([voice(() => flatHz)], RATE, { amount: 'subtle' }).channels[0]
    const cents = (hzToMidi(medianPitch(out)) - 69) * 100
    expect(cents).toBeGreaterThan(-35)
    expect(cents).toBeLessThan(-5)
  })

  it('keeps the level about the same', () => {
    const input = voice(() => 430)
    const out = tuneAudio([input], RATE, { amount: 'natural' }).channels[0]
    const rms = (data: Float32Array) => Math.sqrt(data.slice(4410, -4410).reduce((sum, x) => sum + x * x, 0) / (data.length - 8820))
    expect(rms(out) / rms(input)).toBeGreaterThan(0.8)
    expect(rms(out) / rms(input)).toBeLessThan(1.25)
  })

  it('glides at the retune speed for natural, instantly for hard', () => {
    const track = { hop: 441, frames: Array.from({ length: 30 }, (_, i) => ({ at: i * 441, hz: 440 * Math.pow(2, 0.4 / 12) })) }
    const hard = correctionCurve(track, RATE, { amount: 'hard' })
    expect(hard[5]).toBeCloseTo(-0.4, 5)
    const natural = correctionCurve(track, RATE, { amount: 'natural' })
    expect(natural[0]).toBeCloseTo(-0.36, 2)
  })

  it('names settings for caching', () => {
    expect(tuneSignature({ amount: 'hard', root: 9, scale: 'minor' })).toBe('hard|9|minor')
    expect(tuneSignature({ amount: 'subtle' })).toBe('subtle|chromatic|')
  })
})

describe('Fret and the Studio tuning', () => {
  const beat = { ready: true, playing: false, genre: 'post-punk', bpm: 142, pattern: 'a', swing: 0, step: 0 } as unknown as EngineContext['beat']
  const studio = { ready: true, playing: false, recording: false, genre: 'post-punk', bpm: 142, tracks: 1 }
  const ask = (text: string, route: EngineContext['route'] = 'studio') => respond(text, { route, beat, studio })

  it('turns autotune on at the asked strength, or off', () => {
    expect(ask('autotune my vocals').studioActions).toEqual([{ type: 'tune', amount: 'natural' }])
    expect(ask('give me hard robotic autotune').studioActions).toEqual([{ type: 'tune', amount: 'hard' }])
    expect(ask('just a subtle pitch correction').studioActions).toEqual([{ type: 'tune', amount: 'subtle' }])
    expect(ask('turn autotune off').studioActions).toEqual([{ type: 'tune', amount: undefined }])
  })

  it('opens the Studio from another page', () => {
    const reply = ask('autotune my vocals', 'create')
    expect(reply.navigate).toBe('studio')
    expect(reply.studioActions?.[0]).toMatchObject({ type: 'tune' })
  })

  it('answers questions about it', () => {
    expect(ask('how does autotune work?').text).toMatch(/Subtle.*Natural.*Hard/)
  })
})

describe('tuned takes in the project', () => {
  it('plays the tuned copy only while it matches the track settings', () => {
    let project = createProject()
    const vocal = project.tracks.find((track) => track.kind === 'vocal')!
    project = addTakes(project, vocal.id, 0, [{ id: 't1', audioId: 'a1', duration: 2, name: 'Take 1', createdAt: 0 }])
    project = setTrackTune(project, vocal.id, { amount: 'natural', root: 9, scale: 'minor' })
    let track = project.tracks.find((candidate) => candidate.id === vocal.id)!
    expect(takesToTune(track).map((take) => take.id)).toEqual(['t1'])
    project = setTakeTuned(project, 't1', { audioId: 'a1-tuned', signature: tuneSignature({ amount: 'natural', root: 9, scale: 'minor' }) })
    track = project.tracks.find((candidate) => candidate.id === vocal.id)!
    const take = track.clips[0].takes[0]
    expect(playableAudioId(track, take)).toBe('a1-tuned')
    expect(takesToTune(track)).toEqual([])
    expect(audioIdsIn(project).has('a1-tuned')).toBe(true)
    project = setTrackTune(project, vocal.id, { amount: 'hard', root: 9, scale: 'minor' })
    track = project.tracks.find((candidate) => candidate.id === vocal.id)!
    expect(playableAudioId(track, take)).toBe('a1')
    expect(takesToTune(track)).toHaveLength(1)
    project = setTrackTune(project, vocal.id, undefined)
    track = project.tracks.find((candidate) => candidate.id === vocal.id)!
    expect(playableAudioId(track, track.clips[0].takes[0])).toBe('a1')
  })
})
