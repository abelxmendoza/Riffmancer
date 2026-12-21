import { inScale, scaleStepToMidi, snapToScale, type ScaleName } from './theory'

export type InstrumentView = 'keyboard' | 'guitar' | 'bass'
export type FretboardInstrument = 'guitar' | 'bass'
export type FretboardPlayMode = 'notes' | 'power'

export type TuningId =
  | 'guitar-standard'
  | 'guitar-drop-d'
  | 'guitar-drop-c'
  | 'bass-standard'
  | 'bass-drop-d'
  | 'bass-5-string'

export interface TuningDefinition {
  id: TuningId
  instrument: FretboardInstrument
  name: string
  /** Open string MIDI notes from highest pitch string (top of TAB) to lowest pitch string (bottom). */
  strings: readonly number[]
  /** Open string labels matching `strings` order. */
  labels: readonly string[]
}

export interface FretPosition {
  stringIndex: number
  fret: number
}

export const FRET_COUNT = 15
export const FRET_INLAYS = new Set([3, 5, 7, 9, 12, 15])
export const DOUBLE_INLAYS = new Set([12])

export const TUNINGS: readonly TuningDefinition[] = [
  {
    id: 'guitar-standard',
    instrument: 'guitar',
    name: 'Standard (E A D G B e)',
    strings: [64, 59, 55, 50, 45, 40],
    labels: ['e', 'B', 'G', 'D', 'A', 'E'],
  },
  {
    id: 'guitar-drop-d',
    instrument: 'guitar',
    name: 'Drop D (D A D G B e)',
    strings: [64, 59, 55, 50, 45, 38],
    labels: ['e', 'B', 'G', 'D', 'A', 'D'],
  },
  {
    id: 'guitar-drop-c',
    instrument: 'guitar',
    name: 'Drop C (C G C F A d)',
    strings: [62, 57, 53, 48, 43, 36],
    labels: ['d', 'A', 'F', 'C', 'G', 'C'],
  },
  {
    id: 'bass-standard',
    instrument: 'bass',
    name: 'Standard (E A D G)',
    strings: [43, 38, 33, 28],
    labels: ['G', 'D', 'A', 'E'],
  },
  {
    id: 'bass-drop-d',
    instrument: 'bass',
    name: 'Drop D (D A D G)',
    strings: [43, 38, 33, 26],
    labels: ['G', 'D', 'A', 'D'],
  },
  {
    id: 'bass-5-string',
    instrument: 'bass',
    name: '5-String (B E A D G)',
    strings: [43, 38, 33, 28, 23],
    labels: ['G', 'D', 'A', 'E', 'B'],
  },
] as const

export function getTuning(id: TuningId): TuningDefinition {
  return TUNINGS.find((tuning) => tuning.id === id) ?? TUNINGS[0]
}

export function tuningsFor(instrument: FretboardInstrument): TuningDefinition[] {
  return TUNINGS.filter((tuning) => tuning.instrument === instrument)
}

export function defaultTuningFor(instrument: FretboardInstrument): TuningId {
  return instrument === 'bass' ? 'bass-standard' : 'guitar-standard'
}

export function midiForFret(tuning: TuningDefinition, stringIndex: number, fret: number): number {
  const open = tuning.strings[stringIndex] ?? tuning.strings[0]
  return open + fret
}

/** Resolves a fret press to a MIDI note, snapping to the song's scale when scaleLock is enabled. */
export function resolveFretMidi(
  tuning: TuningDefinition,
  stringIndex: number,
  fret: number,
  root: number,
  scale: ScaleName,
  scaleLock: boolean,
): number {
  const raw = midiForFret(tuning, stringIndex, fret)
  return scaleLock ? snapToScale(raw, root, scale) : raw
}

/** Finds every `(stringIndex, fret)` position on the neck that matches `midi`. */
export function positionsForMidi(tuning: TuningDefinition, midi: number, maxFret = FRET_COUNT): FretPosition[] {
  const matches: FretPosition[] = []
  for (let stringIndex = 0; stringIndex < tuning.strings.length; stringIndex++) {
    const fret = midi - tuning.strings[stringIndex]
    if (fret >= 0 && fret <= maxFret) {
      matches.push({ stringIndex, fret })
    }
  }
  return matches
}

/** Returns the 1-based scale degree (1–7) if `midi` is in the scale, or undefined if outside. */
export function scaleDegreeForMidi(midi: number, root: number, scale: ScaleName): number | undefined {
  if (!inScale(midi, root, scale)) return undefined
  const pitchClass = ((midi % 12) + 12) % 12
  for (let step = 0; step < 7; step++) {
    const stepPc = ((scaleStepToMidi(step, root, scale, 48) % 12) + 12) % 12
    if (stepPc === pitchClass) return step + 1
  }
  return undefined
}

export interface PowerChordShape {
  notes: number[]
  positions: FretPosition[]
  degree?: number
}

/**
 * Builds a playable guitar/bass power chord rooted at `(stringIndex, fret)`.
 * Automatically adapts fret offsets for drop tunings (e.g., Drop D 1-finger power chords!).
 */
export function powerChordForFret(
  tuning: TuningDefinition,
  stringIndex: number,
  fret: number,
  root: number,
  scale: ScaleName,
  scaleLock: boolean,
  maxFret = FRET_COUNT,
): PowerChordShape {
  const rootMidi = resolveFretMidi(tuning, stringIndex, fret, root, scale, scaleLock)
  const resolvedRootFret = Math.max(0, Math.min(maxFret, rootMidi - tuning.strings[stringIndex]))
  const targets = tuning.instrument === 'guitar'
    ? [rootMidi, rootMidi + 7, rootMidi + 12]
    : [rootMidi, rootMidi + 7]

  const positions: FretPosition[] = [{ stringIndex, fret: resolvedRootFret }]
  const notes: number[] = [rootMidi]

  for (let offset = 1; offset < targets.length; offset++) {
    const nextString = stringIndex - offset
    const targetMidi = targets[offset]
    if (nextString >= 0) {
      const nextFret = targetMidi - tuning.strings[nextString]
      if (nextFret >= 0 && nextFret <= maxFret) {
        positions.push({ stringIndex: nextString, fret: nextFret })
      }
    }
    notes.push(targetMidi)
  }

  return {
    notes,
    positions,
    degree: scaleDegreeForMidi(rootMidi, root, scale),
  }
}

/**
 * QWERTY rows mapped directly to 4 adjacent strings (top-to-bottom = higher-to-lower string).
 * Moving right along a row moves up 1 fret from `fretOffset`.
 */
export const QWERTY_STRING_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/'],
]

export function mapComputerKeyToFret(
  key: string,
  tuning: TuningDefinition,
  fretOffset = 0,
  maxFret = FRET_COUNT,
): FretPosition | undefined {
  const lower = key.toLowerCase()
  const rowCount = Math.min(QWERTY_STRING_ROWS.length, tuning.strings.length)
  // Align the 4 QWERTY rows with the lowest 4 strings (e.g., G-D-A-E on 6-string guitar or all 4 on bass).
  const firstStringIndex = tuning.strings.length - rowCount
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
    const colIndex = QWERTY_STRING_ROWS[rowIndex].indexOf(lower)
    if (colIndex >= 0) {
      const fret = fretOffset + colIndex
      if (fret < 0 || fret > maxFret) return undefined
      return { stringIndex: firstStringIndex + rowIndex, fret }
    }
  }
  return undefined
}
