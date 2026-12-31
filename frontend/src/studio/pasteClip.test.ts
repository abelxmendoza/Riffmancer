import { describe, expect, it } from 'vitest'
import { addTakes, addVocalTrack, createProject, pasteClip } from './project'

describe('pasteClip', () => {
  it('puts a copy on another track with its own ids and replaces what was under it', () => {
    let project = addVocalTrack(addVocalTrack(createProject()))
    const [a, b] = project.tracks.filter((track) => track.kind === 'vocal')
    project = addTakes(project, a.id, 2, [{ id: 't1', audioId: 'aud1', duration: 4, name: 'Take 1', createdAt: 0 }])
    project = addTakes(project, b.id, 0, [{ id: 't2', audioId: 'aud2', duration: 10, name: 'Take 2', createdAt: 0 }])
    const source = project.tracks.find((track) => track.id === a.id)!.clips[0]
    const { project: next, clipId } = pasteClip(project, b.id, source, 3)
    const target = next.tracks.find((track) => track.id === b.id)!
    const pasted = target.clips.find((clip) => clip.id === clipId)!
    expect(pasted.start).toBe(3)
    expect(pasted.id).not.toBe(source.id)
    expect(pasted.takes[0].id).not.toBe('t1')
    expect(pasted.activeTakeId).toBe(pasted.takes[0].id)
    expect(pasted.takes[0].audioId).toBe('aud1')
    // The old clip is cut around the paste: 0-3 and 7-10.
    const others = target.clips.filter((clip) => clip.id !== clipId).map((clip) => [clip.start, clip.length])
    expect(others).toEqual([[0, 3], [7, 3]])
    // The source track is unchanged.
    expect(next.tracks.find((track) => track.id === a.id)!.clips).toEqual(project.tracks.find((track) => track.id === a.id)!.clips)
  })
})

describe('muted clips', () => {
  it('stay on the track but are left out of what plays', async () => {
    const { setClipMuted, soundingClips } = await import('./project')
    let project = addVocalTrack(createProject())
    const track = project.tracks.find((item) => item.kind === 'vocal')!
    project = addTakes(project, track.id, 0, [{ id: 't1', audioId: 'a1', duration: 2, name: 'Take 1', createdAt: 0 }])
    project = addTakes(project, track.id, 5, [{ id: 't2', audioId: 'a2', duration: 2, name: 'Take 2', createdAt: 0 }])
    const first = project.tracks.find((item) => item.id === track.id)!.clips[0]
    project = setClipMuted(project, track.id, first.id, true)
    const after = project.tracks.find((item) => item.id === track.id)!
    expect(after.clips).toHaveLength(2)
    expect(soundingClips(after).map((clip) => clip.start)).toEqual([5])
    project = setClipMuted(project, track.id, first.id, false)
    expect(soundingClips(project.tracks.find((item) => item.id === track.id)!)).toHaveLength(2)
  })
})
