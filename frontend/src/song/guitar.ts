import type { SynthPatch } from '../beatmaker/genres'
import { OPEN_TUNINGS, TUNINGS, type Tuning } from '../riff/tab.js'

/**
 * The electric guitar: a tuning and an amp. The tuning decides how low the chords and riffs can
 * go and how they're voiced (drop C chugs sit an octave-and-a-bit lower than standard E); the amp
 * decides the recording, the distortion, the tightness and the speaker cabinet.
 */

export const GUITAR_TUNINGS: Tuning[] = TUNINGS.filter((tuning) => tuning.instrument === 'guitar')

export const getGuitarTuning = (id: string | undefined): Tuning => GUITAR_TUNINGS.find((tuning) => tuning.id === id) ?? GUITAR_TUNINGS[0]

export type AmpId = 'clean' | 'jangle' | 'crunch' | 'rock' | 'high-gain' | 'djent' | 'fuzz' | 'shoegaze' | 'doom'

export interface Amp {
  id: AmpId
  name: string
  about: string
  /** Power chords (root, fifth, octave) rather than full chords. */
  power: boolean
  patch: Partial<SynthPatch>
}

export const AMPS: Amp[] = [
  { id: 'clean', name: 'Clean', about: 'Clear, round and undistorted.', power: false, patch: { sample: 'electric_guitar_clean', drive: 0, chorus: 0.15, delay: 0.1, reverb: 0.25, cutoff: 5000, cab: true, ampTight: 0 } },
  { id: 'jangle', name: 'Jangle', about: 'Bright and chorused, post-punk and indie.', power: false, patch: { sample: 'electric_guitar_clean', drive: 0.12, driveType: 'overdrive', driveTone: 0.8, driveMix: 0.4, chorus: 0.6, delay: 0.22, reverb: 0.35, cutoff: 6500, cab: true, ampTight: 0 } },
  { id: 'crunch', name: 'Crunch', about: 'Light break-up, punk and garage.', power: false, patch: { sample: 'overdriven_guitar', drive: 0.4, driveType: 'overdrive', driveTone: 0.6, driveMix: 0.9, chorus: 0.05, delay: 0.05, reverb: 0.15, cutoff: 5000, cab: true, ampTight: 90 } },
  { id: 'rock', name: 'Classic rock', about: 'Warm, mid-heavy amp drive.', power: true, patch: { sample: 'overdriven_guitar', drive: 0.6, driveType: 'overdrive', driveTone: 0.55, driveMix: 1, chorus: 0.05, delay: 0.1, reverb: 0.2, cutoff: 4500, cab: true, ampTight: 120 } },
  { id: 'high-gain', name: 'High gain', about: 'Saturated metal amp, tight low end.', power: true, patch: { sample: 'distortion_guitar', drive: 0.6, driveType: 'distortion', driveTone: 0.5, driveMix: 1, chorus: 0, delay: 0.05, reverb: 0.15, cutoff: 4200, cab: true, ampTight: 110 } },
  { id: 'djent', name: 'Djent', about: 'Very tight, percussive, gated chugs.', power: true, patch: { sample: 'distortion_guitar', drive: 0.7, driveType: 'distortion', driveTone: 0.55, driveMix: 1, chorus: 0, delay: 0, reverb: 0.08, cutoff: 4800, cab: true, ampTight: 100, release: 0.05 } },
  { id: 'fuzz', name: 'Fuzz', about: 'Buzzy, broken-transistor pedal.', power: true, patch: { sample: 'overdriven_guitar', drive: 0.75, driveType: 'fuzz', driveTone: 0.45, driveMix: 1, chorus: 0, delay: 0.08, reverb: 0.2, cutoff: 4000, cab: true, ampTight: 0 } },
  { id: 'shoegaze', name: 'Shoegaze wall', about: 'Fuzz drowned in reverb and chorus.', power: false, patch: { sample: 'distortion_guitar', drive: 0.7, driveType: 'fuzz', driveTone: 0.4, driveMix: 0.85, chorus: 0.5, delay: 0.3, reverb: 0.7, cutoff: 3800, cab: true, ampTight: 0 } },
  { id: 'doom', name: 'Doom', about: 'Thick, dark, slow fuzz.', power: true, patch: { sample: 'distortion_guitar', drive: 0.85, driveType: 'fuzz', driveTone: 0.4, driveMix: 1, chorus: 0, delay: 0.05, reverb: 0.3, cutoff: 3000, cab: true, ampTight: 60 } },
]

