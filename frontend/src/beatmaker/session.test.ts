import { beforeEach, describe, expect, it } from 'vitest'
import { getGenre } from './genres'
import {
  activatePending,
  applyEditedArrangement,
  discardPending,
  loadSession,
  previewPartVariation,
  previewSongVariation,
  previousArrangement,
  queuePartVariation,
  queueSongVariation,
  restoreHistoryAt,
  saveSession,
  sessionForGenre,
} from './session'
import { addSection } from './arrangement/editor'

const memoryStorage = () => {
  const data = new Map<string, string>()
  return {
    data,
    storage: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value) } },
  }
}

describe('session', () => {
  it('starts from the genre preset and keeps player settings when switching genre', () => {
    const first = sessionForGenre(getGenre('punk'))
    expect(first.bpm).toBe(180)
    const changed = { ...first, keyboard: { ...first.keyboard, mode: 'drums' as const } }
    const next = sessionForGenre(getGenre('reggaeton'), changed)
    expect(next.bpm).toBe(95)
    expect(next.keyboard.mode).toBe('drums')
  })

  it('round-trips through storage and ignores corrupt data', () => {
    const { data, storage } = memoryStorage()
    const session = { ...sessionForGenre(getGenre('metal')), bpm: 199 }
    saveSession(session, storage)
    expect(loadSession(storage).bpm).toBe(199)
    data.set('riffmancer.beatmaker.session', '{"version":1')
    expect(loadSession(storage).genreId).toBe('post-punk')
  })

  it('migrates version 1 while preserving player settings and captured loops', () => {
    const { data, storage } = memoryStorage()
    const current = sessionForGenre(getGenre('punk'))
    const legacy = {
      ...current,
      version: 1,
      bpm: 199,
      root: 2,
      progression: [1, 5, 6, 4],
      keyboard: { ...current.keyboard, mode: 'drums' },
      parts: { drums: true, bass: false, chords: true },
      levels: { ...current.levels, drums: 0.42 },
      grids: { ...current.grids, main: { ...current.grids.main, kick: current.grids.main.kick.map((_, index) => index === 3 ? 1 : 0) } },
    }
    const { arrangement: _arrangement, pendingArrangement: _pending, history: _history, seed: _seed, ...versionOne } = legacy
    data.set('riffmancer.beatmaker.session', JSON.stringify(versionOne))
    const migrated = loadSession(storage)
    expect(migrated.version).toBe(2)
    expect(migrated.bpm).toBe(199)
    expect(migrated.root).toBe(2)
    expect(migrated.progression).toEqual([1, 5, 6, 4])
    expect(migrated.keyboard.mode).toBe('drums')
    expect(migrated.parts.bass).toBe(false)
    expect(migrated.levels.drums).toBe(0.42)
    expect(migrated.grids.main.kick[3]).toBe(1)
    expect(migrated.arrangement.progression).toEqual([1, 5, 6, 4])
  })

  it('repairs a partial version 2 payload through the version 1 migration path', () => {
    const { data, storage } = memoryStorage()
    const current = sessionForGenre(getGenre('metal'))
    const partial = { ...current, arrangement: undefined, keyboard: { ...current.keyboard, splitNote: 72 } }
    data.set('riffmancer.beatmaker.session', JSON.stringify(partial))
    const repaired = loadSession(storage)
    expect(repaired.genreId).toBe('metal')
    expect(repaired.keyboard.splitNote).toBe(72)
    expect(repaired.arrangement.genreId).toBe('metal')
  })

  it('applies stopped variations immediately and queues playing variations', () => {
    const current = sessionForGenre(getGenre('post-punk'))
    const stopped = queueSongVariation(current, false)
    expect(stopped.error).toBeUndefined()
    expect(stopped.session.arrangement.id).not.toBe(current.arrangement.id)
    expect(stopped.session.pendingArrangement).toBeUndefined()
    expect(stopped.session.history).toEqual([current.arrangement])

    const playing = queueSongVariation(current, true)
    expect(playing.session.arrangement.id).toBe(current.arrangement.id)
    expect(playing.session.pendingArrangement?.id).not.toBe(current.arrangement.id)
    expect(playing.session.history).toEqual([])
  })

  it('merges repeated part requests into one pending arrangement', () => {
    const current = sessionForGenre(getGenre('post-punk'))
    const bass = queuePartVariation(current, 'bass', true).session
    const bassLines = bass.pendingArrangement!.sections.map((section) => section.bass)
    const drums = queuePartVariation(bass, 'drums', true).session
    expect(drums.pendingArrangement!.sections.map((section) => section.bass)).toEqual(bassLines)
    expect(drums.pendingArrangement!.sections.map((section) => section.drums)).not.toEqual(current.arrangement.sections.map((section) => section.drums))
    expect(drums.history).toEqual([])
  })

  it('lets Next Song replace pending work and a later part request modify that pending song', () => {
    const current = sessionForGenre(getGenre('reggaeton'))
    const partPending = queuePartVariation(current, 'bass', true).session
    const songPending = queueSongVariation(partPending, true).session
    expect(songPending.pendingArrangement!.id).not.toContain('-bass-')
    const songBpm = songPending.pendingArrangement!.bpm
    const changedPending = queuePartVariation(songPending, 'riff', true).session
    expect(changedPending.pendingArrangement!.bpm).toBe(songBpm)
    expect(changedPending.pendingArrangement!.sections.map((section) => section.riff)).not.toEqual(songPending.pendingArrangement!.sections.map((section) => section.riff))
  })

  it('creates one bounded history entry on activation and restores Previous', () => {
    const current = sessionForGenre(getGenre('drum-and-bass'))
    const pending = queuePartVariation(queuePartVariation(current, 'bass', true).session, 'drums', true).session
    const activated = activatePending(pending)
    expect(activated.history).toEqual([current.arrangement])
    expect(activated.pendingArrangement).toBeUndefined()
    expect(previousArrangement(activated).arrangement).toEqual(current.arrangement)

    let many = current
    for (let index = 0; index < 12; index += 1) many = queueSongVariation(many, false).session
    expect(many.history).toHaveLength(10)
  })

  it('resets arrangement history on genre changes', () => {
    const changed = queueSongVariation(sessionForGenre(getGenre('punk')), false).session
    expect(changed.history.length).toBe(1)
    expect(sessionForGenre(getGenre('metal'), changed).history).toEqual([])
  })

  it('always stages previews before replacing the active arrangement and supports discard & manual edit history', () => {
    const genre = getGenre('post-punk')
    const base = sessionForGenre(genre)
    const preview = previewSongVariation(base)
    expect(preview.error).toBeUndefined()
    expect(preview.session.arrangement.id).toBe(base.arrangement.id)
    expect(preview.session.pendingArrangement).toBeDefined()

    const partPreview = previewPartVariation(preview.session, 'bass')
    expect(partPreview.session.arrangement.id).toBe(base.arrangement.id)
    expect(partPreview.session.pendingArrangement).toBeDefined()

    const discarded = discardPending(partPreview.session)
    expect(discarded.pendingArrangement).toBeUndefined()
    expect(discarded.arrangement.id).toBe(base.arrangement.id)

    const edited = applyEditedArrangement(base, addSection(genre, base.arrangement, 'bridge'))
    expect(edited.arrangement.sections.length).toBe(base.arrangement.sections.length + 1)
    expect(edited.history).toEqual([base.arrangement])

    const restored = restoreHistoryAt(edited, 0)
    expect(restored.arrangement.id).toBe(base.arrangement.id)
    expect(restored.history).toEqual([edited.arrangement])
  })
})
