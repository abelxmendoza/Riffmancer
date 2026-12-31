import { describe, expect, it } from 'vitest'
import { addInstrumentalTrack, addVocalTrack, createProject, activeTake, clipEnd, type StudioProject } from './project'
import { arrangementKey, editArrangement } from './arrangement'
import { autoValueAt } from './automation'

function session(): StudioProject {
  const base = { ...createProject('post-punk'), bpm: 120, beatsPerBar: 4, tracks: [] }
  return addInstrumentalTrack(base, 'Band', 'band-audio', 8)
}

describe('arrangement selection', () => {
  it('reorders whole bars across tracks without shifting source offsets', () => {
    const base = session()
    const p = addInstrumentalTrack(base, 'Second', 'second-audio', 8)
    const result = editArrangement(p, { type: 'moveBars', from: 1, to: 2, target: 2 })
    expect(result.error).toBeUndefined()
    for (const track of result.project.tracks) {
      expect(track.clips.map((clip) => [clip.start, clip.offset, clipEnd(clip)])).toEqual([
        [0, 0, 2], [2, 4, 4], [4, 2, 6], [6, 6, 8],
      ])
      expect(new Set(track.clips.map((clip) => activeTake(clip).audioId)).size).toBe(1)
    }
    expect(arrangementKey(result.project)).not.toBe(arrangementKey(p))
    expect(p.tracks[0].clips).toHaveLength(1)
  })
  it('moves automation with the reordered bars', () => {
    const p = session()
    p.tracks[0] = { ...p.tracks[0], automation: [{ time: 0, db: 0 }, { time: 8, db: -16 }] }
    const next = editArrangement(p, { type: 'moveBars', from: 1, to: 2, target: 2 }).project
    expect(autoValueAt(next.tracks[0].automation, 3)).toBeCloseTo(-10, 2)
    expect(autoValueAt(next.tracks[0].automation, 5)).toBeCloseTo(-6, 2)
  })
  it('deletes only the selected bar audio and retains vocal passes', () => {
    const p = addVocalTrack(session(), 'lead')
    const vocal = p.tracks.at(-1)!
    const take = { id: 'v', audioId: 'voice', duration: 8, name: 'Take', createdAt: 1 }
    p.tracks[p.tracks.length - 1] = { ...vocal, clips: [{ id: 'vc', start: 0, offset: 0, takes: [take], activeTakeId: 'v' }] }
    const next = editArrangement(p, { type: 'deleteBars', from: 1, to: 2 }).project
    expect(next.tracks[0].clips.map((clip) => [clip.start, clipEnd(clip)])).toEqual([[0, 2], [4, 8]])
    expect(next.tracks.at(-1)?.passes?.[0].take.id).toBe('v')
  })
  it('moves selected clips together and rejects collisions with unselected clips', () => {
    const p = addInstrumentalTrack(session(), 'Other', 'other', 8)
    const refs = p.tracks.map((track) => ({ trackId: track.id, clipId: track.clips[0].id }))
    const moved = editArrangement(p, { type: 'moveClips', clips: refs, delta: 2 }).project
    expect(moved.tracks.map((track) => track.clips[0].start)).toEqual([2, 2])
    const removed = editArrangement(p, { type: 'deleteClips', clips: refs }).project
    expect(removed.tracks.every((track) => track.clips.length === 0)).toBe(true)
    const split = editArrangement(p, { type: 'deleteBars', from: 1, to: 2 }).project
    const collision = editArrangement(split, { type: 'moveClips', clips: [{ trackId: split.tracks[0].id, clipId: split.tracks[0].clips[0].id }], delta: 3 })
    expect(collision.error).toMatch(/overlaps/)
    expect(collision.project).toBe(split)
  })
  it('rejects invalid ranges and moves before the start', () => {
    const p = session(), track = p.tracks[0]
    expect(editArrangement(p, { type: 'moveBars', from: 1, to: 3, target: 3 }).error).toBeTruthy()
    expect(editArrangement(p, { type: 'deleteBars', from: -1, to: 1 }).error).toBeTruthy()
    expect(editArrangement(p, { type: 'moveClips', clips: [{ trackId: track.id, clipId: track.clips[0].id }], delta: -1 }).error).toBeTruthy()
  })
})
