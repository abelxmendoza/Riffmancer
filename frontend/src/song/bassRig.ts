import type { SynthPatch } from '../beatmaker/genres'

/**
 * Bass rigs: a bass (by how it's built, not by brand) through an amp. The bass sets the recorded
 * instrument and the tone the pickups give; the amp adds drive, compression and the cabinet.
 * Pure data and helpers; the edit lives in song/edit.ts ('bass_rig').
 */

export type BassModelId = 'p-style' | 'j-style' | 'active-five' | 'pick' | 'slap' | 'fretless' | 'upright' | 'synth'
export type BassAmpId = 'di' | 'tube' | 'grind' | 'fuzz' | 'sub'

export interface BassModel {
  id: BassModelId
  name: string
  /** What makes it sound like it does: pickups, electronics, strings, how it's played. */
  recipe: string
  /** Who reaches for it. */
  goodFor: string
  /** Five strings reach down to low B. */
  strings: 4 | 5
  patch: Partial<SynthPatch>
}

export interface BassAmp {
  id: BassAmpId
  name: string
  about: string
  patch: Partial<SynthPatch>
}

export const BASS_MODELS: BassModel[] = [
  { id: 'p-style', name: 'P-style', strings: 4, goodFor: 'Punk, rock, post-punk, Motown', recipe: 'One split-coil pickup in the middle, passive, long scale. Thick, punchy mids that sit under guitars.', patch: { sample: 'electric_bass_finger', cutoff: 1700, filterEnv: 1.4, filterDecay: 0.12, attack: 0.003, decay: 0.35, sustain: 0.55, release: 0.14, pick: 0.2 } },
  { id: 'j-style', name: 'J-style', strings: 4, goodFor: 'Funk, indie, reggaeton, pop', recipe: 'Two single-coil pickups (neck and bridge), passive. Brighter and more growly, with a slight mid scoop.', patch: { sample: 'electric_bass_finger', cutoff: 2600, filterEnv: 1.8, filterDecay: 0.1, attack: 0.003, decay: 0.32, sustain: 0.5, release: 0.14, pick: 0.35 } },
  { id: 'active-five', name: 'Active 5-string', strings: 5, goodFor: 'Metal, djent, modern rock, drum and bass', recipe: 'Two humbuckers near the bridge, active preamp, 35-inch scale, low B string. Tight, even, hi-fi.', patch: { sample: 'electric_bass_finger', cutoff: 3400, filterEnv: 1.2, filterDecay: 0.08, attack: 0.002, decay: 0.3, sustain: 0.6, release: 0.1, pick: 0.45, compress: 0.4 } },
  { id: 'pick', name: 'Played with a pick', strings: 4, goodFor: 'Punk, post-punk, goth', recipe: 'Any electric bass played with a pick near the bridge: a hard, clicky attack that cuts through.', patch: { sample: 'electric_bass_pick', cutoff: 2400, filterEnv: 2, filterDecay: 0.08, attack: 0.002, decay: 0.3, sustain: 0.5, release: 0.1, pick: 0.7 } },
  { id: 'slap', name: 'Slap', strings: 4, goodFor: 'Funk, nu-metal, disco', recipe: 'Thumb slaps and finger pops, usually on a bright two-pickup bass. Very percussive.', patch: { sample: 'slap_bass_1', cutoff: 3000, filterEnv: 2.2, filterDecay: 0.08, attack: 0.002, decay: 0.28, sustain: 0.4, release: 0.1, pick: 0.6 } },
  { id: 'fretless', name: 'Fretless', strings: 4, goodFor: 'Ambient, jazz-fusion, dream pop', recipe: 'No frets, so notes slide and sing. Soft attack, a vocal "mwah".', patch: { sample: 'fretless_bass', cutoff: 1500, filterEnv: 0.6, filterDecay: 0.15, attack: 0.01, decay: 0.5, sustain: 0.65, release: 0.2, glide: 0.04 } },
  { id: 'upright', name: 'Upright', strings: 4, goodFor: 'Jazz, rockabilly, lo-fi', recipe: 'The big acoustic double bass, plucked. Woody and round, short notes.', patch: { sample: 'acoustic_bass', cutoff: 1100, filterEnv: 1, filterDecay: 0.1, attack: 0.01, decay: 0.5, sustain: 0.2, release: 0.3 } },
  { id: 'synth', name: 'Synth bass', strings: 5, goodFor: 'Darkwave, EBM, synthwave, phonk', recipe: 'An analog-style synth: a sawtooth through a resonant low-pass filter that snaps open on each note.', patch: { sample: undefined, wave: 'sawtooth', cutoff: 900, resonance: 4, filterEnv: 2, filterDecay: 0.2, attack: 0.003, decay: 0.3, sustain: 0.6, release: 0.12, glide: 0.03 } },
]

