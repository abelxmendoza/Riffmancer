import type { KeyboardMode } from './input/keymap'
import { getGenre, variationLibraryFor, type GenreDefinition, type SynthPatch } from './genres'
import { parseDrumPattern, type DrumGrid } from './pattern'
import type { Variation } from './conductor'
import { SCALES, type ScaleName } from './theory'
import type { MixPart, SynthPart } from './engine/types'
import { scoreArrangement } from './arrangement/compatibility'
import { generatePart, generateSong } from './arrangement/generator'
import type { Arrangement, ArrangementPart } from './arrangement/types'

/** Everything about the current beat. Saved in the browser so work survives a reload. */
export interface Session {
  version: 2
  genreId: string
  bpm: number
  swing: number
  root: number
  scale: ScaleName
  variation: Variation
  grids: Record<Variation, DrumGrid>
  progression: number[]
  /** Imported bassline (Stem Lab transcription) overriding the genre bass pattern. */
  bassPattern?: string
  /** Chord-rhythm override (Next-song variation). */
  chordsPattern?: string
  /** Where pattern overrides came from: Stem Lab import vs Next-song variation. */
  patternSource?: 'import' | 'next'
  parts: { drums: boolean; bass: boolean; chords: boolean }
  levels: Record<MixPart, number>
  patches: Record<SynthPart, SynthPatch>
  keyboard: { mode: KeyboardMode; splitNote: number; scaleLock: boolean }
  arrangement: Arrangement
  pendingArrangement?: Arrangement
  pendingKind?: 'song' | 'part'
  history: Arrangement[]
  seed: number
}

export interface VariationUpdate {
  session: Session
  error?: string
}

type LegacySession = Omit<Session, 'version' | 'arrangement' | 'history' | 'seed'> & { version: 1 | 2 }

export const DEFAULT_LEVELS: Record<MixPart, number> = { drums: 0.9, bass: 0.85, chords: 0.75, lead: 0.8 }

export function sessionForGenre(genre: GenreDefinition, previous?: Session): Session {
  const arrangement = defaultArrangement(genre)
  return {
    version: 2,
    genreId: genre.id,
    bpm: genre.bpm.default,
    swing: genre.swing,
    root: genre.key.root,
    scale: genre.key.scale,
    variation: 'main',
    grids: { main: parseDrumPattern(genre.drums.main), alt: parseDrumPattern(genre.drums.alt) },
    progression: [...genre.progression],
    parts: previous?.parts ?? { drums: true, bass: true, chords: true },
    levels: previous?.levels ?? { ...DEFAULT_LEVELS },
    patches: { bass: genre.sounds.bass, chords: genre.sounds.chords, lead: genre.sounds.lead },
    keyboard: previous?.keyboard ?? { mode: 'band', splitNote: 60, scaleLock: true },
    arrangement,
    history: [],
    seed: 0,
  }
}

const STORAGE_KEY = 'riffmancer.beatmaker.session'

function isSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<Session>
  return candidate.version === 2
    && typeof candidate.genreId === 'string'
    && typeof candidate.bpm === 'number'
    && typeof candidate.root === 'number'
    && typeof candidate.scale === 'string' && candidate.scale in SCALES
    && Array.isArray(candidate.progression)
    && Boolean(candidate.grids?.main && candidate.grids?.alt)
    && Boolean(candidate.patches?.lead && candidate.patches?.bass && candidate.patches?.chords)
    && Boolean(candidate.keyboard && candidate.parts && candidate.levels)
    && Boolean(candidate.arrangement && Array.isArray(candidate.history))
}

function isLegacyCompatible(value: unknown): value is LegacySession {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<Omit<Session, 'version'>> & { version?: number }
  return (candidate.version === 1 || candidate.version === 2)
    && typeof candidate.genreId === 'string'
    && typeof candidate.bpm === 'number'
    && typeof candidate.root === 'number'
    && typeof candidate.scale === 'string' && candidate.scale in SCALES
    && Array.isArray(candidate.progression)
    && Boolean(candidate.grids?.main && candidate.grids?.alt)
    && Boolean(candidate.patches?.lead && candidate.patches?.bass && candidate.patches?.chords)
    && Boolean(candidate.keyboard && candidate.parts && candidate.levels)
}

export function loadSession(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Session {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isSession(parsed)) return parsed
      if (isLegacyCompatible(parsed)) return migrateLegacy(parsed)
    }
  } catch {
    // Corrupt or blocked storage: fall through to a fresh session.
  }
  return sessionForGenre(getGenre('post-punk'))
}

export function queueSongVariation(session: Session, playing: boolean): VariationUpdate {
  const seed = session.seed + 1
  const result = generateSong(getGenre(session.genreId), seed, recentIds(session))
  if (!result.ok) return { session, error: result.reason }
  if (playing) return { session: { ...session, seed, pendingArrangement: result.arrangement, pendingKind: 'song' } }
  return { session: commitArrangement(session, result.arrangement, seed, true) }
}

