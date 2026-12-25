import { describe, expect, it, vi } from 'vitest'
import { listen, loudness, truePeak } from './listen'
import { checkMix, mixKind, studioMessage, trackName, type MixKind } from './mixCheck'
import { gather, tracksFrom, type TrackSource } from './tracks'

const RATE = 48000, SECONDS = 24
type Sides = [Float32Array, Float32Array]
const make = (wave: (t: number) => number, right = wave): Sides => [Float32Array.from({ length: RATE * SECONDS }, (_, i) => wave(i / RATE)), Float32Array.from({ length: RATE * SECONDS }, (_, i) => right(i / RATE))]
const sin = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t)
/** Sings three seconds in every four. */
const singing = (t: number) => (t % 4 < 3 ? 0.12 * (sin(220, t) + 0.6 * sin(660, t) + 0.5 * sin(1500, t) + 0.4 * sin(2600, t)) : 0)
const guitar = (t: number) => 0.05 * (sin(196, t) + sin(392, t) + 0.3 * sin(1200, t))
const bassLine = (t: number) => 0.12 * sin(98, t) * (t % 1 > 0.5 ? 1 : 0)
const kick = (t: number) => 0.4 * sin(55, t) * Math.exp(-(t % 1) * 14)

const VOICE = make(singing), GUITAR = make(guitar), BASS = make(bassLine), DRUMS = make(kick)
const check = (set: [string, MixKind, Sides][]) => {
  const sung = set.some(([, kind]) => kind === 'mine')
  const sum = make(() => 0)
  for (const [, kind, sides] of set) if (!(sung && kind === 'lead')) sides.forEach((side, s) => side.forEach((value, i) => { sum[s][i] += value }))
  const peak = Math.max(...sum.map((side) => side.reduce((top, value) => Math.max(top, Math.abs(value)), 0)))
  return checkMix(set.map(([name, kind, [left, right]]) => ({ name, kind, print: listen(left, right, RATE) })), peak)
}
const song = (voice: Sides, rest: Partial<Record<'guitar' | 'bass' | 'drums', Sides>> = {}) => check([['My vocal', 'mine', voice], ['Lead Vocals', 'lead', VOICE], ['Guitar', 'part', rest.guitar ?? GUITAR], ['Bass', 'bass', rest.bass ?? BASS], ['Drums', 'drums', rest.drums ?? DRUMS]])
const ids = (report: ReturnType<typeof check>) => report.findings.map((finding) => finding.id)

describe('listening', () => {
  it('measures loudness the way the standard does', () => {
    const tone = make((t) => sin(997, t))
    // A full-scale 997 Hz tone on one side is defined as -3.01 LKFS; on both it's 3 dB more.
    expect(loudness(listen(tone[0], new Float32Array(tone[0].length), RATE))).toBeCloseTo(-3.01, 1)
    expect(loudness(listen(tone[0], tone[0], RATE))).toBeCloseTo(0, 1)
    expect(loudness(listen(new Float32Array(RATE), new Float32Array(RATE), RATE))).toBeUndefined()
  })
  it('finds peaks between the samples', () => {
    // At a quarter of the rate, 45 degrees off, every sample misses the top.
    const wave = Float32Array.from({ length: 4800 }, (_, i) => 0.9 * Math.sin((Math.PI / 2) * i + Math.PI / 4))
    expect(truePeak(wave, 0.9 * Math.SQRT1_2)).toBeCloseTo(0.9, 1)
  })
})

