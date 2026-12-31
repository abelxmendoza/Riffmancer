import { describe, expect, it } from 'vitest'
import { CHAIN_DELAY, clipTiming, type Track, activeTake, addInstrumentalTrack, clipEnd, addTakes, addVocalTrack, applyPreset, armedTrack, audibleTrackIds, createProject, migrateProject, moveClip, projectDuration, removeTake, setGenre, updateChain, updateTrack, type Take, keepOriginal, backToOriginal, canGoBack, clipsKey } from './project'

const take = (id: string, duration = 4): Take => ({ id, audioId: `audio-${id}`, duration, name: id, createdAt: 0 })

describe('studio project', () => {
  it('starts with an armed lead vocal using the genre preset', () => {
    const project = createProject('metal')
    expect(project.bpm).toBe(160)
    expect(project.tracks).toHaveLength(1)
    expect(project.tracks[0]).toMatchObject({ kind: 'vocal', role: 'lead', armed: true, presetId: 'metal-clean' })
    expect(project.masterPresetId).toBe('master-metal')
  })

  it('puts instrumentals above vocals and pans doubles apart', () => {
    let project = addInstrumentalTrack(createProject('punk'), 'Suno beat', 'a1', 120)
    project = addVocalTrack(addVocalTrack(project, 'double'), 'double')
    expect(project.tracks.map((track) => track.kind)).toEqual(['instrumental', 'vocal', 'vocal', 'vocal'])
    const doubles = project.tracks.filter((track) => track.role === 'double')
    expect(doubles.map((track) => track.pan)).toEqual([-0.5, 0.5])
    expect(doubles[1].name).toBe('Double 2')
    expect(projectDuration(project)).toBe(120)
  })

  it('arms one track at a time', () => {
    let project = addVocalTrack(createProject(), 'ad-lib')
    project = updateTrack(project, project.tracks[1].id, { armed: true })
    expect(project.tracks.map((track) => track.armed)).toEqual([false, true])
    expect(armedTrack(project)?.role).toBe('ad-lib')
  })

  it('stacks takes recorded at the same spot and keeps the newest active', () => {
    let project = createProject()
    const trackId = project.tracks[0].id
    project = addTakes(project, trackId, 2, [take('t1')])
    project = addTakes(project, trackId, 2, [take('t2'), take('t3', 6)])
    project = addTakes(project, trackId, 10, [take('t4')])
    const clips = project.tracks[0].clips
    expect(clips).toHaveLength(2)
    expect(clips[0].takes.map((item) => item.id)).toEqual(['t1', 't2', 't3'])
    expect(activeTake(clips[0]).id).toBe('t3')
    expect(projectDuration(project)).toBe(14)

    project = removeTake(project, trackId, clips[0].id, 't3')
    expect(activeTake(project.tracks[0].clips[0]).id).toBe('t2')
    project = moveClip(project, trackId, clips[0].id, -5)
    expect(project.tracks[0].clips[0].start).toBe(0)
  })

  it('a new take recorded over part of an old one replaces that part', () => {
    let project = createProject()
    const trackId = project.tracks[0].id
    project = addTakes(project, trackId, 0, [take('old', 20)])
    project = addTakes(project, trackId, 5, [take('new', 4)])
    const clips = project.tracks[0].clips
    expect(clips.map((clip) => [activeTake(clip).id, clip.start, clipEnd(clip)])).toEqual([['old', 0, 5], ['new', 5, 9], ['old', 9, 20]])
    expect(clips[2].offset).toBe(9)

    // A take that covers the old one completely takes it off the track.
    project = addTakes(project, trackId, 0, [take('whole', 30)])
    expect(project.tracks[0].clips.map((clip) => activeTake(clip).id)).toEqual(['whole'])
  })

  it('handles solo and mute', () => {
    let project = addVocalTrack(createProject(), 'double')
    const [lead, double] = project.tracks
    project = updateTrack(project, double.id, { mute: true })
    expect([...audibleTrackIds(project)]).toEqual([lead.id])
    project = updateTrack(project, double.id, { solo: true })
    expect([...audibleTrackIds(project)]).toEqual([double.id])
  })

  it('keeps your sound from before the first fix and brings it back', () => {
    let project = createProject('punk')
    const id = project.tracks[0].id
    project = addTakes(project, id, 0, [take('a', 10)])
    const before = project.tracks[0]
    expect(canGoBack(before)).toBe(false)
    project = keepOriginal(project, id, 1)
    project = updateTrack(updateChain(project, id, { reverbMix: 0.9, deess: 0.8 }), id, { volume: 0 })
    // A second fix doesn't move what was kept.
    project = updateChain(keepOriginal(project, id, 2), id, { reverbMix: 0.5 })
    const key = clipsKey(project.tracks[0].clips)
    project = updateTrack(project, id, { finish: { audioId: 'f', duration: 10, amount: 'singer', on: true, key, said: [] } })
    expect(project.tracks[0].original?.savedAt).toBe(1)
    expect(canGoBack(project.tracks[0])).toBe(true)
    project = backToOriginal(project, id)
    const after = project.tracks[0]
    expect(after.chain).toEqual(before.chain)
    expect(after.volume).toBe(before.volume)
    expect(after.presetId).toBe(before.presetId)
    expect(after.finish?.on).toBe(false)
    expect(after.finish?.audioId).toBe('f')
    expect(after.clips).toEqual(before.clips)
    expect(canGoBack(after)).toBe(false)
  })

  it('marks edited chains as custom and keeps them on genre changes', () => {
    let project = addVocalTrack(createProject('punk'), 'lead')
    const [first, second] = project.tracks
    project = updateChain(project, first.id, { reverbMix: 0.5 })
    project = setGenre(project, 'reggaeton')
    expect(project.tracks[0].presetId).toBe('custom')
    expect(project.tracks[0].chain?.reverbMix).toBe(0.5)
    expect(project.tracks.find((track) => track.id === second.id)?.presetId).toBe('reggaeton-lead')
    project = applyPreset(project, first.id, 'telephone')
    expect(project.tracks[0].chain?.highCut).toBe(3200)
  })

  it('restores saved projects and rejects junk', () => {
    const saved = JSON.parse(JSON.stringify(createProject())) as unknown
    expect(migrateProject(saved)?.tracks).toHaveLength(1)
    expect(migrateProject({ nope: true })).toBeUndefined()
  })
})

describe('hearing a vocal on time', () => {
  const chain = {} as NonNullable<Track['chain']>
  it('starts early by what the chain adds', () => {
    expect(clipTiming({ chain }, { start: 10, offset: 2 }, 5)).toEqual({ at: 9.988, offset: 2, length: 5 })
    expect(clipTiming({ chain: null }, { start: 10, offset: 2 }, 5)).toEqual({ at: 10, offset: 2, length: 5 })
  })
  it('skips the head of a clip that starts with the song', () => {
    const { at, offset, length } = clipTiming({ chain }, { start: 0, offset: 0 }, 5)
    expect([at, offset, length]).toEqual([0, CHAIN_DELAY, 5 - CHAIN_DELAY])
  })
})
