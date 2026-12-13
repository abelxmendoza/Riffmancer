import { describe, expect, it } from 'vitest'
import {
  addEntry, advance, beatSeconds, clickBeatsInWindow, countInPlan, currentEntry, EMPTY_SETLIST,
  goBack, goTo, loadSetlist, loopJumpTarget, makeEntry, moveEntry, mutedStems, nextEntry,
  normalizeLoop, removeEntry, saveSetlist, updateEntry,
} from './setlist'

function setlistOf(...titles: string[]) {
  let setlist = EMPTY_SETLIST
  titles.forEach((title, index) => { setlist = addEntry(setlist, makeEntry(`p${index}`, title, index)) })
  return setlist
}

describe('setlist ordering', () => {
  it('adds, advances without wrapping, and knows the next song', () => {
    const setlist = setlistOf('One', 'Two', 'Three')
    expect(currentEntry(setlist)?.title).toBe('One')
    expect(nextEntry(setlist)?.title).toBe('Two')
    const second = advance(setlist)!
    expect(currentEntry(second)?.title).toBe('Two')
    const third = advance(second)!
    expect(nextEntry(third)).toBeUndefined()
    expect(advance(third)).toBeUndefined()
    expect(currentEntry(goBack(third))?.title).toBe('Two')
    expect(currentEntry(goBack(setlist))?.title).toBe('One')
    expect(currentEntry(goTo(setlist, 2))?.title).toBe('Three')
    expect(goTo(setlist, 9)).toBe(setlist)
  })

  it('moves and removes entries while keeping current on the same song', () => {
    let setlist = goTo(setlistOf('One', 'Two', 'Three'), 1)
    const two = currentEntry(setlist)!
    setlist = moveEntry(setlist, two.id, 1)
    expect(setlist.entries.map((entry) => entry.title)).toEqual(['One', 'Three', 'Two'])
    expect(currentEntry(setlist)?.title).toBe('Two')
    setlist = removeEntry(setlist, setlist.entries[0].id)
    expect(currentEntry(setlist)?.title).toBe('Two')
    setlist = removeEntry(setlist, two.id)
    expect(currentEntry(setlist)?.title).toBe('Three')
    expect(removeEntry(setlist, 'nope')).toBe(setlist)
    expect(moveEntry(setlist, setlist.entries[0].id, -1)).toBe(setlist)
  })

  it('updates per-song settings without changing identity', () => {
    const setlist = setlistOf('One')
    const entry = currentEntry(setlist)!
    const next = updateEntry(setlist, entry.id, { bpm: 128, id: 'hacked', projectId: 'hacked' })
    expect(currentEntry(next)?.bpm).toBe(128)
    expect(currentEntry(next)?.id).toBe(entry.id)
    expect(currentEntry(next)?.projectId).toBe(entry.projectId)
  })

  it('reports which stems Abel muted (the part he plays)', () => {
    const entry = makeEntry('p', 'Song')
    entry.controls.bass.muted = true
    entry.controls.vocals.muted = true
    expect(mutedStems(entry)).toEqual(['vocals', 'bass'])
  })
})

describe('count-in and click math', () => {
  it('spaces count-in clicks by tempo and accents bar starts', () => {
    const plan = countInPlan(4, 120)
    expect(plan.clicks.map((click) => click.at)).toEqual([0, 0.5, 1, 1.5])
    expect(plan.clicks.map((click) => click.accent)).toEqual([true, false, false, false])
    expect(plan.songStartsAt).toBe(2)
    expect(countInPlan(0, 120)).toEqual({ clicks: [], songStartsAt: 0 })
    expect(countInPlan(8, 60).clicks.filter((click) => click.accent)).toHaveLength(2)
    expect(countInPlan(99, 120).clicks).toHaveLength(16)
    expect(beatSeconds(60)).toBe(1)
  })

  it('finds click beats inside a lookahead window', () => {
    expect(clickBeatsInWindow(0, 2, 120).map((beat) => beat.at)).toEqual([0, 0.5, 1, 1.5])
    expect(clickBeatsInWindow(0.6, 1.6, 120).map((beat) => beat.at)).toEqual([1, 1.5])
    expect(clickBeatsInWindow(1.9, 2.1, 120)).toEqual([{ at: 2, accent: true }])
    expect(clickBeatsInWindow(2, 2, 120)).toEqual([])
  })
})

describe('section loop', () => {
  it('jumps back only when the loop is on, valid, and reached', () => {
    const loop = { on: true, start: 30, end: 45 }
    expect(loopJumpTarget(44.9, loop, 180)).toBeUndefined()
    expect(loopJumpTarget(45, loop, 180)).toBe(30)
    expect(loopJumpTarget(60, { ...loop, on: false }, 180)).toBeUndefined()
    expect(loopJumpTarget(60, { on: true, start: 45, end: 45 }, 180)).toBeUndefined()
  })

  it('normalizes swapped and out-of-range loop points', () => {
    expect(normalizeLoop({ on: true, start: 50, end: 20 }, 180)).toEqual({ on: true, start: 20, end: 50 })
    expect(normalizeLoop({ on: true, start: -5, end: 999 }, 180)).toEqual({ on: true, start: 0, end: 180 })
    expect(normalizeLoop({ on: true, start: 10, end: 10 }, 180).on).toBe(false)
  })
})

describe('persistence', () => {
  it('round-trips through storage and survives corrupt data', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
    }
    const setlist = goTo(setlistOf('One', 'Two'), 1)
    saveSetlist(setlist, storage)
    const loaded = loadSetlist(storage)
    expect(loaded.entries.map((entry) => entry.title)).toEqual(['One', 'Two'])
    expect(loaded.current).toBe(1)
    store.set('riffmancer.live.setlist', '{broken')
    expect(loadSetlist(storage)).toEqual(EMPTY_SETLIST)
    store.set('riffmancer.live.setlist', JSON.stringify({ entries: [{ nope: true }], current: 5 }))
    expect(loadSetlist(storage)).toEqual(EMPTY_SETLIST)
  })
})
