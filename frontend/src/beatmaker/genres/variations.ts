import type { DrumPatternText, GenreVariationLibrary } from './types'

interface PhraseInput<T> {
  id: string
  label: string
  pattern: T
}

interface VariationInput {
  progressions: Array<{ id: string; label: string; degrees: number[] }>
  drums: Array<PhraseInput<DrumPatternText>>
  bass: Array<PhraseInput<string>>
  riffs: Array<PhraseInput<string>>
  chords: Array<PhraseInput<string>>
}

/** Builds the two guided song forms shared by the primary genre phrase libraries. */
export function variationLibrary(input: VariationInput): GenreVariationLibrary {
  const section = (kind: 'intro' | 'verse' | 'chorus' | 'bridge' | 'break' | 'outro', choice: 0 | 1, breakdown = false) => ({
    kind,
    bars: kind === 'intro' || kind === 'outro' ? 2 : 4,
    drums: input.drums[choice].id,
    bass: input.bass[choice].id,
    riff: input.riffs[choice].id,
    chords: input.chords[choice].id,
    ...(breakdown ? { breakdown: true } : {}),
  })
  return {
    ...input,
    structures: [
      {
        id: 'verse-chorus-drive',
        label: 'Verse / chorus drive',
        sections: [section('intro', 0), section('verse', 0), section('chorus', 1), section('verse', 0), section('chorus', 1), section('outro', 0)],
      },
      {
        id: 'break-and-return',
        label: 'Break and return',
        sections: [section('intro', 1), section('verse', 1), section('chorus', 0), section('break', 1, true), section('chorus', 0), section('outro', 1)],
      },
    ],
  }
}
