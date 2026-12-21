import type { GenreDefinition } from '../beatmaker/genres'
import { pick, type Random } from './random'
import type { SoundPart } from './sound'
import type { StructureItem } from './generate'

/**
 * Sound palettes: for each genre, several believable choices per part, in the same plain words
 * a person types ("picked bass, distorted"). The "Next" button and new songs draw from these, so
 * every press can land on a different band: real recorded bass, guitars, keys and drum kits mixed
 * with synths where the genre calls for them.
 */
export type Palette = Record<SoundPart, string[]>

export const PALETTES: Record<string, Palette> = {
  // Acoustic: the chords are always an acoustic guitar (steel or nylon), the rest stays unplugged.
  acoustic: {
    bass: ['upright bass', 'upright bass, warm', 'bass guitar, warm, soft', 'fretless bass, warm'],
    chords: ['acoustic guitar', 'acoustic guitar, bright', 'acoustic guitar, warm', 'nylon guitar', 'nylon guitar, warm'],
    lead: ['nylon guitar, high', 'piano, soft', 'acoustic guitar, high, bright', 'violin, soft', 'flute, soft'],
    drums: ['acoustic kit, roomy', 'live drums, roomy', 'acoustic kit, dry'],
  },
  'post-punk': {
    bass: ['post punk bass', 'post punk bass, fuzzy', 'picked bass, punchy', 'post punk bass, dark, echoey', 'bass guitar, dark', 'fuzz bass', 'synth bass, dark', 'fretless bass, spacey'],
    chords: ['clean guitar, wide, echoey', 'clean guitar, spacey, dark', 'distorted guitar, thin', 'synth strings, dark', 'organ, thin', 'pad, dark, spacey', 'chorused clean guitars, dark'],
    lead: ['clean guitar, echoey', 'bells, spacey', 'saw lead, dark', 'clean guitar, chorused, high', 'saw lead, thin, echoey', 'synth strings, high'],
    drums: ['live drums, dry, punchy', 'drum machine, roomy', 'live drums, roomy', 'drum machine, thin', '808 drums, dry'],
  },
  // Goth club: cold synths and drum machines, chorused guitars only where the genre allows them.
  darkwave: {
    bass: ['synth bass, punchy, dark', 'post punk bass, dark, echoey', 'acid bass, dark', 'synth bass, plucky, dark', 'post punk bass, chorused'],
    chords: ['pad, dark, wide', 'synth strings, dark', 'chorused clean guitars, spacey, dark', 'synth stabs, dark', 'choir, dark, spacey'],
    lead: ['saw lead, dark, echoey', 'saw lead, thin, echoey', 'clean guitar, echoey', 'bells, spacey, dark', 'pluck, echoey, dark'],
    drums: ['drum machine, dry, punchy', 'drum machine, roomy', '808 drums, punchy', 'drum machine, punchy, roomy'],
  },
  ebm: {
    bass: ['acid bass, distorted', 'synth bass, distorted, plucky', 'synth bass, punchy, dark', 'acid bass, dark'],
    chords: ['synth stabs, distorted, dark', 'synth stabs, dark', 'pad, dark', 'synth strings, dark'],
    lead: ['saw lead, distorted', 'saw lead, thin, dark', 'pluck, dark', 'saw lead, dark, echoey'],
    drums: ['drum machine, distorted, dry, punchy', 'drum machine, punchy, dry', '808 drums, distorted'],
  },
  darksynth: {
    bass: ['reese bass, distorted', 'synth bass, distorted, fat', 'reese bass, dark, wide', 'synth bass, punchy, dark'],
    chords: ['pad, dark, wide', 'synth stabs, distorted, dark', 'synth strings, dark, wide', 'pad, dark, spacey'],
    lead: ['supersaw lead, echoey, wide', 'saw lead, distorted, echoey', 'pluck, dark, echoey', 'saw lead, dark, wide'],
    drums: ['drum machine, roomy, punchy', '808 drums, punchy, roomy', 'drum machine, distorted, punchy'],
  },
  metal: {
    bass: ['picked bass, distorted', 'bass guitar, distorted, dark', 'fuzz bass, fat', 'picked bass, dark'],
    chords: ['distorted guitar, fat', 'palm-muted guitar, heavy', 'distorted guitar, dark, wide', 'guitar, punchy', 'distorted guitar, dry'],
    lead: ['guitar solo', 'guitar solo, spacey', 'choir, dark', 'strings, dark', 'organ, distorted', 'violin, dark'],
    drums: ['live drums, punchy, dry', 'live drums, roomy, fat', 'live drums, trashy, punchy'],
  },
  punk: {
    bass: ['picked bass, punchy', 'picked bass, distorted', 'bass guitar, bright', 'fuzz bass'],
    chords: ['distorted guitar, punchy', 'guitar, bright', 'distorted guitar, thin', 'palm-muted guitar', 'distorted guitar, roomy'],
    lead: ['guitar solo, dry', 'organ', 'clean guitar, bright', 'distorted guitar, thin', 'piano, bright'],
    drums: ['live drums, punchy', 'live drums, trashy, roomy', 'live drums, dry'],
  },
  'drum-and-bass': {
    bass: ['reese bass', 'sub bass', 'wobble bass', 'reese bass, wide', 'upright bass, dark', 'fuzz bass'],
    chords: ['pad, spacey', 'electric piano, spacey', 'strings, dark', 'choir, spacey', 'synth stabs', 'piano, spacey'],
    lead: ['bells, echoey', 'flute, spacey', 'saw lead', 'pluck, echoey', 'vibraphone, echoey', 'saxophone, spacey'],
    drums: ['breakbeat drums', 'breakbeat drums, punchy', 'drum machine, punchy', 'live drums, dry, punchy'],
  },
  reggaeton: {
    bass: ['808 bass', 'sub bass', '808 bass, distorted', 'bass guitar, dark', 'synth bass, plucky'],
    chords: ['nylon guitar', 'piano', 'electric piano', 'synth stabs', 'pad, wide', 'acoustic guitar'],
    lead: ['marimba', 'saw lead', 'flute', 'pluck, echoey', 'steel drums', 'trumpet', 'nylon guitar, echoey'],
    drums: ['808 drums', 'drum machine, punchy', '808 drums, dry', 'drum machine, roomy'],
  },
  'boom-bap': {
    bass: ['upright bass', 'bass guitar, dark', 'sub bass', 'fretless bass'],
    chords: ['electric piano, thin', 'piano, thin', 'strings, thin', 'organ, soft', 'nylon guitar, thin', 'vibraphone'],
    lead: ['flute, soft', 'vibraphone', 'saxophone', 'bells, thin', 'trumpet, thin', 'clean guitar, thin'],
    drums: ['breakbeat drums, thin', 'live drums, thin, dry', 'drum machine, thin', '808 drums'],
  },
  house: {
    bass: ['synth bass', 'acid bass', 'sub bass', 'slap bass', 'bass guitar, plucky'],
    chords: ['piano, bright', 'organ', 'electric piano', 'synth stabs', 'strings', 'choir'],
    lead: ['pluck', 'bells', 'saw lead', 'saxophone', 'marimba', 'trumpet'],
    drums: ['drum machine, punchy', 'drum machine, roomy', '808 drums', 'live drums, dry'],
  },
}

