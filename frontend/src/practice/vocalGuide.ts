import { noteName, scaleStepToMidi, type ScaleName } from '../beatmaker/theory'

export type VocalGuideVowel = 'ooh' | 'aah' | 'mmm'
export type VocalGuideRegister = 'baritone' | 'tenor' | 'alto' | 'soprano'
export type VocalGuideStyle = 'hook' | 'post-punk' | 'ballad' | 'anthem'

export interface VocalGuideNote {
  id: string
  /** 16th-note step index from start of phrase (0..31). */
  step: number
  /** Duration in 16th-note steps. */
  durationSteps: number
  midi: number
  note: string
  lyric?: string
}

export interface VocalGuidePhrase {
  id: string
  style: VocalGuideStyle
  register: VocalGuideRegister
  root: number
  scale: ScaleName
  totalSteps: number
  notes: VocalGuideNote[]
}

export interface GenerateGuideOptions {
  root: number
  scale: ScaleName
  register: VocalGuideRegister
  style: VocalGuideStyle
  seed?: number
  lyricText?: string
}

export const REGISTER_RANGES: Record<VocalGuideRegister, { label: string; baseOctaveMidi: number; minMidi: number; maxMidi: number }> = {
  baritone: { label: 'Baritone (A2–E4)', baseOctaveMidi: 48, minMidi: 45, maxMidi: 64 },
  tenor: { label: 'Tenor (C3–G4)', baseOctaveMidi: 48, minMidi: 48, maxMidi: 67 },
  alto: { label: 'Alto (F3–C5)', baseOctaveMidi: 60, minMidi: 53, maxMidi: 72 },
  soprano: { label: 'Soprano (C4–G5)', baseOctaveMidi: 60, minMidi: 60, maxMidi: 79 },
}

export const VOWEL_FORMANTS: Record<VocalGuideVowel, { label: string; f1: number; f2: number; f3: number }> = {
  ooh: { label: 'Ooh (warm)', f1: 320, f2: 800, f3: 2500 },
  aah: { label: 'Aah (open)', f1: 700, f2: 1200, f3: 2600 },
  mmm: { label: 'Mmm (hum)', f1: 260, f2: 1000, f3: 2200 },
}

interface ContourTemplate {
  steps: ReadonlyArray<{ step: number; dur: number; degree: number }>
}

const STYLE_TEMPLATES: Record<VocalGuideStyle, ReadonlyArray<ContourTemplate>> = {
  hook: [
    {
      steps: [
        { step: 0, dur: 4, degree: 0 },
        { step: 4, dur: 2, degree: 2 },
        { step: 6, dur: 4, degree: 4 },
        { step: 10, dur: 2, degree: 3 },
        { step: 12, dur: 4, degree: 2 },
        { step: 16, dur: 4, degree: 4 },
        { step: 20, dur: 4, degree: 5 },
        { step: 24, dur: 6, degree: 4 },
      ],
    },
    {
      steps: [
        { step: 0, dur: 3, degree: 4 },
        { step: 3, dur: 3, degree: 2 },
        { step: 6, dur: 4, degree: 0 },
        { step: 12, dur: 2, degree: 2 },
        { step: 14, dur: 2, degree: 3 },
        { step: 16, dur: 6, degree: 4 },
        { step: 24, dur: 6, degree: 2 },
      ],
    },
  ],
  'post-punk': [
    {
      steps: [
        { step: 0, dur: 4, degree: 0 },
        { step: 4, dur: 4, degree: 0 },
        { step: 8, dur: 4, degree: 2 },
        { step: 12, dur: 4, degree: 1 },
        { step: 16, dur: 6, degree: 0 },
        { step: 22, dur: 4, degree: -1 },
        { step: 26, dur: 6, degree: 0 },
      ],
    },
    {
      steps: [
        { step: 0, dur: 6, degree: 2 },
        { step: 6, dur: 2, degree: 1 },
        { step: 8, dur: 6, degree: 0 },
        { step: 16, dur: 4, degree: 4 },
        { step: 20, dur: 4, degree: 2 },
        { step: 24, dur: 8, degree: 0 },
      ],
    },
  ],
  ballad: [
    {
      steps: [
        { step: 0, dur: 6, degree: 2 },
        { step: 6, dur: 2, degree: 3 },
        { step: 8, dur: 8, degree: 4 },
        { step: 16, dur: 6, degree: 5 },
        { step: 22, dur: 4, degree: 4 },
        { step: 26, dur: 6, degree: 2 },
      ],
    },
    {
      steps: [
        { step: 0, dur: 8, degree: 0 },
        { step: 8, dur: 4, degree: 2 },
        { step: 12, dur: 4, degree: 4 },
        { step: 16, dur: 8, degree: 3 },
        { step: 24, dur: 8, degree: 2 },
      ],
    },
  ],
  anthem: [
    {
      steps: [
        { step: 0, dur: 4, degree: 4 },
        { step: 4, dur: 4, degree: 4 },
        { step: 8, dur: 4, degree: 5 },
        { step: 12, dur: 4, degree: 7 },
        { step: 16, dur: 6, degree: 6 },
        { step: 22, dur: 4, degree: 4 },
        { step: 26, dur: 6, degree: 7 },
      ],
    },
    {
      steps: [
        { step: 0, dur: 4, degree: 0 },
        { step: 4, dur: 4, degree: 4 },
        { step: 8, dur: 6, degree: 7 },
        { step: 16, dur: 4, degree: 6 },
        { step: 20, dur: 4, degree: 5 },
        { step: 24, dur: 8, degree: 4 },
      ],
    },
  ],
}

