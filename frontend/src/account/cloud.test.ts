import { describe, expect, it } from 'vitest'
import { plan } from './cloud'
import { packAudio, unpackAudio } from './audioFile'
import { emptySong } from '../song/edit'
import { listSavedSongs, mergeSavedSongs, readSongFile, saveSong, songFile } from '../song/savedSongs'

const memory = () => { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } } }

describe('account sync plan', () => {
  it('sends what is new or newer here and fetches what is new or newer there', () => {
    const { up, down } = plan(
      [{ kind: 'song', id: 'a', at: 5 }, { kind: 'song', id: 'b', at: 9 }, { kind: 'studio', id: 'c', at: 1 }],
      [{ kind: 'song', id: 'b', at: 7 }, { kind: 'studio', id: 'c', at: 3 }, { kind: 'studio', id: 'd', at: 2 }],
      {},
    )
    expect(up.map((item) => item.id)).toEqual(['a', 'b'])
    expect(down.map((item) => item.id)).toEqual(['c', 'd'])
  })
  it('does not send back a song deleted on another device', () => {
    const { up } = plan([{ kind: 'song', id: 'gone', at: 5 }], [], { 'song:gone': 5 })
    expect(up).toEqual([])
  })
  it('matches songs and Studio songs separately', () => {
    const { up, down } = plan([{ kind: 'song', id: 'x', at: 5 }], [{ kind: 'studio', id: 'x', at: 5 }], {})
    expect(up).toHaveLength(1)
    expect(down).toHaveLength(1)
  })
})

describe('recordings as files', () => {
  it('keeps every sample of a take', async () => {
    const channels = [new Float32Array([0, 0.5, -0.25, 1]), new Float32Array([1, -1, 0.125, 0])]
    const back = await unpackAudio(packAudio({ kind: 'pcm', sampleRate: 48000, channels }).blob)
    expect(back.kind).toBe('pcm')
    if (back.kind !== 'pcm') return
    expect(back.sampleRate).toBe(48000)
    expect(back.channels.map((channel) => [...channel])).toEqual(channels.map((channel) => [...channel]))
  })
  it('passes imported files through as they are', async () => {
    const blob = new Blob(['ID3 not really an mp3'], { type: 'audio/mpeg' })
    const file = packAudio({ kind: 'file', name: 'beat.mp3', blob })
    expect(file.name).toBe('beat.mp3')
    const back = await unpackAudio(file.blob, file.name)
    expect(back).toMatchObject({ kind: 'file', name: 'beat.mp3' })
  })
})

describe('songs from your account', () => {
  it('adds new ones and keeps whichever copy was saved last', () => {
    const storage = memory()
    const { saved } = saveSong({ ...song('Grave Dirt') }, storage, 100)
    expect(mergeSavedSongs([{ ...saved, savedAt: 50, song: song('Older copy') }, { id: 'other', savedAt: 70, song: song('From my phone') }], storage)).toBe(1)
    expect(listSavedSongs(storage).map((item) => item.song.title)).toEqual(['Grave Dirt', 'From my phone'])
    mergeSavedSongs([{ ...saved, savedAt: 200, song: song('Renamed later') }], storage)
    expect(listSavedSongs(storage)[0].song.title).toBe('Renamed later')
  })
})

function song(title: string) { return { ...emptySong(), title } }

describe('song files', () => {
  it('a Create song comes back from its file the same', async () => {
    const saved = { id: 'song-1', savedAt: 42, song: song('Bone Choir') }
    expect(readSongFile(await songFile(saved).text())).toEqual(saved)
    expect(() => readSongFile('{"type":"something-else"}')).toThrow('isn’t a Riffmancer song file')
    expect(() => readSongFile('not json')).toThrow()
  })
})
