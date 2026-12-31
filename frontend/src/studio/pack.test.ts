import audioBufferToWav from 'audiobuffer-to-wav'
import { unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { addInstrumentalTrack, createProject, type StudioProject } from './project'
import { openSongFile, openSources, placeSong, songFile, sortForSuno, sunoPack } from './pack'
import { cleanTitle, isSignedSong, readSignature, signedName, signWav, wavFormat } from './signature'
import { mixKind } from '../mix/mixCheck'
import { stemKind } from './sunoSong'
import type { StoredAudio } from './storage'

const wav = (seconds = 1, rate = 48000) => { const data = Float32Array.from({ length: seconds * rate }, (_, i) => Math.sin(i / 9)); return audioBufferToWav({ numberOfChannels: 1, sampleRate: rate, length: data.length, getChannelData: () => data } as unknown as AudioBuffer) }
const quiet = () => undefined
const song = (name = 'Niebla'): StudioProject => addInstrumentalTrack({ ...createProject('darkwave'), name }, 'Band', 'audio-1', 1)

describe('the signature', () => {
  it('names files so they never pass for Suno’s', () => {
    expect(signedName('Niebla', 'song')).toBe('Niebla (Riffmancer).wav')
    expect(signedName('Niebla (Riffmancer)', 'my-vocal')).toBe('Niebla (Riffmancer) - My Vocal.wav')
    expect(cleanTitle('  ../AC/DC: "live"? ')).toBe('AC DC live')
    expect(cleanTitle('...')).toBe('My song')
    expect(cleanTitle('Corazón 夜')).toBe('Corazón 夜')
  })
  it('is known again by name, by the mix check and by song setup', () => {
    expect(isSignedSong('Niebla (Riffmancer) (1).wav')).toBe(true)
    expect(isSignedSong(signedName('Niebla', 'my-vocal'))).toBe(false)
    expect(mixKind(signedName('Original Sin', 'my-vocal'))).toBe('mine')
    expect(mixKind(signedName('Bass Drum', 'song'))).toBeUndefined()
    expect(stemKind(signedName('Niebla', 'my-vocal'))).toBe('other')
    expect(stemKind(signedName('Niebla', 'song'))).toBe('full')
  })
  it('sits inside the WAV without touching the sound', async () => {
    const before = wav(), after = signWav(before, { title: 'Niebla', made: 'my-vocal' })
    expect(new Uint8Array(after.slice(8, before.byteLength))).toEqual(new Uint8Array(before).slice(8))
    expect(new DataView(after.buffer).getUint32(4, true)).toBe(after.length - 8)
    expect(await readSignature(new Blob([after]))).toBe('my-vocal')
    expect(await readSignature(new Blob([before]))).toBeUndefined()
    expect(await wavFormat(new Blob([after]))).toEqual({ rate: 48000, seconds: 1 })
  })
})

describe('going back to Suno', () => {
  const zip = () => new File([zipSync({ '0 Lead Vocals.wav': new Uint8Array(wav(2)), '1 Backing Vocals.wav': new Uint8Array(wav(2)), '2 Drums.wav': new Uint8Array(wav(2)), '__MACOSX/._x': new Uint8Array(1) }) as Uint8Array<ArrayBuffer>], 'Niebla Stems.zip')
  it('packs your voice with Suno’s stems untouched, and sets the AI singer aside', async () => {
    let like: unknown
    const entries = await openSources([zip(), new File([wav()], 'Niebla - With Vocals.wav')])
    const pack = await sunoPack('Niebla', entries, async (match) => { like = match; return new Blob([wav(2)]) }, quiet)
    const files = unzipSync(new Uint8Array(await pack.arrayBuffer()))
    expect(Object.keys(files).sort()).toEqual(['1 Backing Vocals.wav', '2 Drums.wav', 'AI singer (leave out)/0 Lead Vocals.wav', 'My Vocal (Riffmancer).wav', 'Read me first.txt'])
    expect(files['2 Drums.wav']).toEqual(new Uint8Array(wav(2)))
    // Same length and rate as the stems, so Studio has nothing to stretch.
    expect(like).toEqual({ rate: 48000, seconds: 2 })
  })
  it('tells people to add only the vocal in Suno Studio', async () => {
    const pack = await sunoPack('Niebla', await openSources([zip()]), async () => new Blob([wav(2)]), quiet)
    const note = new TextDecoder().decode(unzipSync(new Uint8Array(await pack.arrayBuffer()))['Read me first.txt'])
    expect(note).toContain('add only your vocal')
    expect(note).toContain('6. Line up the left edge of every clip')
  })
  it('says so when there are no stems', async () => {
    expect(sortForSuno(await openSources([new File([wav()], 'Niebla - With Vocals.wav')])).stems).toEqual([])
    await expect(sunoPack('Niebla', [], async () => new Blob(), quiet)).rejects.toThrow('stems')
  })
})

describe('the song file', () => {
  it('brings back the song, its audio and Suno’s files exactly', async () => {
    const pcm: StoredAudio = { kind: 'pcm', sampleRate: 48000, channels: [Float32Array.of(0.1, -0.2, 0.3), Float32Array.of(1, 2, 3)] }
    const saved = await songFile({ ...song(), latencyMs: 37 }, async () => pcm, [new File(['stems'], 'Niebla Stems.zip')], quiet)
    const opened = await openSongFile(new File([saved], 'Niebla.riffmancer'))
    expect(opened.project).toMatchObject({ name: 'Niebla', latencyMs: 37 })
    expect(opened.audio[0].read()).toEqual(pcm)
    expect([opened.sources[0].name, await opened.sources[0].text()]).toEqual(['Niebla Stems.zip', 'stems'])
  })
  it('explains a file that isn’t one', async () => {
    await expect(openSongFile(new File(['no'], 'x.riffmancer'))).rejects.toThrow('isn’t a Riffmancer song')
    await expect(openSongFile(new File([zipSync({ a: new Uint8Array(1) }) as Uint8Array<ArrayBuffer>], 'x.riffmancer'))).rejects.toThrow('isn’t a Riffmancer song')
  })
  it('never replaces a song that’s already here', () => {
    const here = song()
    const copy = placeSong(here, [here])
    expect(copy.id).not.toBe(here.id)
    expect(copy.name).toBe('Niebla (copy)')
    expect(placeSong(here, [here, copy]).name).toBe('Niebla (copy 2)')
    expect(placeSong(here, []).id).toBe(here.id)
  })
})