/** The amp a genre usually reaches for. */
export function defaultAmpFor(genreId: string): AmpId {
  const byGenre: Record<string, AmpId> = { metal: 'high-gain', punk: 'crunch', 'post-punk': 'jangle', shoegaze: 'shoegaze', darkwave: 'jangle', phonk: 'fuzz' }
  return byGenre[genreId] ?? 'crunch'
}

export const getAmp = (id: string | undefined): Amp => AMPS.find((amp) => amp.id === id) ?? AMPS[2]
export const isAmpId = (value: unknown): value is AmpId => AMPS.some((amp) => amp.id === value)
export const isGuitarTuning = (value: unknown): boolean => GUITAR_TUNINGS.some((tuning) => tuning.id === value)

export interface GuitarSetup {
  tuning: string
  amp: AmpId
}

/** The chords patch for an amp, on top of the current one (keeps its levels, envelope and pan). */
export function guitarPatch(base: SynthPatch, amp: Amp): SynthPatch {
  return { ...base, octave: 0, ...amp.patch, name: `${amp.name} guitar` }
}

/** The lowest note the tuning reaches and the top of a comfortable chord range. */
function range(tuning: Tuning) {
  return { low: tuning.strings[0], high: tuning.strings[tuning.strings.length - 1] + 12 }
}

/** The lowest MIDI note with this pitch class at or above `floor`. */
const atOrAbove = (pitchClass: number, floor: number) => floor + ((((pitchClass - floor) % 12) + 12) % 12)

/**
 * Voices a chord the way it lies on a guitar in this tuning. Power chords put the root on the
 * low string region (so a drop tuning chugs lower). Full chords stack root, fifth, octave, third
 * and fifth like a barre chord, keeping every note on the neck.
 */
export function voiceGuitarChord(notes: number[], tuning: Tuning, power: boolean): number[] {
  if (!notes.length) return notes
  const { low, high } = range(tuning)
  const root = atOrAbove(notes[0] % 12, low)
  const third = notes.find((note) => { const interval = ((note - notes[0]) % 12 + 12) % 12; return interval === 3 || interval === 4 })
  const fifthInterval = notes.map((note) => ((note - notes[0]) % 12 + 12) % 12).find((interval) => interval === 6 || interval === 7 || interval === 8) ?? 7
  // Open tunings ring the open strings: drone the low root and the top strings.
  if (OPEN_TUNINGS.has(tuning.id) && !power) {
    const shape = [root, root + fifthInterval, root + 12]
    if (third !== undefined) shape.push(atOrAbove(third % 12, root + 12))
    shape.push(root + 12 + fifthInterval, root + 24)
    return shape.filter((note) => note <= high + 7)
  }
  if (power) return [root, root + fifthInterval, root + 12]
  const shape = [root, root + fifthInterval, root + 12]
  if (third !== undefined) shape.push(atOrAbove(third % 12, root + 12))
  shape.push(root + 12 + fifthInterval)
  return shape.filter((note) => note <= high)
}

/** A lead or riff note moved up by octaves until the guitar can play it. */
export function onTheNeck(midi: number, tuning: Tuning): number {
  let note = midi
  while (note < tuning.strings[0]) note += 12
  return note
}

// ---- Words ----

