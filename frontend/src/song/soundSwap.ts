import { DRUM_VOICES, type DrumVoice, type KitPatch, type VoiceShape } from '../beatmaker/genres/types'
import { paletteFor } from './palettes'
import { seededRandom } from './random'
import { designKit, designPatch, type SoundPart } from './sound'
import type { SongSpec } from './spec'

/**
 * Changing one instrument's sound and leaving its notes alone: the next sound from the genre's
 * palette ("different drums"), shaping one drum ("deeper kick", "snare like a gunshot") and
 * reading those asks from chat. Pure; the edits ('next_sound', 'drum_voice') live in song/edit.ts.
 */

export const PART_WORDS: Record<SoundPart, string> = { drums: 'drums', bass: 'bass', chords: 'chords', lead: 'melody' }

/** The part a message names: "guitar" and "keys" mean the chords, "synth" and "melody" the lead. */
export function partIn(text: string): SoundPart | undefined {
  const lower = text.toLowerCase()
  if (/\bdrums?\b|\bkit\b|\bbeat sound\b/.test(lower)) return 'drums'
  if (/\bbass\b/.test(lower)) return 'bass'
  if (/\b(guitars?|chords?|keys|piano|pads?|rhythm)\b/.test(lower)) return 'chords'
  if (/\b(lead|melody|synth|hook)\b/.test(lower)) return 'lead'
  return undefined
}

const hash = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0 }

function currentSound(song: SongSpec, part: SoundPart): string {
  return part === 'drums' ? JSON.stringify([song.kit, song.samples ?? {}]) : JSON.stringify(song.sounds[part])
}

/** Would this description leave the part sounding the same? */
function sameAs(song: SongSpec, part: SoundPart, description: string): boolean {
  if (part === 'drums') {
    const designed = designKit(description, song.kit)
    return !designed || (JSON.stringify(designed.kit) === JSON.stringify(song.kit) && !song.samples)
  }
  const designed = designPatch(description, song.sounds[part], part)
  return !designed || designed.patch.name.toLowerCase() === song.sounds[part].name.toLowerCase()
}

/**
 * Sounds from the genre's palette that would change this part, in a shuffled order that depends
 * on the current sound (so each press moves on, and the same song gives the same choices).
 */
export function soundChoices(song: SongSpec, part: SoundPart, count = 3): string[] {
  const options = [...new Set(paletteFor(song.genreId)[part])].filter((option) => !sameAs(song, part, option))
  const random = seededRandom(hash(currentSound(song, part)) || 1)
  for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [options[i], options[j]] = [options[j], options[i]] }
  return options.slice(0, count)
}

/** The song with this part on a described sound (its notes untouched), and what it's called. */
export function withSound(song: SongSpec, part: SoundPart, description: string): { song: SongSpec; label: string } | undefined {
  if (part === 'drums') {
    const designed = designKit(description, song.kit)
    if (!designed) return undefined
    // A new kit clears hits picked one by one, so the whole kit changes together.
    const { samples: _samples, ...rest } = song
    return { song: { ...rest, kit: { ...designed.kit, voices: undefined } }, label: designed.label }
  }
  const designed = designPatch(description, song.sounds[part], part)
  if (!designed) return undefined
  const next: SongSpec = { ...song, sounds: { ...song.sounds, [part]: designed.patch } }
  if (part === 'bass') delete next.bassRig
  return { song: next, label: designed.label }
}