export const BASS_AMPS: BassAmp[] = [
  { id: 'di', name: 'Clean DI', about: 'Straight into the desk: clear and full, no drive.', patch: { drive: 0, driveMix: 1, compress: 0.3, cab: false, reverb: 0.03, chorus: 0 } },
  { id: 'tube', name: 'Tube head', about: 'A big all-tube head into an 8x10 cabinet: warm, fat, a little hairy when pushed.', patch: { drive: 0.25, driveType: 'overdrive', driveTone: 0.45, driveMix: 0.8, compress: 0.45, cab: true, ampTight: 0, reverb: 0.04, chorus: 0 } },
  { id: 'grind', name: 'Grind (clean blend)', about: 'Modern metal tone: distortion on the top, the clean low end blended underneath so it stays tight.', patch: { drive: 0.6, driveType: 'distortion', driveTone: 0.65, driveMix: 0.5, compress: 0.55, cab: true, ampTight: 0, reverb: 0.02, chorus: 0 } },
  { id: 'fuzz', name: 'Fuzz', about: 'Buzzy, broken-up fuzz pedal: doom, stoner, garage punk.', patch: { drive: 0.75, driveType: 'fuzz', driveTone: 0.45, driveMix: 0.75, compress: 0.3, cab: true, ampTight: 0, reverb: 0.04, chorus: 0 } },
  { id: 'sub', name: 'Chorus and sub', about: 'Chorused and deep, the post-punk and goth bass sound.', patch: { drive: 0.1, driveType: 'overdrive', driveTone: 0.6, driveMix: 0.5, compress: 0.4, cab: false, chorus: 0.55, reverb: 0.08 } },
]

export const getBassModel = (id: string | undefined): BassModel => BASS_MODELS.find((model) => model.id === id) ?? BASS_MODELS[0]
export const getBassAmp = (id: string | undefined): BassAmp => BASS_AMPS.find((amp) => amp.id === id) ?? BASS_AMPS[1]
export const isBassModelId = (value: unknown): value is BassModelId => BASS_MODELS.some((model) => model.id === value)
export const isBassAmpId = (value: unknown): value is BassAmpId => BASS_AMPS.some((amp) => amp.id === value)

export interface BassRig {
  model: BassModelId
  amp: BassAmpId
}

/** The rig a genre usually reaches for. */
export function defaultBassRigFor(genreId: string): BassRig {
  const byGenre: Record<string, BassRig> = {
    metal: { model: 'active-five', amp: 'grind' },
    punk: { model: 'p-style', amp: 'tube' },
    'post-punk': { model: 'pick', amp: 'sub' },
    darkwave: { model: 'synth', amp: 'sub' },
    ebm: { model: 'synth', amp: 'di' },
    darksynth: { model: 'synth', amp: 'grind' },
    'drum-and-bass': { model: 'active-five', amp: 'grind' },
    reggaeton: { model: 'synth', amp: 'di' },
    shoegaze: { model: 'p-style', amp: 'fuzz' },
    phonk: { model: 'synth', amp: 'fuzz' },
  }
  return byGenre[genreId] ?? { model: 'p-style', amp: 'tube' }
}

/** The bass patch for a rig, on top of the current one (keeps its level and pan). */
export function bassRigPatch(base: SynthPatch, model: BassModel, amp: BassAmp): SynthPatch {
  const { sample: _sample, ...rest } = base
  const patch: SynthPatch = { ...rest, wave: 'triangle', octave: -1, resonance: 1, glide: 0, delay: 0, ...model.patch, ...amp.patch, name: `${model.name} bass, ${amp.name.toLowerCase()}` }
  if (!model.patch.sample) delete patch.sample
  // The synth keeps its own resonance and saw; a fuzz or grind on a synth stays a little darker.
  return patch
}

/** "SVT", "darkglass", "p bass", "5 string", "jazz bass" in a chat message, else undefined. */
export function parseBassRigAsk(text: string): Partial<BassRig> | undefined {
  const lower = text.toLowerCase()
  if (!/\bbass\b|\bsvt\b|\bampeg\b|\bdarkglass\b|\bb7k\b/.test(lower)) return undefined
  let model: BassModelId | undefined
  if (/\b(p|precision|p-style)[ -]?bass\b|\bp-style\b/.test(lower)) model = 'p-style'
  else if (/\b(j|jazz|j-style)[ -]?bass\b|\bj-style\b/.test(lower)) model = 'j-style'
  else if (/\b(5|five)[ -]?string\b|\bactive bass\b|\blow b\b/.test(lower)) model = 'active-five'
  let amp: BassAmpId | undefined
  if (/\bsvt\b|\bampeg\b|\btube (amp|head)\b|\b8x10\b/.test(lower)) amp = 'tube'
  else if (/\bdarkglass\b|\bb7k\b|\bgrind\b|\bclean blend\b/.test(lower)) amp = 'grind'
  else if (/\bdi\b|\bdirect\b|\bclean bass\b/.test(lower)) amp = 'di'
  if (!model && !amp) return undefined
  return { ...(model ? { model } : {}), ...(amp ? { amp } : {}) }
}