const TUNING_WORDS: [RegExp, string][] = [
  [/\bseven[- ]?string\b.*\bdrop ?a\b|\bdrop ?a\b/, 'seven-drop-a'],
  [/\b(7|seven)[- ]?string\b/, 'seven-b'],
  [/\bdrop ?b\b/, 'drop-b'],
  [/\bb standard\b/, 'b-standard'],
  [/\bdrop ?c\b/, 'drop-c'],
  [/\bc standard\b/, 'c-standard'],
  [/\bdrop ?d\b/, 'drop-d'],
  [/\bd standard\b|\bwhole step down\b/, 'd-standard'],
  [/\b(e ?flat|eb) (standard|tuning)\b|\bhalf[- ]step down\b/, 'eb'],
  [/\bopen ?g\b/, 'open-g'],
  [/\bdadgad\b/, 'dadgad'],
  [/\b(e )?standard tuning\b|\bstandard e\b|\bback to standard\b/, 'standard'],
]

const AMP_WORDS: [RegExp, AmpId][] = [
  [/\bdjent(y)?\b/, 'djent'],
  [/\bdoom\b|\bsludge\b|\bstoner\b/, 'doom'],
  [/\bshoegaze\b|\bwall of (fuzz|sound|noise)\b/, 'shoegaze'],
  [/\bfuzz(y|ier)?\b/, 'fuzz'],
  [/\bhigh[- ]?gain\b|\bmetal (amp|tone|distortion|guitars?)\b|\bheavy distortion\b|\bbrutal\b|\bchug(s|gy)?\b/, 'high-gain'],
  [/\bclassic rock\b|\bmarshall\b|\bplexi\b/, 'rock'],
  [/\bcrunch(y)?\b|\bgarage\b|\boverdrive(n)?\b|\blight distortion\b/, 'crunch'],
  [/\bjangl(e|y)\b|\bchorus(ed|y)? guitars?\b/, 'jangle'],
  [/\bclean (guitars?|amp|tone)\b|\bno distortion\b/, 'clean'],
  [/\bdistort(ed|ion)\b/, 'high-gain'],
]

/** "tune to drop C", "metal distortion on the guitar", "7-string djent". */
export function parseGuitarAsk(text: string): { tuning?: string; amp?: AmpId } | undefined {
  const guitarish = /\bguitars?\b|\btun(e|ing|ed)\b|\bamp\b|\bstring\b|\bdrop ?[a-d]\b|\bstandard\b|\bdadgad\b|\bopen ?g\b|\bdjent\b|\bchugs?\b/.test(text)
  if (!guitarish) return undefined
  const tuning = TUNING_WORDS.find(([pattern]) => pattern.test(text))?.[1]
  const amp = AMP_WORDS.find(([pattern]) => pattern.test(text))?.[1]
  if (!tuning && !amp) return undefined
  return { tuning, amp }
}

/** "fingerpick it", "travis picking", "strum it", "make it acoustic", "nylon guitar". */
export function parseGuitarPlay(text: string): { style: 'strum' | 'fingers'; nylon?: boolean } | undefined {
  const fingers = /\bfinger ?(pick(ed|ing|s)?|style)\b|\btravis pick(ing)?\b|\barpeggiat(e|ed|ing) (the )?(guitar|chords)\b|\bpick (the|each) strings?\b/.test(text)
  const strum = /\bstrum(med|ming|s)?\b/.test(text)
  const acoustic = /\b(make|turn|go|switch) (it|this|the song)( to)? (acoustic|unplugged)\b|\bunplugged( version)?\b|\bacoustic (version|cover)\b|\bon (an |the )?acoustic( guitar)?\b/.test(text)
  const nylon = /\b(nylon|classical|spanish|flamenco) guitars?\b/.test(text)
  if (!fingers && !strum && !acoustic) return undefined
  return nylon ? { style: fingers ? 'fingers' : 'strum', nylon: true } : { style: fingers ? 'fingers' : 'strum' }
}
