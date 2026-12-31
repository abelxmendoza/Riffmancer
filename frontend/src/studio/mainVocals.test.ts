import { describe, expect, it } from 'vitest'
import { addLeadTrack, addVocalTrack, applyPreset, armedTrack, armOnly, createProject, isMainVocal, mainVocals, updateTrack } from './project'

describe('main vocals', () => {
  it('adds another lead with the sound of the one you were on, armed', () => {
    let project = createProject('metal')
    const first = project.tracks[0]
    project = applyPreset(project, first.id, 'metal-scream')
    const next = addLeadTrack(project)
    const added = next.tracks[next.tracks.length - 1]
    expect(added).toMatchObject({ role: 'lead', main: true, presetId: 'metal-scream', name: 'Lead vocal 2' })
    expect(added.chain).toEqual(next.tracks[0].chain)
    expect(added.chain).not.toBe(next.tracks[0].chain)
    expect(armedTrack(next)?.id).toBe(added.id)
    expect(next.tracks.filter((track) => track.armed)).toHaveLength(1)
    expect(mainVocals(next).map((track) => track.id)).toEqual([first.id, added.id])
  })

  it('counts lead tracks as main unless switched off, and others when switched on', () => {
    let project = addVocalTrack(createProject('punk'), 'harmony')
    const [lead, harmony] = project.tracks
    expect(isMainVocal(lead)).toBe(true)
    expect(isMainVocal(harmony)).toBe(false)
    project = updateTrack(updateTrack(project, harmony.id, { main: true }), lead.id, { main: false })
    expect(mainVocals(project).map((track) => track.id)).toEqual([harmony.id])
    expect(armedTrack(armOnly(project, harmony.id))?.id).toBe(harmony.id)
  })
})
