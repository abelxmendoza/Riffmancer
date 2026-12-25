import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = new Map<string, unknown>()
vi.stubGlobal('indexedDB', {})
vi.mock('idb-keyval', () => ({
  createStore: () => ({}),
  get: async (key: string) => structuredClone(files.get(key)),
  set: async (key: string, value: unknown) => { files.set(key, structuredClone(value)) },
  del: async (key: string) => { files.delete(key) },
  keys: async () => [...files.keys()],
  update: async (key: string, change: (old: unknown) => unknown) => { files.set(key, change(files.get(key))) },
}))

import { createProject, addInstrumentalTrack, type StudioProject } from './project'
import { listSnapshots, loadProject, openSong, pruneAudio, removeSong, saveAudio, saveProject } from './storage'

const song = (name: string): StudioProject => addInstrumentalTrack({ ...createProject('darkwave'), name }, 'Band', `audio-${name}`, 200)
const names = async () => (await listSnapshots()).map((item) => item.name).sort()
const audio = (name: string) => files.has(`audio:audio-${name}`)
const store = (name: string) => saveAudio(`audio-${name}`, { kind: 'file', name, blob: 'x' as unknown as Blob })

describe('keeping every song', () => {
  beforeEach(() => files.clear())

  it('keeps the old song and its audio when a new one is set up', async () => {
    const [first, second] = [song('Niebla'), song('Paper')]
    await store('Niebla'); await saveProject(first)
    await store('Paper'); await saveProject(second); await pruneAudio(second)
    expect(await names()).toEqual(['Niebla', 'Paper'])
    expect(audio('Niebla')).toBe(true)
  })
  it('opens a song as it was left, without losing the one that was open', async () => {
    const [first, second] = [song('Niebla'), song('Paper')]
    await saveProject({ ...first, latencyMs: 42 }); await saveProject(second)
    expect((await openSong(first.id))?.latencyMs).toBe(42)
    expect((await loadProject())?.name).toBe('Niebla')
    expect(await names()).toEqual(['Niebla', 'Paper'])
    expect(await openSong('gone')).toBeUndefined()
    expect((await loadProject())?.name).toBe('Niebla')
  })
  it('keeps a song from before there was a library', async () => {
    const old = song('Niebla')
    files.set('project:current', old)
    const next = song('Paper')
    await saveProject(next); await openSong(next.id)
    files.set('project:current', old)
    await openSong(next.id)
    expect(await names()).toEqual(['Niebla', 'Paper'])
  })
  it('doesn’t fill the library with empty sessions', async () => {
    await saveProject(createProject('punk'))
    expect(await names()).toEqual([])
  })
  it('deletes only that song’s audio, and never the open song', async () => {
    const [first, second] = [song('Niebla'), song('Paper')]
    await store('Niebla'); await store('Paper'); await saveProject(first); await saveProject(second)
    await expect(removeSong(second.id)).rejects.toThrow()
    await removeSong(first.id)
    expect(await names()).toEqual(['Paper'])
    expect([audio('Niebla'), audio('Paper')]).toEqual([false, true])
  })
})