export function queuePartVariation(session: Session, part: ArrangementPart, playing: boolean): VariationUpdate {
  const seed = session.seed + 1
  const base = session.pendingArrangement ?? session.arrangement
  const result = generatePart(getGenre(session.genreId), base, part, seed, recentIds(session))
  if (!result.ok) return { session, error: result.reason }
  if (playing) {
    return {
      session: {
        ...session,
        seed,
        pendingArrangement: result.arrangement,
        pendingKind: session.pendingKind === 'song' ? 'song' : 'part',
      },
    }
  }
  return { session: commitArrangement(session, result.arrangement, seed, false) }
}

export function activatePending(session: Session): Session {
  if (!session.pendingArrangement) return session
  return commitArrangement(session, session.pendingArrangement, session.seed, session.pendingKind === 'song')
}

/** Always stages a generated song variation as a preview without replacing the active arrangement. */
export function previewSongVariation(session: Session): VariationUpdate {
  return queueSongVariation(session, true)
}

/** Always stages a generated part variation as a preview without replacing the active arrangement. */
export function previewPartVariation(session: Session, part: ArrangementPart): VariationUpdate {
  return queuePartVariation(session, part, true)
}

/** Discards the staged variation preview, leaving the active arrangement untouched. */
export function discardPending(session: Session): Session {
  if (!session.pendingArrangement && !session.pendingKind) return session
  return { ...session, pendingArrangement: undefined, pendingKind: undefined }
}

/** Commits a manual arrangement edit (reorder, bars, phrases, add/remove section) with undo history. */
export function applyEditedArrangement(session: Session, next: Arrangement): Session {
  return commitArrangement(session, next, session.seed, false)
}

/** Restores a specific snapshot from arrangement history by index, saving the current arrangement first. */
export function restoreHistoryAt(session: Session, index: number): Session {
  const target = session.history[index]
  if (!target) return session
  const nextHistory = session.history.filter((_, i) => i !== index)
  return syncArrangement(
    {
      ...session,
      history: [...nextHistory, session.arrangement].slice(-10),
      pendingArrangement: undefined,
      pendingKind: undefined,
    },
    target,
  )
}

export function previousArrangement(session: Session): Session {
  const previous = session.history.at(-1)
  if (!previous) return session
  return syncArrangement({ ...session, history: session.history.slice(0, -1), pendingArrangement: undefined, pendingKind: undefined }, previous)
}

export function saveSession(session: Session, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    // Storage full or blocked: the beat still plays, it just won't survive a reload.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

function defaultArrangement(genre: GenreDefinition): Arrangement {
  const library = variationLibraryFor(genre)
  const progression = library.progressions[0]
  const sections = library.structures[0]?.sections.map((section) => ({ ...section })) ?? []
  const arrangement: Arrangement = {
    id: `${genre.id}-default`, seed: 0, genreId: genre.id, bpm: genre.bpm.default,
    root: genre.key.root, scale: genre.key.scale,
    progressionId: progression.id, progression: [...progression.degrees],
    structureId: library.structures[0]?.id ?? 'legacy', sections,
    compatibility: { score: 0, compatible: false, hardFailures: [], findings: [] },
  }
  arrangement.compatibility = scoreArrangement(genre, arrangement)
  return arrangement
}

function migrateLegacy(legacy: LegacySession): Session {
  const base = sessionForGenre(getGenre(legacy.genreId))
  const arrangement: Arrangement = {
    ...base.arrangement,
    id: `${legacy.genreId}-migrated`, bpm: legacy.bpm, root: legacy.root, scale: legacy.scale,
    progressionId: 'migrated-progression', progression: [...legacy.progression],
  }
  arrangement.compatibility = scoreArrangement(getGenre(legacy.genreId), arrangement)
  return {
    ...base,
    ...legacy,
    version: 2,
    arrangement,
    pendingArrangement: undefined,
    pendingKind: undefined,
    history: [],
    seed: 0,
  }
}

function recentIds(session: Session): string[] {
  return [session.arrangement.id, ...(session.pendingArrangement ? [session.pendingArrangement.id] : []), ...session.history.map((item) => item.id)]
}

function commitArrangement(session: Session, arrangement: Arrangement, seed: number, resetPatches: boolean): Session {
  const genre = getGenre(arrangement.genreId)
  const next = syncArrangement({
    ...session,
    seed,
    history: [...session.history, session.arrangement].slice(-10),
    pendingArrangement: undefined,
    pendingKind: undefined,
    ...(resetPatches ? { patches: { bass: genre.sounds.bass, chords: genre.sounds.chords, lead: genre.sounds.lead } } : {}),
  }, arrangement)
  return next
}

function syncArrangement(session: Session, arrangement: Arrangement): Session {
  return {
    ...session,
    genreId: arrangement.genreId,
    bpm: arrangement.bpm,
    root: arrangement.root,
    scale: arrangement.scale,
    progression: [...arrangement.progression],
    arrangement,
  }
}
