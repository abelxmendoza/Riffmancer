// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = new Map<unknown, Map<unknown, unknown>>()
vi.mock('idb-keyval', () => {
  const at = (store: unknown) => { if (!files.has(store)) files.set(store, new Map()); return files.get(store)! }
  return {
    createStore: (name: string) => name,
    get: async (key: string, store: unknown) => at(store).get(key),
    set: async (key: string, value: unknown, store: unknown) => { at(store).set(key, value) },
    del: async (key: string, store: unknown) => { at(store).delete(key) },
    keys: async (store: unknown) => [...at(store).keys()],
    update: async (key: string, change: (old: unknown) => unknown, store: unknown) => { at(store).set(key, change(at(store).get(key))) },
  }
})
vi.stubGlobal('indexedDB', {})

import { forgetRehearsal, loadPart, savePart, saveRehearsal } from '../rehearse/store'
import { followStudio, songToLearn } from './learnSong'
import { createSingProject } from './singMode'
import { openSong, saveProject, saveSources } from './storage'

// jsdom's File can't be read back, so these answer for themselves.
const zip = (name: string) => { const bytes = new TextEncoder().encode(name); return { name: `${name} Stems.zip`, size: bytes.length, slice: (a: number, b: number) => ({ arrayBuffer: async () => bytes.slice(a, b).buffer }) } as unknown as File }
const guide = { root: 2, scale: 'natural_minor', key: 'D minor' } as never
const song = (name: string, rehearsalId?: string) => { const made = createSingProject({ name, genre: 'darkwave', bpm: 121, guide, band: { audioId: `${name}-b`, duration: 60 }, lead: { audioId: `${name}-l`, duration: 60 }, text: 'one\ntwo', times: [1, 5], timesEstimated: false }); return { ...made, sing: { ...made.sing, rehearsalId } } }

describe('the song on Learn', () => {
  beforeEach(() => { files.clear(); window.localStorage.clear() })

  it('is the one open in the Studio, and each song keeps the parts already read from it', async () => {
    const a = await saveRehearsal({ title: 'Niebla', lines: [], times: [], files: [zip('Niebla')] })
    await savePart('bass', { tuning: 'drop D' })
    const first = song('Niebla', a.id)
    await saveProject(first); await saveSources(first.id, [zip('Niebla')])
    const b = await saveRehearsal({ title: 'Paper', lines: [], times: [], files: [zip('Paper')] })
    expect(await loadPart('bass')).toBeUndefined()
    await savePart('bass', { tuning: 'standard' })
    const second = song('Paper', b.id)
    await saveProject(second); await saveSources(second.id, [zip('Paper')])

    expect((await songToLearn())?.title).toBe('Paper')
    await openSong(first.id)
    expect(await songToLearn()).toMatchObject({ title: 'Niebla', times: [1, 5] })
    expect(await loadPart('bass')).toEqual({ tuning: 'drop D' })
    await openSong(second.id)
    expect((await songToLearn())?.title).toBe('Paper')
    expect(await loadPart('bass')).toEqual({ tuning: 'standard' })
  })

  it('stays on a song you added on Learn itself', async () => {
    const first = song('Niebla', 'x')
    await saveProject(first); await saveSources(first.id, [zip('Niebla')])
    followStudio(false)
    await saveRehearsal({ title: 'Paper', lines: [], times: [], files: [zip('Paper')] })
    expect((await songToLearn())?.title).toBe('Paper')
    followStudio(true)
    expect((await songToLearn())?.title).toBe('Niebla')
  })

  it('forgets the parts of a deleted song', async () => {
    const a = await saveRehearsal({ title: 'Niebla', lines: [], times: [], files: [zip('Niebla')] })
    await savePart('bass', { tuning: 'drop D' })
    await saveRehearsal({ title: 'Paper', lines: [], times: [], files: [zip('Paper')] })
    await forgetRehearsal(a.id)
    await saveRehearsal({ title: 'Niebla', lines: [], times: [], files: [zip('Niebla')] })
    expect(await loadPart('bass')).toBeUndefined()
  })
})