function clampToRegister(midi: number, minMidi: number, maxMidi: number): number {
  let value = midi
  while (value < minMidi) value += 12
  while (value > maxMidi) value -= 12
  return Math.max(minMidi, Math.min(maxMidi, value))
}

function splitLyrics(text?: string): string[] {
  if (!text) return []
  return text.trim().split(/\s+/).filter(Boolean)
}

export function generateVocalGuidePhrase(options: GenerateGuideOptions): VocalGuidePhrase {
  const { root, scale, register, style, seed = 0, lyricText } = options
  const templates = STYLE_TEMPLATES[style]
  const safeSeed = Math.abs(Math.floor(seed))
  const template = templates[safeSeed % templates.length]
  const range = REGISTER_RANGES[register]
  const degreeOffset = Math.floor(safeSeed / templates.length) % 3 === 1 ? 2 : 0
  const words = splitLyrics(lyricText)

  const notes: VocalGuideNote[] = template.steps.map((slot, index) => {
    const rawMidi = scaleStepToMidi(slot.degree + degreeOffset, root, scale, range.baseOctaveMidi)
    const midi = clampToRegister(rawMidi, range.minMidi, range.maxMidi)
    return {
      id: `vg-${safeSeed}-${index}`,
      step: slot.step,
      durationSteps: slot.dur,
      midi,
      note: noteName(midi),
      lyric: words[index],
    }
  })

  return {
    id: `guide-${style}-${register}-${safeSeed}`,
    style,
    register,
    root,
    scale,
    totalSteps: 32,
    notes,
  }
}

export function shiftGuideNote(phrase: VocalGuidePhrase, noteId: string, semitones: number): VocalGuidePhrase {
  const range = REGISTER_RANGES[phrase.register]
  return {
    ...phrase,
    notes: phrase.notes.map((item) => {
      if (item.id !== noteId) return item
      const midi = Math.max(range.minMidi - 5, Math.min(range.maxMidi + 5, item.midi + semitones))
      return { ...item, midi, note: noteName(midi) }
    }),
  }
}

export function applyLyricsToPhrase(phrase: VocalGuidePhrase, lyricText: string): VocalGuidePhrase {
  const words = splitLyrics(lyricText)
  return {
    ...phrase,
    notes: phrase.notes.map((item, idx) => ({ ...item, lyric: words[idx] })),
  }
}