/** "Different drums", "change the bass sound", "next guitar": the part to swap, else undefined. */
export function nextSoundAsk(text: string): SoundPart | undefined {
  const lower = text.toLowerCase().trim()
  // Patterns and parts keep their own words: "new drum beat", "different bass line".
  if (/\b(beat|pattern|groove|line|riff|notes|rhythm|part|fill)s?\b/.test(lower.replace(/\bbeat sound\b/, ''))) return undefined
  const part = partIn(lower)
  if (!part) return undefined
  const swap = /\b(different|another|other|next|change|swap|switch|new)\b.{0,25}\b(drums?|kit|bass|guitars?|chords?|keys|piano|pads?|lead|melody|synth)\b.{0,12}\b(sound|tone|kit|one)\b/.test(lower)
    || /\b(different|another|other|next|swap)\b.{0,10}\b(drums?|kit|bass|guitars?|keys|piano|lead|melody|synth)\b/.test(lower)
    || /\b(drums?|kit|bass|guitars?|chords?|keys|piano|lead|melody|synth)\b.{0,25}\bsound (different|else|like something else)\b/.test(lower)
    || /\b(don'?t|do not) like (the|this|that) (drums?|kit|bass|guitars?|keys|piano|lead|melody|synth)( sound)?\b/.test(lower)
  // "new drums" alone still writes new drum patterns.
  if (/^new drums?$/.test(lower)) return undefined
  return swap ? part : undefined
}

/** "Try the drums as acoustic kit, roomy" (an option button): the part and the sound. */
export function tryAsAsk(text: string): { part: SoundPart; description: string } | undefined {
  const match = text.toLowerCase().trim().match(/^try (?:the )?(drums|bass|chords|melody|lead) (?:as|on) (.+)$/)
  if (!match) return undefined
  const part = match[1] === 'melody' ? 'lead' : (match[1] as SoundPart)
  return { part, description: match[2] }
}

// ---------- One drum at a time ----------

export type DrumTarget = DrumVoice | 'hats' | 'cymbals' | 'toms'

const TARGET_VOICES: Record<DrumTarget, DrumVoice[]> = Object.fromEntries([
  ...DRUM_VOICES.map((voice) => [voice, [voice]]),
  ['hats', ['closedHat', 'openHat']],
  ['cymbals', ['crash', 'ride']],
  ['toms', ['tomHigh', 'tomLow']],
]) as Record<DrumTarget, DrumVoice[]>

export const voicesOf = (target: DrumTarget): DrumVoice[] => TARGET_VOICES[target] ?? []
export const isDrumTarget = (value: unknown): value is DrumTarget => typeof value === 'string' && value in TARGET_VOICES

const TARGET_NAMES: Record<DrumTarget, string> = {
  kick: 'kick', snare: 'snare', clap: 'clap', rim: 'rimshot', closedHat: 'closed hi-hat', openHat: 'open hi-hat', ride: 'ride', crash: 'crash',
  tomHigh: 'high tom', tomLow: 'floor tom', hats: 'hi-hats', cymbals: 'cymbals', toms: 'toms',
}
export const drumTargetName = (target: DrumTarget) => TARGET_NAMES[target]

const TARGET_WORDS: [DrumTarget, RegExp][] = [
  ['kick', /\bkicks?\b|\bbass drum\b/], ['snare', /\bsnares?\b/], ['clap', /\bclaps?\b/], ['rim', /\brim ?(shot)?s?\b/],
  ['openHat', /\bopen (hi-?)?hats?\b/], ['hats', /\b(hi-?)?hats?\b|\bhigh hats?\b/], ['crash', /\bcrash(es)?\b/], ['ride', /\brides?\b/],
  ['cymbals', /\bcymbals?\b/], ['toms', /\btoms?\b/],
]

export type DrumTweak = 'deeper' | 'higher' | 'longer' | 'shorter' | 'louder' | 'quieter' | 'brighter' | 'darker' | 'punchier' | 'gunshot' | 'trashy' | 'softer'

const TWEAK_WORDS: [DrumTweak, RegExp][] = [
  ['gunshot', /\bgun ?shot\b|\bcannon\b|\bexplo(sion|sive)\b|\bhuge\b|\bbig ?80s\b/],
  ['trashy', /\btrash(y)?\b|\bdirty\b|\bbroken\b|\bjunky?\b|\blo-?fi\b/],
  ['punchier', /\bpunch(y|ier)\b|\bhit harder\b|\bslap(py|pier)?\b/],
  ['deeper', /\bdeep(er)?\b|\blow(er)?\b|\bfat(ter)?\b|\bboom(y|ier)?\b|\bthick(er)?\b|\bheav(y|ier)\b|\bbig(ger)?\b/],
  ['higher', /\bhigh(er)?\b|\btight(er)? (and )?high\b|\bpiccolo\b|\bpoppy\b|\bpoppier\b/],
  ['longer', /\blong(er)?\b|\bring(y|ier|ing)?\b|\bsustain\b|\bwash(y|ier)?\b|\bopen(er)?\b/],
  ['shorter', /\bshort(er)?\b|\btight(er)?\b|\bdry(er)?\b|\bclipped\b|\bchoked?\b/],
  ['brighter', /\bbright(er)?\b|\bcrisp(er|y)?\b|\bcrack(y|ier|ing)?\b|\bsnapp(y|ier)\b|\bsharp(er)?\b/],
  ['darker', /\bdark(er)?\b|\bwarm(er)?\b|\bdull(er)?\b|\bmuffled\b|\bvintage\b/],
  ['louder', /\blouder\b|\bmore (kick|snare|hats?|clap)\b|\bturn (it |the \w+ )?up\b|\bup front\b/],
  ['quieter', /\bquieter\b|\bless (kick|snare|hats?|clap)\b|\bturn (it |the \w+ )?down\b|\bbackground\b/],
  ['softer', /\bsoft(er)?\b|\bgentle(r)?\b|\blight(er)?\b/],
]

/** Swap one drum for a recorded one from a bundled kit ("808 kick", "live snare"), or back to the synth. */
export type DrumSource = 'tr808' | 'acoustic' | 'synth'

const SOURCE_WORDS: [DrumSource, RegExp][] = [
  ['tr808', /\b808\b|\btr-?808\b|\btrap\b/],
  ['acoustic', /\b(live|acoustic|rock)\b/],
  ['synth', /\b(synth|electronic|machine)\b/],
]

export interface DrumVoiceAsk {
  target: DrumTarget
  tweaks: DrumTweak[]
  source?: DrumSource
}

/**
 * "Deeper kick", "snare like a gunshot", "808 kick, live snare", "shorter hats": one ask per drum
 * named, each with what to do to it. Undefined when no single drum is named with a change.
 */
export function drumVoiceAsks(text: string): DrumVoiceAsk[] | undefined {
  const lower = text.toLowerCase()
  // Split "808 kick, live snare and tighter hats" into one clause per drum.
  const clauses = lower.split(/,|;|\band\b|\bbut\b|\bwith\b/).map((clause) => clause.trim()).filter(Boolean)
  const asks: DrumVoiceAsk[] = []
  let carry: DrumTweak[] = []
  for (const clause of clauses) {
    const named = TARGET_WORDS.find(([, pattern]) => pattern.test(clause))
    const tweaks = TWEAK_WORDS.filter(([tweak, pattern]) => pattern.test(clause.replace(/\bhi-?hats?\b|\bhigh hats?\b|\bopen (hi-?)?hats?\b/g, ' ')) && !(tweak === 'higher' && /\bhigh hats?\b/.test(clause))).map(([tweak]) => tweak)
    const source = SOURCE_WORDS.find(([, pattern]) => pattern.test(clause))?.[0]
    if (!named) { carry = tweaks; continue }
    const all = tweaks.length ? tweaks : carry
    if (!all.length && !source) continue
    asks.push({ target: named[0], tweaks: all, ...(source ? { source } : {}) })
    carry = []
  }
  return asks.length ? asks : undefined
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const round = (value: number, places = 2) => Math.round(value * 10 ** places) / 10 ** places

/**
 * What a tweak does to one drum: a shape (tuning, length, level) that also works on recorded hits,
 * plus the synth kit's own dials where that drum has them.
 */
export function shapeDrum(kit: KitPatch, voice: DrumVoice, tweak: DrumTweak): KitPatch {
  const shape: VoiceShape = { tune: 0, length: 1, level: 0, ...kit.voices?.[voice] }
  const next: KitPatch = { ...kit }
  const kick = voice === 'kick'
  const snare = voice === 'snare' || voice === 'clap' || voice === 'rim'
  const hat = voice === 'closedHat' || voice === 'openHat'
  switch (tweak) {
    case 'deeper':
      shape.tune! -= 3
      if (kick) { next.kickPitch = clamp(kit.kickPitch - 5, 20, 80); next.kickDecay = clamp(kit.kickDecay * 1.3, 0.05, 2) }
      if (snare) { next.snareTone = clamp(kit.snareTone + 0.15, 0, 1); next.snareBrightness = clamp(kit.snareBrightness * 0.8, 800, 12000) }
      break
    case 'higher':
      shape.tune! += 3
      if (kick) next.kickPitch = clamp(kit.kickPitch + 5, 20, 80)
      if (snare) next.snareBrightness = clamp(kit.snareBrightness * 1.2, 800, 12000)
      break
    case 'longer':
      shape.length! *= 1.4
      if (kick) next.kickDecay = clamp(kit.kickDecay * 1.4, 0.05, 2)
      if (snare) next.snareDecay = clamp(kit.snareDecay * 1.4, 0.03, 0.6)
      if (hat) next.hatDecay = clamp(kit.hatDecay * 1.5, 0.01, 0.4)
      break
    case 'shorter':
      shape.length! *= 0.65
      if (kick) next.kickDecay = clamp(kit.kickDecay * 0.65, 0.05, 2)
      if (snare) next.snareDecay = clamp(kit.snareDecay * 0.65, 0.03, 0.6)
      if (hat) next.hatDecay = clamp(kit.hatDecay * 0.6, 0.01, 0.4)
      break
    case 'louder': shape.level! += 3; break
    case 'quieter': shape.level! -= 3; break
    case 'softer': shape.level! -= 2; shape.length! *= 0.9; if (snare) next.snareBrightness = clamp(kit.snareBrightness * 0.85, 800, 12000); break
    case 'brighter':
      shape.tune! += 1
      if (snare) next.snareBrightness = clamp(kit.snareBrightness * 1.4, 800, 12000)
      if (kick) next.kickPunch = clamp(kit.kickPunch + 0.15, 0, 1)
      break
    case 'darker':
      shape.tune! -= 1
      if (snare) next.snareBrightness = clamp(kit.snareBrightness * 0.7, 800, 12000)
      if (kick) next.kickPunch = clamp(kit.kickPunch - 0.1, 0, 1)
      break
    case 'punchier':
      shape.level! += 1.5
      shape.length! *= 0.85
      if (kick) next.kickPunch = clamp(kit.kickPunch + 0.25, 0, 1)
      if (snare) next.snareTone = clamp(kit.snareTone + 0.1, 0, 1)
      break
    case 'gunshot':
      // The 80s gated-reverb crack: louder, brighter, a long tail that stops dead.
      shape.level! += 2
      shape.length! *= 1.7
      if (snare) { next.snareDecay = clamp(kit.snareDecay * 1.8, 0.03, 0.6); next.snareBrightness = clamp(kit.snareBrightness * 1.3, 800, 12000) }
      if (kick) next.kickDecay = clamp(kit.kickDecay * 1.5, 0.05, 2)
      break
    case 'trashy':
      shape.length! *= 1.3
      shape.tune! += 1
      if (snare) next.snareBrightness = clamp(kit.snareBrightness * 1.5, 800, 12000)
      if (hat) next.hatDecay = clamp(kit.hatDecay * 1.6, 0.01, 0.4)
      break
  }
  const tidy: VoiceShape = { tune: round(clamp(shape.tune ?? 0, -12, 12), 1), length: round(clamp(shape.length ?? 1, 0.3, 3)), level: round(clamp(shape.level ?? 0, -15, 9), 1) }
  next.voices = { ...kit.voices, [voice]: tidy }
  return next
}

export const TWEAK_SAID: Record<DrumTweak, string> = {
  deeper: 'deeper', higher: 'higher', longer: 'longer', shorter: 'tighter', louder: 'louder', quieter: 'quieter', softer: 'softer',
  brighter: 'brighter', darker: 'darker', punchier: 'punchier', gunshot: 'big and cracking, like a gated 80s snare', trashy: 'trashier',
}
