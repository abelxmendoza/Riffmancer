import { describe, expect, it } from 'vitest'
import { cutHit, detectPitch, findHits, guessVoice, planSampler } from './sampler'

const RATE = 44100
let seed = 7
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }

function make(seconds: number, fn: (t: number) => number) {
  const out = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < out.length; i++) out[i] = fn(i / RATE)
  return out
}
const kick = () => make(0.5, (t) => Math.sin(2 * Math.PI * (50 + 120 * Math.exp(-t * 30)) * t) * Math.exp(-t * 8))
const hat = () => make(0.08, (t) => { const n = noise(); return (n - 0.9 * (hat as unknown as { last?: number }).last!) * Math.exp(-t * 60) })
;(hat as unknown as { last: number }).last = 0
const snare = () => make(0.25, (t) => (0.6 * noise() + 0.5 * Math.sin(2 * Math.PI * 190 * t)) * Math.exp(-t * 18))
const tone = (midi: number) => { const f = 440 * 2 ** ((midi - 69) / 12); return make(1.2, (t) => (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t)) * Math.min(1, t * 200) * Math.exp(-t * 1.5)) }
function join(...parts: Float32Array[]) {
  const gap = new Float32Array(Math.round(0.15 * RATE))
  const all = parts.flatMap((part) => [part, gap])
  const out = new Float32Array(all.reduce((sum, part) => sum + part.length, 0) + RATE / 10)
  let at = RATE / 10
  for (const part of all) { out.set(part, at); at += part.length }
  return out
}

describe('sampler', () => {
  it('finds each hit in a loop', () => {
    expect(findHits(join(kick(), snare(), kick(), snare()), RATE)).toHaveLength(4)
  })

  it('guesses kick, snare and hats', () => {
    expect(guessVoice(cutHit(kick(), RATE, { start: 0, end: kick().length }), RATE)).toBe('kick')
    expect(guessVoice(snare(), RATE)).toBe('snare')
    const h = make(0.08, (t) => noise() * Math.exp(-t * 60))
    expect(['closedHat', 'openHat']).toContain(guessVoice(h, RATE))
  })

  it('hears the pitch of a note and none in a snare', () => {
    expect(detectPitch(tone(45), RATE)?.midi).toBe(45)
    expect(detectPitch(tone(64), RATE)?.midi).toBe(64)
    expect(detectPitch(snare(), RATE)).toBeUndefined()
  })

  it('plans a kit from a loop, an instrument from a note, a drum from one hit', () => {
    const loop = planSampler(join(kick(), snare(), kick(), snare()), RATE)
    expect(loop?.kind).toBe('kit')
    if (loop?.kind === 'kit') expect(loop.hits.map((hit) => hit.voice).sort()).toEqual(['kick', 'snare'])
    const note = planSampler(join(tone(52)), RATE)
    expect(note).toMatchObject({ kind: 'instrument', midi: 52 })
    expect(planSampler(join(snare()), RATE)).toMatchObject({ kind: 'drum', voice: 'snare' })
    expect(planSampler(join(kick(), snare()), RATE, 'clap')).toMatchObject({ kind: 'drum', voice: 'clap' })
  })
})

describe('sampler in the song', () => {
  it('accepts your own sounds as drum samples and instruments', async () => {
    const { validSample, songCredits, commercialOk } = await import('./samples')
    const mine = { source: 'mine', id: 1, name: 'desk knock', author: 'you', license: 'Yours', licenseUrl: '', page: '', url: 'mine:sabc12', duration: 0.3 }
    expect(validSample(mine)?.url).toBe('mine:sabc12')
    expect(validSample({ ...mine, url: 'https://evil.example/x.mp3' })).toBeUndefined()
    expect(songCredits({ snare: validSample(mine) })).toEqual([])
    expect(commercialOk('Yours')).toBe(true)
    const { applyEdits, emptySong } = await import('./edit')
    const base = applyEdits(emptySong(), [{ type: 'new_song', genre: 'post-punk' }]).song
    const drum = applyEdits(base, [{ type: 'set_sample', voice: 'snare', sample: validSample(mine) }])
    expect(drum.song.samples?.snare?.source).toBe('mine')
    const inst = applyEdits(base, [{ type: 'use_my_sound', part: 'lead', sample: 'mine:sabc12', root: 57, name: 'hum' }])
    expect(inst.song.sounds.lead).toMatchObject({ sample: 'mine:sabc12', sampleRoot: 57, name: 'hum' })
    expect(applyEdits(base, [{ type: 'use_my_sound', part: 'lead', sample: 'http://x', root: 57 }]).song).toBe(base)
  })

  it('Fret opens the sampler and moves the last sound', async () => {
    const { respondSong } = await import('../assistant/songBrain')
    expect(respondSong('open the sampler', undefined).sampler).toBe(true)
    expect(respondSong('slice my loop', undefined).sampler).toBe(true)
    expect(respondSong('make it the snare', undefined, { hasSound: true }).sampler).toBe('snare')
    expect(respondSong('put my sound on the bass', undefined, { hasSound: true }).sampler).toBe('bass')
    expect(respondSong('make it the snare', undefined).sampler).toBeUndefined()
  })
})
