import { describe, expect, it } from 'vitest'
import { DEFAULT_WORKSTATION_PREFS, loadWorkstationPrefs, saveWorkstationPrefs, WORKSTATION_STORAGE_KEY } from './state'

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value) },
  }
}

describe('workstation prefs persistence', () => {
  it('saves and restores active workspace, project, loop, count-in, and Performance mode', () => {
    const storage = memoryStorage()
    saveWorkstationPrefs({
      activeTab: 'practice',
      createSubview: 'band',
      selectedProjectId: 'proj-42',
      loopEnabled: false,
      countInBars: 2,
      mobilePerformanceMode: false,
    }, storage)

    expect(loadWorkstationPrefs(storage)).toEqual({
      activeTab: 'practice',
      createSubview: 'band',
      selectedProjectId: 'proj-42',
      loopEnabled: false,
      countInBars: 2,
      mobilePerformanceMode: false,
    })
  })

  it('sanitizes invalid fields and malformed JSON safely', () => {
    const broken = memoryStorage({ [WORKSTATION_STORAGE_KEY]: '{broken' })
    expect(loadWorkstationPrefs(broken)).toEqual(DEFAULT_WORKSTATION_PREFS)

    const invalidFields = memoryStorage({
      [WORKSTATION_STORAGE_KEY]: JSON.stringify({
        activeTab: 'unknown',
        countInBars: 9,
        loopEnabled: 'yes',
        selectedProjectId: '',
      }),
    })
    expect(loadWorkstationPrefs(invalidFields)).toEqual(DEFAULT_WORKSTATION_PREFS)
  })
})
