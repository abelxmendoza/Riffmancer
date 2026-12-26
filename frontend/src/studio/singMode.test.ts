import { describe, expect, it } from 'vitest'
import { linesToTime, timeLinesToVoice } from '../practice/voiceTiming'
import { NATURAL } from './presets'
import { addTakes, updateTrack, type StudioProject } from './project'
import { clearRegion, createSingProject, easeCopiedChain, micAdvice, mixParts, nudgeLine, sameParts, voiceTrack, songSeconds } from './singMode'
import { readSunoPage, stemKind, sunoIdFrom, sunoShareCode } from './sunoSong'
import { notesFromVoice, placeWords } from './voiceNotes'

const ID = '11111111-2222-4333-8444-555555555555'
const guide = { root: 2, scale: 'minor' as const, voice: 'low' as const, notes: false }
const session = () => createSingProject({ name: 'Song', genre: 'darkwave', bpm: 121, guide, band: { audioId: 'b', duration: 60 }, lead: { audioId: 'l', duration: 60 }, backing: { audioId: 'k', duration: 60 }, text: 'one\ntwo', times: [1, 5], timesEstimated: true })
const take = (id: string, duration: number) => ({ id, audioId: id, duration, name: id, createdAt: 0 })

describe('the length of your vocal file', () => {
  it('is Suno’s own, however long you sang', () => {
    const project = session()
    expect(songSeconds(project)).toBe(60)
    expect(songSeconds({ ...project, sing: { ...project.sing, guideId: undefined } })).toBe(60)
    expect(songSeconds({ ...project, sing: undefined })).toBeUndefined()
  })
})

describe('the saved song', () => {
  it('goes stale after a new take or a mix change, but not when the AI singer moves', () => {
    const project = session()
    const saved = mixParts(project)
    expect(sameParts(undefined, saved)).toBe(false)
    expect(sameParts(saved, mixParts({ ...project, name: 'Renamed' }))).toBe(true)
    expect(sameParts(saved, mixParts(updateTrack(project, project.sing!.guideId!, { volume: -20 })))).toBe(true)
    expect(sameParts(saved, mixParts(updateTrack(project, voiceTrack(project)!.id, { volume: -3 })))).toBe(false)
    expect(sameParts(saved, mixParts({ ...project, masterVolume: project.masterVolume - 1 }))).toBe(false)
  })
})

describe('Suno files', () => {
  it('sorts stems by name', () => {
    const kinds = ['0 Lead Vocals.wav', '1 Backing Vocals.wav', '2 Drums.wav', '8 Other.wav', 'Song - With Vocals.wav', 'Song - Instrumental.wav', 'Lyrics.txt', '__MACOSX/._x.wav', 'cover.png'].map(stemKind)
    expect(kinds).toEqual(['lead', 'backing', 'band', 'band', 'full', 'band', 'words', 'other', 'other'])
  })
  it('finds the song id in links and in downloads', () => {
    expect(sunoIdFrom(`https://suno.com/song/${ID}?sh=1`)).toBe(ID)
    expect(sunoIdFrom(`RIFF..made with suno; created=2026-12-23T04:45:56Z; id=${ID}`)).toBe(ID)
    expect(sunoIdFrom(`https://evil.example/song/${ID}`)).toBeUndefined()
    expect(sunoShareCode('https://suno.com/s/AbC123xyz')).toBe('AbC123xyz')
  })
  it('reads the title and words from a song page', () => {
    const page = '<title>Night Bus by someone | Suno</title><h3 class="x">Lyrics</h3></div><p class="y">[Verse]\nI couldn&#x27;t wait\n&lt;3 &amp; go</p>'
    expect(readSunoPage(page)).toEqual({ title: 'Night Bus', lyrics: "[Verse]\nI couldn't wait\n<3 & go" })
    expect(readSunoPage('<title>x</title>')).toBeUndefined()
  })
  it('reads past the first verse, which is all the page shows', () => {
    const whole = '[Intro – slow]\nThe bus is late.\n\n[Verse 1]\nI took the "night bus"\nto nowhere'
    const size = new TextEncoder().encode(whole).length.toString(16)
    const push = (text: string) => `<script>self.__next_f.push([1,${JSON.stringify(text)}])</script>`
    const page = `<title>Bus | Suno</title><h3>Lyrics</h3></div><p>[Intro – slow]\nThe bus is late.</p>${push(`9f:T${size},`)}${push(whole)}${push('40:["$","$L9e"]')}`
    expect(readSunoPage(page)?.lyrics).toBe(whole)
  })
})

