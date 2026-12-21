export type FeatureFlag =
  | 'workstationShell'
  | 'micTuner'
  | 'sectionArrangements'
  | 'charts'
  | 'multitrackEditor'
  | 'externalTools'
  | 'fretboard'
  | 'fretRecorder'

export type FeatureFlags = Record<FeatureFlag, boolean>

export const FEATURES_STORAGE_KEY = 'riffmancer.features'

/**
 * Stabilized surfaces stay enabled by default. Incomplete surfaces from Slices 1–6
 * remain gated off until their slice's acceptance criteria and tests pass.
 */
export const DEFAULT_FEATURES: Readonly<FeatureFlags> = Object.freeze({
  workstationShell: false,
  micTuner: false,
  sectionArrangements: false,
  charts: false,
  multitrackEditor: false,
  externalTools: false,
  fretboard: true,
  fretRecorder: true,
})

const ENV_KEY_BY_FLAG: Record<FeatureFlag, string> = {
  workstationShell: 'VITE_FEATURE_WORKSTATION_SHELL',
  micTuner: 'VITE_FEATURE_MIC_TUNER',
  sectionArrangements: 'VITE_FEATURE_SECTION_ARRANGEMENTS',
  charts: 'VITE_FEATURE_CHARTS',
  multitrackEditor: 'VITE_FEATURE_MULTITRACK_EDITOR',
  externalTools: 'VITE_FEATURE_EXTERNAL_TOOLS',
  fretboard: 'VITE_FEATURE_FRETBOARD',
  fretRecorder: 'VITE_FEATURE_FRET_RECORDER',
}

export interface FeatureResolveOptions {
  env?: Record<string, unknown>
  storage?: Pick<Storage, 'getItem'> | null
}

function parseEnvBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return undefined
  const normalized = value.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1' || normalized === 'on') return true
  if (normalized === 'false' || normalized === '0' || normalized === 'off') return false
  return undefined
}

function readStorageOverrides(storage: Pick<Storage, 'getItem'> | null | undefined): Partial<FeatureFlags> {
  if (!storage) return {}
  try {
    const raw = storage.getItem(FEATURES_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const overrides: Partial<FeatureFlags> = {}
    for (const flag of Object.keys(DEFAULT_FEATURES) as FeatureFlag[]) {
      const value = (parsed as Record<string, unknown>)[flag]
      if (typeof value === 'boolean') overrides[flag] = value
    }
    return overrides
  } catch {
    return {}
  }
}

function defaultStorage(): Pick<Storage, 'getItem'> | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

function defaultEnv(): Record<string, unknown> {
  return (import.meta.env ?? {}) as Record<string, unknown>
}

export function getFeatureFlags(options: FeatureResolveOptions = {}): FeatureFlags {
  const env = options.env ?? defaultEnv()
  const storage = options.storage === undefined ? defaultStorage() : options.storage
  const flags: FeatureFlags = { ...DEFAULT_FEATURES }

  for (const flag of Object.keys(DEFAULT_FEATURES) as FeatureFlag[]) {
    const parsed = parseEnvBoolean(env[ENV_KEY_BY_FLAG[flag]])
    if (parsed !== undefined) flags[flag] = parsed
  }

  const overrides = readStorageOverrides(storage)
  return { ...flags, ...overrides }
}

export function isFeatureEnabled(flag: FeatureFlag, options?: FeatureResolveOptions): boolean {
  return getFeatureFlags(options)[flag]
}
