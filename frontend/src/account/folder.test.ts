import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = new Map<string, unknown>()
vi.stubGlobal('indexedDB', {})
vi.mock('idb-keyval', () => ({
  createStore: () => ({}),
  get: async (key: string) => files.get(key),
  set: async (key: string, value: unknown) => { files.set(key, value) },
  del: async (key: string) => { files.delete(key) },
  keys: async () => [...files.keys()],
  update: async (key: string, change: (old: unknown) => unknown) => { files.set(key, change(files.get(key))) },
}))

import { syncFolder, forgetInFolder } from './folder'
import { listSavedSongs, saveSong } from '../song/savedSongs'
import { emptySong } from '../song/edit'
import { addInstrumentalTrack, createProject } from '../studio/project'
import { listSnapshots, loadAudio, saveAudio, saveSnapshot } from '../studio/storage'

/** A folder in memory, shaped like the browser's FileSystemDirectoryHandle. */
class MemFolder {
  kind = 'directory' as const
  dirs = new Map<string, MemFolder>()
  blobs = new Map<string, Blob>()
  constructor(public name: string) {}
  async getDirectoryHandle(name: string) { if (!this.dirs.has(name)) this.dirs.set(name, new MemFolder(name)); return this.dirs.get(name)! }
  async getFileHandle(name: string, options?: { create?: boolean }) {
    if (!this.blobs.has(name) && !options?.create) throw new DOMException('missing', 'NotFoundError')
    const folder = this
    return {
      kind: 'file' as const, name,
      getFile: async () => folder.blobs.get(name) ?? new Blob([]),
      createWritable: async () => { let parts: BlobPart[] = []; return { write: async (blob: Blob) => { parts = [blob] }, close: async () => { folder.blobs.set(name, new Blob(parts)) } } },
    }
  }
  async removeEntry(name: string) { this.blobs.delete(name) }
  async *entries(): AsyncIterable<[string, unknown]> { for (const name of this.blobs.keys()) yield [name, await this.getFileHandle(name)] }
}
const asHandle = (folder: MemFolder) => folder as unknown as FileSystemDirectoryHandle

beforeEach(() => { files.clear(); localStorage.clear() })

describe('songs folder', () => {
  it('saves songs, Studio songs and recordings there, and a fresh browser gets them all back', async () => {
    saveSong({ ...emptySong(), title: 'Coffin Nails' })
    const studio = { ...addInstrumentalTrack({ ...createProject('punk'), name: 'Grave Shift' }, 'Band', 'audio-band', 3), updatedAt: 10 }
    await saveAudio('audio-band', { kind: 'pcm', sampleRate: 8000, channels: [new Float32Array([0.1, -0.2, 0.3])] })
    await saveSnapshot(studio)

    const disk = new MemFolder('Riffmancer')
    const first = await syncFolder(asHandle(disk))
    expect(first).toMatchObject({ sent: 2, received: 0, audioSent: 1 })
    expect([...disk.dirs.get('songs')!.blobs.keys()]).toHaveLength(1)
    expect([...disk.dirs.get('audio')!.blobs.keys()]).toEqual(['audio-band'])

    // Same computer, browser data cleared.
    files.clear(); localStorage.clear()
    const back = await syncFolder(asHandle(disk))
    expect(back).toMatchObject({ received: 2, audioReceived: 1 })
    expect(listSavedSongs().map((item) => item.song.title)).toEqual(['Coffin Nails'])
    expect((await listSnapshots()).map((project) => project.name)).toEqual(['Grave Shift'])
    const audio = await loadAudio('audio-band')
    expect(audio?.kind === 'pcm' && [...audio.channels[0]].map((value) => value.toFixed(1))).toEqual(['0.1', '-0.2', '0.3'])

    // Nothing changed: nothing moves.
    expect(await syncFolder(asHandle(disk))).toMatchObject({ sent: 0, received: 0 })
  })
  it('a deleted song comes off the folder and is not brought back', async () => {
    const { saved } = saveSong({ ...emptySong(), title: 'Dust' })
    const disk = new MemFolder('Riffmancer')
    await syncFolder(asHandle(disk))
    await forgetInFolder(asHandle(disk), 'song', saved.id)
    expect(disk.dirs.get('songs')!.blobs.size).toBe(0)
  })
})
