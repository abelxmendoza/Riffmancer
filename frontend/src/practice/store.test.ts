import { describe, expect, it } from 'vitest'
import {
  addPracticeMarker,
  clampLoopRegion,
  clampPitch,
  clampSpeed,
  defaultPracticeState,
  exportPracticeJson,
  loadPracticeState,
  removePracticeMarker,
  savePracticeState,
} from './store'

function memoryStorage() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  }
}

describe('practice state store', () => {
  it('clamps A/B loop regions and rejects spans shorter than 0.25s', () => {
    expect(clampLoopRegion(12, 4, 60)).toEqual({ enabled: true, startSeconds: 4, endSeconds: 12 })
    expect(clampLoopRegion(-5, 90, 60)).toEqual({ enabled: true, startSeconds: 0, endSeconds: 60 })
    expect(clampLoopRegion(5, 5.1, 60)).toBeNull()
  })

  it('sorts and removes practice markers cleanly and exports valid JSON', () => {
    let markers = addPracticeMarker([], 30, 'Chorus')
    markers = addPracticeMarker(markers, 10, 'Intro riff')
    expect(markers.map((m) => m.label)).toEqual(['Intro riff', 'Chorus'])

    const kept = removePracticeMarker(markers, markers[0].id)
    expect(kept.map((m) => m.label)).toEqual(['Chorus'])

    const state = { ...defaultPracticeState('proj-1', 128), markers: kept, playbackRate: clampSpeed(0.85), pitchSemitones: clampPitch(-2) }
    const exported = JSON.parse(exportPracticeJson(state)) as { projectId: string; playbackRate: number; pitchSemitones: number }
    expect(exported.projectId).toBe('proj-1')
    expect(exported.playbackRate).toBe(0.85)
    expect(exported.pitchSemitones).toBe(-2)
  })

  it('persists and restores per-project practice state safely', () => {
    const storage = memoryStorage()
    const saved = {
      ...defaultPracticeState('proj-9', 140),
      loop: { enabled: true, startSeconds: 8, endSeconds: 16 },
      markers: addPracticeMarker([], 12, 'Solo'),
      playbackRate: 0.75,
      pitchSemitones: -1,
      metronomeEnabled: true,
    }
    savePracticeState(saved, storage)

    const restored = loadPracticeState('proj-9', 120, storage)
    expect(restored.loop).toEqual({ enabled: true, startSeconds: 8, endSeconds: 16 })
    expect(restored.markers).toHaveLength(1)
    expect(restored.playbackRate).toBe(0.75)
    expect(restored.pitchSemitones).toBe(-1)
    expect(restored.metronomeBpm).toBe(140)
  })
})
