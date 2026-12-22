import { describe, expect, it } from 'vitest'
import { generateSong } from './generate'
import { loadHistory } from './history'
import { isSaved, listSavedSongs, openSavedSong, removeSavedSong, SAVE_SONG, saveSong } from './savedSongs'

function memory(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
    clear: () => data.clear(),
    key: () => null,
    get length() { return data.size },
  }
}

describe('saved songs', () => {
  it('saves, lists newest first, and updates a song saved under the same name', () => {
    const store = memory()
    const first = generateSong('post-punk', { title: 'Night Bus' })
    const second = generateSong('punk', { title: 'Fast Lane' })
    saveSong(first, store, 1)
    saveSong(second, store, 2)
    expect(listSavedSongs(store).map((item) => item.song.title)).toEqual(['Fast Lane', 'Night Bus'])
    const changed = { ...first, bpm: first.bpm + 10 }
    const { updated } = saveSong({ ...changed, title: 'night bus ' }, store, 3)
    expect(updated).toBe(true)
    expect(listSavedSongs(store)).toHaveLength(2)
    expect(listSavedSongs(store)[0].song.bpm).toBe(first.bpm + 10)
  })

  it('knows when the song on screen is already saved', () => {
    const store = memory()
    const song = generateSong('post-punk', { title: 'Night Bus' })
    expect(isSaved(song, listSavedSongs(store))).toBe(false)
    saveSong(song, store)
    expect(isSaved(song, listSavedSongs(store))).toBe(true)
    expect(isSaved({ ...song, bpm: song.bpm + 1 }, listSavedSongs(store))).toBe(false)
  })

  it('removes a song and ignores junk in storage', () => {
    const store = memory()
    const { saved } = saveSong(generateSong('punk', { title: 'A' }), store)
    removeSavedSong(saved.id, store)
    expect(listSavedSongs(store)).toEqual([])
    store.setItem('riffmancer.savedSongs', '[{"id":1},"x"]')
    expect(listSavedSongs(store)).toEqual([])
    store.setItem('riffmancer.savedSongs', 'not json')
    expect(listSavedSongs(store)).toEqual([])
  })

  it('opens a saved song on Create as a new version', () => {
    const store = memory()
    const { saved } = saveSong(generateSong('punk', { title: 'Opened' }), store)
    openSavedSong(saved, store)
    const history = loadHistory(store)
    expect(history.versions.at(-1)?.song.title).toBe('Opened')
    expect(history.versions.at(-1)?.note).toMatch(/Library/)
  })

  it('hears "save the song" but not edits that mention saving something else', () => {
    for (const text of ['save the song', 'Save it', 'save this song', 'add it to my library', 'please save my track', 'put this song in the library']) expect(SAVE_SONG.test(text), text).toBe(true)
    for (const text of ['keep it', 'make the chorus heavier', 'save the drums for the chorus', 'saved by the bell']) expect(SAVE_SONG.test(text), text).toBe(false)
  })
})