describe('sing session', () => {
  it('has the band on, the guide audible, the backing off and your voice armed', () => {
    const project = session()
    expect(project.tracks.map((track) => [track.name, track.mute])).toEqual([['Band', false], ['AI singer (guide)', false], ['AI backing vocals', true], ['Lead vocal', false]])
    expect(voiceTrack(project)?.kind).toBe('vocal')
    expect(project.metronome).toBe(false)
  })
  it('replaces only the part you sing again', () => {
    let project: StudioProject = session()
    const id = voiceTrack(project)!.id
    project = addTakes(project, id, 0, [take('a', 30)])
    project = addTakes(clearRegion(project, id, 10, 14), id, 10, [take('b', 4)])
    expect(voiceTrack(project)!.clips.map((clip) => [clip.start, clip.offset, clip.length, clip.takes[0].id])).toEqual([[0, 0, 10, 'a'], [10, 0, undefined, 'b'], [14, 14, 16, 'a']])
  })
  it('keeps copied grit and reverb sensible when the copier was unsure', () => {
    const eased = easeCopiedChain({ chain: { ...NATURAL, drive: 0.5, driveMix: 0.65 }, traits: [] }, 'darkwave')
    expect(eased.drive).toBeLessThanOrEqual(0.18)
    expect(eased.reverbMix).toBeGreaterThan(NATURAL.reverbMix)
  })
  it('nudges a line without passing its neighbours', () => {
    expect(nudgeLine([1, 2, 3], 1, 5)).toEqual([1, 2.9, 3])
    expect(micAdvice(-15).tone).toBe('good')
    expect(micAdvice(-1).tone).toBe('hot')
  })
})

describe('reading the AI singer', () => {
  const RATE = 16000
  const sing = (parts: [from: number, to: number, midi: number][], seconds: number) => {
    const out = new Float32Array(seconds * RATE)
    for (const [from, to, midi] of parts) {
      const hz = 440 * 2 ** ((midi - 69) / 12)
      for (let i = Math.round(from * RATE); i < to * RATE; i++) for (let h = 1; h <= 8; h++) out[i] += (0.2 / h) * Math.sin((2 * Math.PI * hz * h * i) / RATE)
    }
    return out
  }
  it('finds the notes and where they fall', () => {
    const notes = notesFromVoice(sing([[1, 2, 57], [2.5, 3.5, 60], [4, 5, 55]], 6), RATE)
    expect(notes.map((note) => note[2] % 12)).toEqual([9, 0, 7])
    expect(notes[1][0]).toBeCloseTo(2.5, 0)
  })
  it('lines up lyrics with separated phrases', () => {
    const lines = linesToTime('[Verse]\nThe bus is late tonight\nThe rain keeps going\n\n[Chorus]\nAnother stop again')
    expect(lines.map((line) => line.breakBefore)).toEqual([2, 0, 2])
    const times = timeLinesToVoice(lines, sing([[2, 4, 57], [6, 8, 57], [12, 14, 57]], 16), RATE)!
    times.forEach((time, index) => expect(Math.abs(time - [2, 6, 12][index])).toBeLessThan(0.3))
  })
  it('spreads words across the sung notes', () => {
    const words = placeWords([{ text: 'one two' }], [1], [[1, 2, 60], [5, 6, 60]], 8)
    expect(words.map((word) => word.at)).toEqual([1, 5])
  })
})
