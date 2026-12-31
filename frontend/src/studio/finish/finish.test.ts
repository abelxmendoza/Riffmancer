import { describe, expect, it } from 'vitest'
import { lineWindows } from '../bestLines'
import { addTakes, addVocalTrack, audioIdsIn, clipsKey, createProject, finishFits, soundingClips, updateTrack } from '../project'
import { hearVoice, parseVocalAsk } from '../vocalCheck'
import type { VoiceNote } from '../voiceNotes'
import { soundPrints, warped, warpMap } from './align'
import { describeFinish, finishVocal, followSinger, melodyCurve, quietBetween, speedAt } from './finish'
import { sharpenPitch } from './overtones'
import { stretchVoice } from './wsola'

const RATE = 16000
const NOTES: VoiceNote[] = [[1, 1.6, 57], [1.65, 2.6, 60], [4, 4.7, 62], [4.75, 6, 59], [8, 9.4, 55]]
const windows = lineWindows([1, 4, 8], NOTES, 11)

/** A buzzy voice whose vowel changes with every note. `late` and `cents` say how it's off, `size` is the singer. */
function sing(how: { late?: number; cents?: number; size?: number; gains?: number[]; octave?: number } = {}): Float32Array<ArrayBuffer> {
  const out = new Float32Array(RATE * 11)
  NOTES.forEach(([from, to, midi], n) => {
    const hz = 440 * 2 ** ((midi + (how.octave ?? 0) * 12 + (how.cents ?? 0) / 100 - 69) / 12)
    const vowel = [[700, 1200], [300, 2300], [500, 900], [400, 1900], [650, 1700]][n].map((f) => f * (how.size ?? 1))
    const line = from < 3 ? 0 : from < 7 ? 1 : 2
    for (let h = 1; h * hz < 5000; h++) {
      const tone = vowel.reduce((sum, f) => sum + 1 / (1 + ((h * hz - f) / 150) ** 2), 0.03) * 0.12 * (how.gains?.[line] ?? 1)
      for (let i = Math.round((from + (how.late ?? 0)) * RATE); i < (to + (how.late ?? 0)) * RATE; i++) {
        const t = i / RATE - from - (how.late ?? 0)
        out[i] += tone * Math.min(1, t / 0.03, (to - from - t) / 0.03) * Math.sin(2 * Math.PI * h * hz * t)
      }
    }
  })
  let seed = 7
  return out.map((value) => { seed = (seed * 16807) % 2147483647; return value + (seed / 2147483647 - 0.5) * 0.0006 }) as Float32Array<ArrayBuffer>
}
const pieceOf = (samples: Float32Array, takeId = 'a', start = 0, length = 11) => ({ takeId, samples, start, offset: start, length })
const pitchOf = (samples: Float32Array, at: number) => hearVoice(samples, RATE).midi[Math.round(at / 0.02)]

describe('bending time', () => {
  it('leaves a recording alone when nothing moves', () => {
    const voice = sing()
    const same = stretchVoice(voice, RATE, [{ at: 0, from: 0 }])
    let worst = 0
    for (let i = 1000; i < voice.length - 1000; i++) worst = Math.max(worst, Math.abs(same[i] - voice[i]))
    expect(worst).toBeLessThan(0.001)
  })
  it('moves the moment without moving the note', () => {
    const late = stretchVoice(sing({ late: 0.2 }), RATE, [{ at: 0, from: 0 }, { at: 0.6, from: 0.8 }, { at: 11, from: 11.2 }])
    expect(pitchOf(late, 5.3)).toBeCloseTo(59, 0)
    expect(pitchOf(late, 2.2)).toBeCloseTo(60, 0)
  })
})

describe('lining up with the original singer', () => {
  const guide = soundPrints(sing(), RATE)
  it('finds how late someone else is on the same lines', () => {
    const map = warpMap(guide, soundPrints(sing({ late: 0.15, size: 1.12, octave: -1 }), RATE), windows, 11, 1)
    expect(map.lined).toBe(3)
    expect(map.before).toBeGreaterThan(0.09)
    expect(warped(map.points, 5.4)).toBeCloseTo(5.55, 1)
  })
  it('never runs backwards or bends too hard', () => {
    const { points } = warpMap(guide, soundPrints(sing({ late: -0.25 }), RATE), windows, 11, 1)
    for (let i = 1; i < points.length; i++) {
      const rate = (points[i].from - points[i - 1].from) / (points[i].at - points[i - 1].at)
      expect(rate).toBeGreaterThan(0.74)
      expect(rate).toBeLessThan(1.31)
    }
  })
  it('leaves silence alone', () => {
    expect(warpMap(guide, soundPrints(new Float32Array(RATE * 11), RATE), windows, 11, 1).lined).toBe(0)
  })
})

describe('tuning to the melody', () => {
  const tune = (samples: Float32Array<ArrayBuffer>) => {
    const { curve, judged } = melodyCurve(sharpenPitch(samples, RATE, hearVoice(samples, RATE).midi, 0.02), NOTES, 0.95, 2.4)
    return { samples: stretchVoice(samples, RATE, [{ at: 0, from: 0 }], samples.length, speedAt(curve)), judged }
  }
  it('moves a flat note most of the way, in the octave it was sung', () => {
    expect(Math.abs(pitchOf(tune(sing({ cents: -60, octave: -1 })).samples, 5.4) - 47)).toBeLessThan(0.2)
  })
  it('leaves a harmony where it is', () => {
    expect(tune(sing({ cents: 400 })).judged).toBe(0)
  })
  it('hears a few cents under grit', () => {
    const grit = sing({ cents: 30 }).map((value, i) => Math.tanh(value * 25) * 0.2 + Math.sin(i * i) * 0.02) as Float32Array<ArrayBuffer>
    const sharp = sharpenPitch(grit, RATE, new Float32Array(550).fill(59), 0.02)
    expect(sharp[270]).toBeCloseTo(59.3, 1)
  })
})

