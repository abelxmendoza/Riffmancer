import { describe, expect, it } from 'vitest'
import { recordingsIn, SFX_PRESETS, snapshotMeta } from './catalog'
import { addVocalTrack, createProject } from '../studio/project'

describe('library catalog', () => {
  it('SFX are synthesized presets with unique ids, no audio files', () => {
    expect(SFX_PRESETS.length).toBeGreaterThanOrEqual(10)
    expect(new Set(SFX_PRESETS.map((preset) => preset.id)).size).toBe(SFX_PRESETS.length)
    for (const preset of SFX_PRESETS) {
      expect(preset.seconds).toBeGreaterThan(0)
      expect(preset.name).not.toMatch(/\.(wav|mp3)$/)
    }
  })

  it('recordings list every take newest first; snapshot meta summarizes', () => {
    let project = createProject('metal-thrash')
    project = addVocalTrack(project, 'scream')
    const track = project.tracks[0]
    project = {
      ...project,
      tracks: [{
        ...track,
        clips: [{
          id: 'clip-1', start: 0, offset: 0, activeTakeId: 'take-2',
          takes: [
            { id: 'take-1', audioId: 'audio-1', duration: 4, name: 'Take 1', createdAt: 100 },
            { id: 'take-2', audioId: 'audio-2', duration: 4, name: 'Take 2', createdAt: 200 },
          ],
        }],
      }, ...project.tracks.slice(1)],
    }
    expect(recordingsIn(project).map((item) => item.name)).toEqual(['Take 2', 'Take 1'])
    expect(recordingsIn(undefined)).toEqual([])
    expect(snapshotMeta(project)).toMatchObject({ genre: 'metal-thrash', takes: 2 })
  })
})
