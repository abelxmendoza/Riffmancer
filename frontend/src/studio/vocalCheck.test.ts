import { describe, expect, it } from 'vitest'
import { NATURAL } from './presets'
import { boostFor, checkVocal, describeReport, fixesLeft, parseProductionAsk, parseVocalAsk, soundChange } from './vocalCheck'
import type { VoiceNote } from './voiceNotes'

const RATE = 16000
const MELODY: VoiceNote[] = [[0.5, 1.1, 57], [1.2, 1.6, 60], [1.7, 2.6, 55], [3.6, 4.0, 62], [4.1, 5.2, 59]]

/** A plain sung tone with harmonics that follows the melody, off by as much as asked. */
function sing({ late = 0, cents = 0, noise = 0.0003, gain = 0.3 } = {}): Float32Array {
  const out = new Float32Array(RATE * 6)
  let seed = 7
  for (const [from, to, midi] of MELODY) {
    const hz = 440 * 2 ** ((midi + cents / 100 - 69) / 12)
    for (let i = Math.max(0, Math.round((from + late) * RATE)); i < Math.min(out.length, Math.round((to + late) * RATE)); i++) {
      for (let h = 1; h <= 8; h++) out[i] += (gain * Math.sin((2 * Math.PI * hz * h * i) / RATE)) / (h * 1.5)
    }
  }
  return out.map((value) => { seed = (seed * 16807) % 2147483647; return Math.max(-1, Math.min(1, value + ((seed / 2147483647) * 2 - 1) * noise)) })
}
const check = (options?: Parameters<typeof sing>[0]) => checkVocal({ samples: sing(options), sampleRate: RATE, start: 0, notes: MELODY, lineTimes: [0.5, 3.6] })

describe('checkVocal', () => {
  it('leaves a good take alone', () => {
    const report = check()
    expect(report.fixes).toEqual([])
    expect(describeReport(report).text).toMatch(/keeper/)
  })
  it('hears how late or early it is', () => {
    expect(check({ late: 0.12 }).late).toBeCloseTo(0.12, 1)
    expect(check({ late: -0.1 }).late).toBeCloseTo(-0.1, 1)
    expect(check({ late: 0.12 }).fixes).toContain('timing')
  })
  it('hears flat singing', () => {
    const report = check({ cents: -65 })
    expect(report.lean).toBeLessThan(-0.4)
    expect(report.fixes).toContain('tune')
  })
  it('hears the room between lines', () => {
    expect(check({ noise: 0.03 }).fixes).toContain('noise')
  })
  it('hears distortion, and says it cannot undo it', () => {
    const report = check({ gain: 2 })
    expect(report.clips).toBeGreaterThan(0)
    expect(describeReport(report).list[0]).toMatch(/can't undo/)
  })
  it('does not make the same fix twice', () => {
    const report = check({ gain: 0.03, noise: 0.003 })
    expect(report.fixes).toEqual(expect.arrayContaining(['quiet', 'noise']))
    const track = { chain: { ...NATURAL, gate: false }, volume: 0 }
    expect(fixesLeft(report, track)).toEqual(report.fixes)
    const boost = boostFor(report, 0)
    const after = { chain: track.chain, volume: boost, tune: {} }
    expect(fixesLeft(report, after, true)).not.toContain('noise')
    expect(boostFor(report, boost)).toBeLessThanOrEqual(boost)
    expect(boostFor(report, -9 - report.peakDb)).toBe(0)
  })
  it('calls timing and pitch estimates', () => {
    const { list } = describeReport(check())
    expect(list.filter((item) => /^(Timing|Pitch) \(estimate\)/.test(item))).toHaveLength(2)
  })
  it('says when the mic gave it nothing', () => {
    const report = checkVocal({ samples: new Float32Array(RATE * 3), sampleRate: RATE, start: 0, notes: MELODY })
    expect(report.silent).toBe(true)
    expect(describeReport(report).text).toMatch(/48V/)
  })
  it('does not judge pitch or timing against a melody it does not match', () => {
    const report = checkVocal({ samples: sing(), sampleRate: RATE, start: 0, notes: MELODY.map(([from, to], index) => [from, to, [51, 66, 61, 56, 65][index]]) })
    expect(report.fixes).not.toContain('timing')
    expect(report.inTune).toBeUndefined()
  })
})

describe('parseVocalAsk', () => {
  it('recognizes combined cleanup and guide effects as a single finish request', () => {
    const ask = 'fret can ypu clean up my takes and give them the effects of the ai singer'
    expect(parseProductionAsk(ask)).toEqual({ kind: 'produce' })
    expect(parseVocalAsk(ask)).toEqual({ kind: 'produce' })
    expect(parseProductionAsk('How do I clean up my takes and copy the AI singer?')).toBeUndefined()
    expect(parseProductionAsk('Clean up my takes')).toBeUndefined()
  })
  it.each([
    ['how did that sound?', { kind: 'listen' }],
    ['Listen to my take', { kind: 'listen' }],
    ['clean up my vocals', { kind: 'fix', fix: 'all' }],
    ['Fix my timing', { kind: 'fix', fix: 'timing' }],
    ['Tune my vocals', undefined],
    ['fix my pitch', { kind: 'fix', fix: 'tune' }],
    ['remove the background noise', { kind: 'fix', fix: 'noise' }],
    ['less reverb', { kind: 'sound', what: 'reverb', up: false }],
    ['no reverb', { kind: 'sound', what: 'reverb', up: false, off: true }],
    ['more grit', { kind: 'sound', what: 'grit', up: true }],
    ['Turn me up', { kind: 'sound', what: 'level', up: true }],
    ['undo', { kind: 'undo' }],
    ['match the original singer', { kind: 'match' }],
    ['can you mimic the original vocal effects', { kind: 'match' }],
    ['make me sound like the AI', { kind: 'match' }],
    ['match my vocal effects to the AI guide', { kind: 'finish', amount: 'singer' }],
    ['make my takes sound like the AI singer', { kind: 'finish', amount: 'singer' }],
    ['copy the AI singer\'s effects onto my vocal', { kind: 'finish', amount: 'singer' }],
    ['use the guide vocal\'s reverb on me', { kind: 'finish', amount: 'singer' }],
    ['can you make my vocals sound like the AI singer?', { kind: 'finish', amount: 'singer' }],
    ['match my takes to the ai singers effects', { kind: 'finish', amount: 'singer' }],
    ['go back to my original vocal', { kind: 'original' }],
    ['undo all the fixes', { kind: 'original' }],
    ['the finish sucks, give me back my original', { kind: 'original' }],
    ['turn off the finished version', { kind: 'original' }],
    ['play it how I sang it', { kind: 'original' }],
    ['go back to the original singer sound', { kind: 'undo' }],
    ['how do I fix latency?', undefined],
    ['play', undefined],
  ])('%s', (text, ask) => {
    if (ask) expect(parseVocalAsk(text)).toMatchObject(ask)
    else expect(parseVocalAsk(text)).toBeUndefined()
  })
  it('moves the sound a step, or all the way off', () => {
    const chain = { ...NATURAL, reverbMix: 0.3 }
    expect(soundChange(chain, { kind: 'sound', what: 'reverb', up: false }).reverbMix).toBeCloseTo(0.18)
    expect(soundChange(chain, { kind: 'sound', what: 'reverb', up: false, off: true }).reverbMix).toBe(0)
  })
})
