import { describe, expect, it } from 'vitest'
import { DEFAULT_FEATURES, FEATURES_STORAGE_KEY, getFeatureFlags, isFeatureEnabled } from './features'

function memoryStorage(initial: Record<string, string> = {}): Pick<Storage, 'getItem'> {
  const data = new Map(Object.entries(initial))
  return { getItem: (key) => data.get(key) ?? null }
}

describe('feature flags', () => {
  it('keeps incomplete Rehearsal OS surfaces off by default and stabilized surfaces on', () => {
    const flags = getFeatureFlags({ env: {}, storage: null })
    expect(flags).toEqual(DEFAULT_FEATURES)
    expect(flags.workstationShell).toBe(false)
    expect(flags.micTuner).toBe(false)
    expect(flags.sectionArrangements).toBe(false)
    expect(flags.charts).toBe(false)
    expect(flags.multitrackEditor).toBe(false)
    expect(flags.externalTools).toBe(false)
    expect(flags.fretboard).toBe(true)
    expect(flags.fretRecorder).toBe(true)
  })

  it('applies Vite env overrides and lets local storage override them', () => {
    const storage = memoryStorage({
      [FEATURES_STORAGE_KEY]: JSON.stringify({ micTuner: false, externalTools: true, unknownFlag: true, charts: 'yes' }),
    })
    const flags = getFeatureFlags({
      env: {
        VITE_FEATURE_MIC_TUNER: 'true',
        VITE_FEATURE_WORKSTATION_SHELL: '1',
        VITE_FEATURE_FRETBOARD: 'false',
      },
      storage,
    })

    expect(flags.workstationShell).toBe(true)
    expect(flags.micTuner).toBe(false)
    expect(flags.externalTools).toBe(true)
    expect(flags.charts).toBe(false)
    expect(flags.fretboard).toBe(false)
  })

  it('falls back safely when local storage contains malformed JSON', () => {
    const storage = memoryStorage({ [FEATURES_STORAGE_KEY]: '{not-json' })
    expect(isFeatureEnabled('micTuner', { env: {}, storage })).toBe(false)
    expect(isFeatureEnabled('fretRecorder', { env: {}, storage })).toBe(true)
  })
})