describe('checking a mix', { timeout: 60_000 }, () => {
  it('leaves a good one alone', () => {
    expect(ids(song(VOICE))).toEqual([])
    expect(studioMessage([])).toBe('')
  })
  it('hears a voice that is too quiet or too loud', () => {
    const quiet = song(make((t) => singing(t) * 0.5))
    expect(quiet.findings[0]).toMatchObject({ id: 'voice-level', level: 'fix', title: 'My vocal is too quiet' })
    expect(quiet.findings[0].ask).toContain('up by about 6 dB')
    expect(song(make((t) => singing(t) * 1.8)).findings[0].title).toBe('My vocal is too loud')
  })
  it('doesn’t call it quiet for singing only some of the song', () => {
    expect(ids(song(make((t) => (t < 12 ? singing(t) : 0))))).toEqual([])
  })
  it('says where the voice drops', () => {
    const report = song(make((t) => singing(t) * (t > 16 && t < 20 ? 0.4 : 1)))
    expect(ids(report)).toEqual(['voice-dips'])
    expect(report.findings[0].why).toContain('0:16 to 0:20')
  })
  it('hears rumble, clipping, sharp S sounds and a covered voice', () => {
    expect(ids(song(make((t) => singing(t) + 0.05 * sin(45, t))))).toContain('rumble')
    const clipped = song(make((t) => Math.max(-0.6, Math.min(0.6, singing(t) * 8))))
    expect(clipped.findings.find((finding) => finding.id.startsWith('clipped'))?.ask).toBeUndefined()
    expect(ids(song(make((t) => singing(t) + (t % 0.5 < 0.08 && t % 4 < 3 ? 0.5 * sin(7300, t) : 0))))).toContain('sharp')
    expect(ids(song(VOICE, { guitar: make((t) => guitar(t) + 0.2 * sin(1800, t)) }))).toContain('covers-Guitar')
  })
  it('hears trouble in the low end and tracks that are too hot together', () => {
    expect(ids(song(VOICE, { bass: make(bassLine, (t) => -bassLine(t)) }))).toContain('wide-Bass')
    expect(ids(song(VOICE, { bass: make((t) => 0.3 * sin(60, t)) }))).toContain('kick-bass')
    expect(ids(song(VOICE, { drums: make((t) => kick(t) * 3.5) })).at(-1)).toBe('too-hot')
  })
  it('works without your voice, and without any voice', () => {
    expect(ids(check([['Lead Vocals', 'lead', make((t) => singing(t) * 0.12)], ['Guitar', 'part', GUITAR]]))).toContain('voice-level')
    expect(ids(check([['Guitar', 'part', GUITAR], ['Bass', 'bass', BASS]]))).toEqual([])
  })
  it('doesn’t mistake a deep kick for a distorted one', () => {
    expect(ids(song(VOICE, { drums: make((t) => kick(t) * 2) })).some((id) => id.startsWith('clipped'))).toBe(false)
  })
  it('writes one careful message with only what was picked', () => {
    const { findings } = song(make((t) => singing(t) * 0.5), { drums: make((t) => kick(t) * 3.5) })
    const all = studioMessage(findings), one = studioMessage(findings.slice(0, 1))
    expect(all).toMatch(/1\. Turn the "My vocal" track up[\s\S]*2\. Turn every track down/)
    for (const text of [all, one]) { expect(text).toContain('Don’t generate any new audio'); expect(text).toContain('don’t move, stretch or delete') }
    expect(one).not.toContain('every track')
  })
})

describe('finding the tracks', () => {
  it('knows them by name', () => {
    const names: [string, MixKind | undefined][] = [['0 Lead Vocals.wav', 'lead'], ['1 Backing Vocals.wav', 'backing'], ['2 Drums.wav', 'drums'], ['3 Bass.wav', 'bass'], ['4 Guitar.wav', 'part'], ['night-bus-my-vocal.wav', 'mine'], ['Night Bus Instrumental.mp3', 'band'], ['Night Bus - With Vocals.wav', undefined], ['words.txt', undefined], ['__MACOSX/._2 Drums.wav', undefined]]
    for (const [name, kind] of names) expect(mixKind(name), name).toBe(kind)
    expect(trackName('Song Stems/0 Lead Vocals.wav')).toBe('Lead Vocals')
  })
  it('reads loose files only when their turn comes', async () => {
    const decode = vi.fn(async () => ({}) as AudioBuffer)
    const found = await tracksFrom([new File(['x'], '2 Drums.wav'), new File(['x'], 'cover.png')], decode)
    expect(found.map((track) => track.name)).toEqual(['Drums'])
    expect(decode).not.toHaveBeenCalled()
  })
  it('puts stems and the open song together', () => {
    const track = (kind: MixKind, name = kind): TrackSource => ({ kind, name, read: async () => ({}) as AudioBuffer })
    const open = [track('mine'), track('lead'), track('backing'), track('band')]
    const kinds = (files: TrackSource[], from = open) => gather(files, from).map((item) => item.kind)
    expect(kinds([])).toEqual(['mine', 'lead', 'backing', 'band'])
    expect(kinds([track('lead'), track('drums'), track('band')])).toEqual(['lead', 'drums', 'mine', 'backing'])
    expect(kinds([track('mine')])).toEqual(['mine', 'lead', 'backing', 'band'])
  })
})