describe('finishing', () => {
  it('brings an uneven, late, flat take toward the original and says so', async () => {
    const stages: string[] = []
    const { samples, report } = await finishVocal({ pieces: [pieceOf(sing({ late: 0.12, cents: -50, gains: [1, 0.35, 1] }))], sampleRate: RATE, duration: 11, amount: 'tight', guide: sing(), notes: NOTES, windows }, async (text) => { stages.push(text) })
    expect(samples).toHaveLength(RATE * 11)
    expect(report.timing!.after).toBeLessThan(report.timing!.before * 0.5)
    expect(Math.abs(pitchOf(samples, 5.4) - 59)).toBeLessThan(0.25)
    expect(report.level).toBeGreaterThan(5)
    expect(stages.length).toBeGreaterThan(3)
    expect(describeFinish(report).some((line) => line.startsWith('Timing: from'))).toBe(true)
  })
  it('evens the tone of two takes', async () => {
    const dull = sing()
    for (let i = 1, last = 0; i < dull.length; i++) { last += 0.25 * (dull[i] - last); dull[i] = last }
    const { report } = await finishVocal({ pieces: [pieceOf(sing(), 'a', 0, 7.5), pieceOf(dull, 'b', 7.5, 3.5)], sampleRate: RATE, duration: 11, amount: 'medium' })
    expect(report.matched).toBe(1)
  })
  it('works without a guide, and never comes out distorted', async () => {
    const { samples } = await finishVocal({ pieces: [pieceOf(sing().map((value) => value * 12) as Float32Array)], sampleRate: RATE, duration: 11, amount: 'light', windows })
    expect(samples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)).toBeLessThanOrEqual(0.971)
  })
})

describe('playing the finished vocal', () => {
  it('plays instead of the takes, until the lines change', () => {
    let project = addVocalTrack(createProject('post-punk'), 'lead')
    const id = project.tracks.at(-1)!.id
    project = addTakes(project, id, 2, [{ id: 't', audioId: 'raw', duration: 5, name: 'Take 1', createdAt: 1 }])
    const track = () => project.tracks.find((other) => other.id === id)!
    project = updateTrack(project, id, { finish: { audioId: 'done', duration: 9, amount: 'medium', on: true, key: clipsKey(track().clips), said: [] } })
    expect(soundingClips(track())[0]).toMatchObject({ start: 0, takes: [{ audioId: 'done' }] })
    expect([...audioIdsIn(project)]).toEqual(expect.arrayContaining(['raw', 'done']))
    expect(clipsKey(track().clips.map((clip) => ({ ...clip, fadeOut: 0.5 })))).not.toBe(clipsKey(track().clips))
    project = updateTrack(project, id, { finish: { ...track().finish!, on: false } })
    expect(soundingClips(track())).toBe(track().clips)
    project = updateTrack(project, id, { finish: { ...track().finish!, on: true }, clips: track().clips.map((clip) => ({ ...clip, start: 3 })) })
    expect(finishFits(track())).toBe(false)
    expect(soundingClips(track())).toBe(track().clips)
  })
  it.each([['finish my vocal', { kind: 'finish' }], ['polish my vocals lightly', { kind: 'finish', amount: 'light' }], ['make my takes fit together', { kind: 'finish' }], ['finish my vocals, tight', { kind: 'finish', amount: 'tight' }]])('%s', (text, ask) => expect(parseVocalAsk(text)).toEqual(ask))
})

describe('like the AI singer', () => {
  it('follows the singer’s pitch where the notes don’t reach, in your octave, and leaves the rest', () => {
    const curve = new Float32Array(20)
    curve[0] = 0.5
    const sung = new Float32Array(20).fill(60)
    const singer = new Float32Array(20).fill(73) // an octave and a semitone up: one semitone in your octave
    singer.fill(NaN, 15)
    const filled = followSinger(curve, sung, singer, 1, 3)
    expect(filled).toBeGreaterThan(8)
    expect(curve[0]).toBe(0.5)
    expect(curve[8]).toBeCloseTo(1, 1)
    expect(curve[19]).toBe(0)
  })
  it('never moves a note further than the limit', () => {
    const curve = new Float32Array(10)
    followSinger(curve, new Float32Array(10).fill(60), new Float32Array(10).fill(65), 1, 3)
    expect([...curve].every((value) => value === 0)).toBe(true)
  })
  it('turns down quiet gaps where the singer is silent, but not your loud singing', () => {
    const rate = 1000
    const frames = 100 // STEP 0.02 s → 2 s
    const voice = new Float32Array(rate * 2).fill(0.05)
    const mine = new Float32Array(frames).fill(0.5)
    const singer = new Float32Array(frames).fill(0.5)
    mine.fill(0.01, 40, 60); singer.fill(0, 40, 60) // a breath while the singer rests
    singer.fill(0, 70, 90) // you sang loud where the singer rests: kept
    const { samples, seconds } = quietBetween(voice, rate, mine, singer)
    expect(seconds).toBeCloseTo(0.36, 2)
    expect(samples[1000]).toBeLessThan(0.05 * 0.2)
    expect(samples[1600]).toBeCloseTo(0.05, 3)
    expect(samples[200]).toBeCloseTo(0.05, 3)
  })
})