const GENERIC: Palette = {
  bass: ['bass guitar', 'picked bass', 'synth bass', 'sub bass', 'upright bass'],
  chords: ['clean guitar', 'distorted guitar', 'piano', 'electric piano', 'pad', 'strings', 'organ'],
  lead: ['bells', 'saw lead', 'flute', 'guitar solo', 'violin', 'saxophone'],
  drums: ['live drums', 'drum machine', '808 drums', 'breakbeat drums'],
}

/**
 * dB added to a part whose sound came from the palette. The word-built synth pads and leads sit
 * 10-20 dB under a goth club bass and kick, so they vanish; this lifts them to where they're heard.
 */
export const PALETTE_TRIM: Record<string, Partial<Record<'bass' | 'chords' | 'lead', number>>> = {
  darkwave: { chords: 7, lead: 6, bass: -2 },
  ebm: { chords: 1, lead: 1 },
  darksynth: { chords: 9, lead: 7, bass: -3 },
  'post-punk': { chords: 3, lead: 3 },
  // A strummed acoustic sample is quieter than a held synth chord: lift it to sit with the band.
  acoustic: { chords: 6, lead: 3, bass: 2 },
}

export function paletteFor(genreId: string): Palette {
  return PALETTES[genreId] ?? GENERIC
}

/** One choice per part. `avoid` holds the current choices, so the next pick sounds different. */
export function pickSounds(genreId: string, random: Random, avoid: Partial<Record<SoundPart, string>> = {}): Record<SoundPart, string> {
  const palette = paletteFor(genreId)
  const choose = (part: SoundPart) => {
    const options = palette[part].filter((option) => option !== avoid[part])
    return pick(random, options.length ? options : palette[part])
  }
  return { bass: choose('bass'), chords: choose('chords'), lead: choose('lead'), drums: choose('drums') }
}

/** A tempo anywhere in the genre's range, so two songs in a row don't share a pulse. */
export function pickTempo(genre: GenreDefinition, random: Random, avoid?: number): number {
  const { min, max } = genre.bpm
  for (let tries = 0; tries < 6; tries += 1) {
    const bpm = Math.round(min + random() * (max - min))
    if (avoid === undefined || Math.abs(bpm - avoid) >= Math.min(8, (max - min) / 3)) return bpm
  }
  return Math.round(min + random() * (max - min))
}

export function pickRoot(random: Random, avoid?: number): number {
  const root = Math.floor(random() * 12) % 12
  return root === avoid ? (root + 5) % 12 : root
}

/**
 * The genre's song shape with some changes: a longer or shorter intro, the bridge dropped or
 * swapped, a last double chorus. Same genre, different journey.
 */
export function varyStructure(base: StructureItem[], random: Random): StructureItem[] {
  const shape = base.map((item) => ({ ...item }))
  if (shape[0]?.kind === 'intro') shape[0].bars = pick(random, [2, 4, 8].filter((bars) => bars <= Math.max(4, shape[0].bars * 2)))
  const middle = shape.findIndex((item) => item.kind === 'bridge' || item.kind === 'breakdown' || item.kind === 'break')
  const roll = random()
  if (middle > 0 && roll < 0.3) shape.splice(middle, 1)
  else if (middle > 0 && roll < 0.6) shape[middle] = { ...shape[middle], kind: shape[middle].kind === 'bridge' ? 'breakdown' : 'bridge' }
  const lastLoud = shape.map((item) => item.kind).lastIndexOf(shape.some((item) => item.kind === 'drop') ? 'drop' : 'chorus')
  if (lastLoud > 0 && random() < 0.4) shape.splice(lastLoud + 1, 0, { ...shape[lastLoud] })
  return shape
}
