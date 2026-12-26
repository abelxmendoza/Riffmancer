import { dropStale, withoutStaleChords } from './stale'
import { keepLyrics } from './songLyrics'
import { playedNotes } from './handNotes'
import type { KitPatch, SynthPatch } from '../beatmaker/genres'
import type { MixPart, SynthPart } from '../beatmaker/engine/types'
import { allPatches, DRUM_LABELS, DRUM_VOICES, getGenre, GENRES, type DrumPatternText, type DrumVoice } from '../beatmaker/genres'
import { NOTE_NAMES, SCALE_LABELS, SCALES, type ScaleName } from '../beatmaker/theory'
import { SYNTH_TWEAKS, tweakPatch, type SynthTweak } from '../beatmaker/tweak'
import {
  bassVariantsFor, buildSection, CHORD_VARIANTS, clampTempo, calmDrums, doubleTimeDrums, drumsForSection, generateLead, generateSong,
  halfTimeDrums, progressionPool, structureFor, pumpDrums, sectionId, songMaterial, STRUCTURES, varyDrums, type StructureItem,
} from './generate'
import { nextSeed, pick, seededRandom, type Random } from './random'
import { isMetalGenre, isRiffGenre } from '../beatmaker/genres'
import { nextKind, SISTER_GENRES } from '../beatmaker/nextSong'
import { applyKitSettings, applyPatchSettings, designKit, designPatch, instrumentPatch, SOUND_PARTS, type SoundPart } from './sound'
import { DRUM_SETS, getInstrument, isDrumSet } from './instruments'
import { applySongKit, type KitPiece } from './kit'
import type { KitDials } from './spec'
import { PALETTE_TRIM, pickRoot, pickSounds, pickTempo, varyStructure } from './palettes'
import { withRealGuitars } from './metalRiffs'
import { getStyle, type Style } from './styles'
import { validSample, type SampleRef, type SongSamples } from './samples'
import { euclidLine, isDrumVoice, NAMED_RHYTHMS } from './euclid'
import { drumSetUrl } from './instruments'
import { drumTargetName, isDrumTarget, shapeDrum, soundChoices, TWEAK_SAID, voicesOf, withSound, PART_WORDS, type DrumTweak } from './soundSwap'
import { bassRigPatch, defaultBassRigFor, getBassAmp, getBassModel, isBassAmpId, isBassModelId } from './bassRig'
import { defaultAmpFor, getAmp, getGuitarTuning, guitarPatch, isAmpId, isGuitarTuning } from './guitar'
import {
  MAX_BARS, MAX_SECTIONS, SECTION_KINDS, SECTION_LABELS, sectionName, sectionProblems, SONG_PARTS,
  riffProblems, type Energy, type HandNote, type LinePart, type Section, type SectionKind, type SectionParts, type SongRiff, type SongSpec,
} from './spec'

/**
 * Every change Fret (offline or live) can make to a song. The live AI's tools map one to one
 * onto these, and the hand controls on Create (the Parts lanes) use them too, so there is one way to change a song.
 *
 * Targets: `section` is a 1-based position in the song; `kind` means every section of that kind
 * ("the chorus" = all choruses). With neither, the edit applies to the whole song.
 */
export interface Target {
  section?: number
  kind?: SectionKind
}

export type RegenerateWhat = 'drums' | 'bass' | 'chords' | 'lead' | 'progression' | 'all'

export type SongEdit =
  | { type: 'new_song'; genre?: string; style?: string; sounds?: SoundDescriptions; bpm?: number; root?: number; scale?: ScaleName; title?: string; structure?: StructureItem[] }
  | { type: 'change_genre'; genre?: string; style?: string; sounds?: SoundDescriptions }
  | { type: 'set_tempo'; bpm?: number; delta?: number }
  | { type: 'set_key'; root?: number; scale?: ScaleName }
  | { type: 'set_title'; title: string }
  | ({ type: 'regenerate'; what: RegenerateWhat } & Target)
  | ({ type: 'energy'; direction: 'up' | 'down' } & Target)
  | ({ type: 'feel'; feel: 'half' | 'normal' | 'double' } & Target)
  | { type: 'tone'; tweak: SynthTweak; part?: SynthPart | 'all' }
  | ({ type: 'parts'; part: keyof SectionParts; on: boolean } & Target)
  | { type: 'add_section'; kind: SectionKind; bars?: number; position?: number; copy?: number }
  | { type: 'remove_section'; section: number }
  | { type: 'move_section'; section: number; to: number }
  | ({ type: 'set_bars'; bars: number } & Target)
  | ({ type: 'set_fill'; on: boolean } & Target)
  /** Change what a section is (verse, chorus...) and/or set its energy exactly (1 quiet, 3 full). */
  | ({ type: 'set_section'; to?: SectionKind; level?: number } & Target)
  | ({ type: 'set_lift'; on: boolean } & Target)
  | ({ type: 'set_progression'; progression: number[] } & Target)
  | ({ type: 'set_drums'; drums: DrumPatternText } & Target)
  /** Spreads `hits` evenly over the bar on one drum (a Euclidean rhythm); 0 hits clears that drum. */
  | ({ type: 'euclid'; voice: DrumVoice; hits: number; rotate?: number; cycle?: 8 | 16 } & Target)
  | ({ type: 'set_bass'; pattern: string } & Target)
  | ({ type: 'set_chords'; pattern: string } & Target)
  | ({ type: 'set_lead'; pattern: string } & Target)
  /** Writes a part note by note for target sections (steps count 16ths from the section start). */
  | ({ type: 'set_notes'; part: LinePart; notes: HandNote[] } & Target)
  /** Moves a part's notes up or down (12 = an octave), writing them out as notes first if needed. */
  | ({ type: 'shift_notes'; part: LinePart; semitones: number } & Target)
  /** Drops hand-written notes so the written pattern plays again. */
  | ({ type: 'clear_notes'; part: LinePart } & Target)
  /** A guitar riff on the chords part for target sections (song/metalRiffs.ts notation); no riff goes back to chords. */
  | ({ type: 'set_guitar_riff'; riff?: string } & Target)
  /** How much the off-beat 16ths lag (0 straight, 0.6 heavy shuffle), exactly or nudged. */
  | { type: 'set_swing'; swing?: number; delta?: number }
  | { type: 'set_sound'; part: SynthPart; preset: string }
  | { type: 'set_level'; part: MixPart; level: number }
  | { type: 'design_sound'; part: SoundPart; description?: string; settings?: Record<string, unknown> }
  /** Puts a real recorded hit on one drum, or takes it off (no sample) to go back to the synth drum. */
  | { type: 'set_sample'; voice: DrumVoice; sample?: SampleRef }
  /** Plays one of the player's own sampler sounds as an instrument, pitched from the note it was recorded at. */
  | { type: 'use_my_sound'; part: 'bass' | 'chords' | 'lead'; sample: string; root: number; name?: string }
  /** A totally different song: metal rotates to the next kind, other genres get a fresh band (sometimes a sister style); a named style is kept. */
  | { type: 'next_song' }
  | { type: 'song_kit'; piece?: KitPiece; dials?: Partial<KitDials>; fresh?: boolean }
  /** Plays a part on a recorded instrument by id (song/instruments.ts), a drum set id, or 'synth' to go back. */
  | { type: 'set_instrument'; part: SoundPart; instrument: string }
  /** Puts the chords on an electric guitar with a tuning and an amp (either can be left as is). */
  | { type: 'guitar'; tuning?: string; amp?: string }
  /** One instrument on a different sound, its notes untouched: a described sound, or the next one from the genre's palette. */
  | { type: 'next_sound'; part: SoundPart; description?: string }
  /** One part back on a sound it had before or a saved one (the whole sound, as stored). */
  | { type: 'restore_sound'; part: SoundPart; patch?: SynthPatch; kit?: KitPatch; samples?: SongSamples; label?: string }
  /** Shapes one drum: tweaks (deeper, shorter, gunshot…) and/or a recorded hit from a bundled kit, or the synth. */
  | { type: 'drum_voice'; target: string; tweaks?: string[]; source?: 'tr808' | 'acoustic' | 'synth' }
  /** Puts the bass on a rig (song/bassRig.ts): a bass model and an amp, either left as is. */
  | { type: 'bass_rig'; model?: string; amp?: string }
  /** How the acoustic guitar plays: strummed chords, or fingerpicked one string at a time. Puts the chords on an acoustic guitar if they aren't. */
  | { type: 'guitar_play'; style: 'strum' | 'fingers'; nylon?: boolean }
  /** Loops the person's own riff (from the Riff Lab) in place of the lead or bass; no riff takes it out. */
  | { type: 'set_riff'; riff?: SongRiff; progression?: number[]; instrument?: string }

/** The acoustic guitar the guitar_play edit reaches for (recorded, a little compressed, a small room). */
const ACOUSTIC_GUITAR: SynthPatch = { name: 'Acoustic guitar', sample: 'acoustic_guitar_steel', wave: 'triangle', spread: 0, octave: 0, attack: 0.002, decay: 0.8, sustain: 0.3, release: 0.45, cutoff: 6000, resonance: 1, filterEnv: 0.6, filterDecay: 0.2, drive: 0, chorus: 0, delay: 0, reverb: 0.22, glide: 0, compress: 0.35, volume: -5 }

/** Plain-word sound descriptions per part, e.g. { chords: 'fuzzy wide guitars', bass: 'deep 808' }. */
export type SoundDescriptions = Partial<Record<SoundPart, string>>

export type EditType = SongEdit['type']

export class EditError extends Error {}

export interface EditResult {
  song: SongSpec
  /** One short past-tense line, e.g. "made the chorus heavier". */
  summary: string
}

const SYNTH_PARTS: SynthPart[] = ['bass', 'chords', 'lead']
const MIX_PARTS: MixPart[] = ['drums', 'bass', 'chords', 'lead']

function fail(message: string): never {
  throw new EditError(message)
}

function genreIdFrom(value: unknown): string {
  if (typeof value !== 'string') fail('genre must be text')
  const wanted = value.toLowerCase().replace(/[^a-z]/g, '')
  const genre = GENRES.find((candidate) => candidate.id.replace(/[^a-z]/g, '') === wanted || candidate.name.toLowerCase().replace(/[^a-z]/g, '') === wanted)
  if (!genre) fail(`unknown genre "${value}" (try ${GENRES.map((candidate) => candidate.id).join(', ')})`)
  return genre.id
}

/** Which sections an edit touches, as indexes. Fails if the target matches nothing. */
export function resolveTarget(song: SongSpec, target: Target): number[] {
  if (target.section !== undefined) {
    if (!Number.isInteger(target.section) || target.section < 1 || target.section > song.sections.length) fail(`there is no section ${target.section}; the song has ${song.sections.length}`)
    return [target.section - 1]
  }
  if (target.kind !== undefined) {
    if (!SECTION_KINDS.includes(target.kind)) fail(`unknown section kind "${target.kind}"`)
    const indexes = song.sections.flatMap((section, index) => (section.kind === target.kind ? [index] : []))
    if (!indexes.length) fail(`the song has no ${SECTION_LABELS[target.kind].toLowerCase()}`)
    return indexes
  }
  return song.sections.map((_, index) => index)
}

function targetName(song: SongSpec, target: Target): string {
  if (target.section !== undefined) return sectionName(song, target.section - 1).toLowerCase()
  if (target.kind !== undefined) {
    const count = song.sections.filter((section) => section.kind === target.kind).length
    const label = SECTION_LABELS[target.kind].toLowerCase()
    return count > 1 ? `every ${label}` : `the ${label}`
  }
  return 'the whole song'
}

const PART_NAME: Record<LinePart, string> = { bass: 'bass', lead: 'melody' }

function linePart(part: unknown): LinePart {
  if (part !== 'bass' && part !== 'lead') fail('notes can be written for the bass or the lead')
  return part as LinePart
}

/** The section's hand notes without one part (undefined when nothing is left). */
function withoutHand(section: Section, part: LinePart): Section['notes'] {
  if (!section.notes?.[part]) return section.notes
  const rest = { ...section.notes }
  delete rest[part]
  return Object.keys(rest).length ? rest : undefined
}

/** Hand notes cut to a new section length. */
function trimHand(notes: Section['notes'], bars: number): Section['notes'] {
  if (!notes) return notes
  const steps = bars * 16
  const out: Section['notes'] = {}
  for (const part of ['bass', 'lead'] as const) {
    const list = notes[part]
    if (list) out[part] = list.filter((note) => note.step < steps).map((note) => ({ ...note, length: Math.min(note.length, steps - note.step) }))
  }
  return out
}

function mapSections(song: SongSpec, target: Target, change: (section: Section, index: number) => Section): SongSpec {
  const indexes = new Set(resolveTarget(song, target))
  const sections = song.sections.map((section, index) => {
    if (!indexes.has(index)) return section
    const next = withoutStaleChords(section, change(section, index))
    const problems = sectionProblems(next)
    if (problems.length) fail(problems.join('; '))
    return next
  })
  return { ...song, sections }
}

function withSeed(song: SongSpec): { song: SongSpec; random: Random } {
  return { song: { ...song, seed: nextSeed(song.seed) }, random: seededRandom(song.seed) }
}

function clampEnergy(value: number): Energy {
  return Math.max(1, Math.min(3, Math.round(value))) as Energy
}

/**
 * Works out which genre engine and style a new_song / change_genre edit means. A known style
 * ("shoegaze") brings its engine; an unknown style name with a genre is kept as a label, so the
 * live AI can invent genres on top of the seven engines.
 */
function resolveStyle(edit: { genre?: string; style?: string }): { genreId: string; style?: Style; label?: string } {
  const style = getStyle(edit.style)
  if (style) return { genreId: edit.genre ? genreIdFrom(edit.genre) : style.genre, style, label: style.name }
  if (edit.genre === undefined) {
    if (edit.style) fail(`I don't know the style "${edit.style}" yet; give a genre to build it on`)
    fail('give a genre or a style')
  }
  const genreId = genreIdFrom(edit.genre)
  const label = typeof edit.style === 'string' && edit.style.trim() ? edit.style.trim().slice(0, 40) : undefined
  return { genreId, label }
}

function setFeel(song: SongSpec, feel: 'half' | 'double' | undefined): SongSpec {
  if (!feel) return song
  return { ...song, sections: song.sections.map((section) => ({ ...section, drums: feel === 'half' ? halfTimeDrums(section.drums) : doubleTimeDrums(section.drums) })) }
}

/** Applies plain-word sound descriptions. Returns the new song and what each part became. */
function describeSounds(song: SongSpec, sounds: SoundDescriptions | undefined): { song: SongSpec; labels: string[] } {
  if (!sounds || typeof sounds !== 'object') return { song, labels: [] }
  let next = song
  const labels: string[] = []
  for (const part of SOUND_PARTS) {
    const description = sounds[part]
    if (typeof description !== 'string' || !description.trim()) continue
    if (part === 'drums') {
      const designed = designKit(description, next.kit)
      if (designed) { next = { ...next, kit: designed.kit }; labels.push(`${designed.label}`) }
    } else {
      const designed = designPatch(description, next.sounds[part], part)
      if (designed) { next = { ...next, sounds: { ...next.sounds, [part]: designed.patch } }; labels.push(designed.label) }
    }
  }
  return { song: next, labels }
}

function withStyle(song: SongSpec, style: Style | undefined, label: string | undefined, keep: { bpm?: number; root?: number; scale?: ScaleName }): SongSpec {
  if (!style) return label ? { ...song, style: label } : song
  const styled: SongSpec = {
    ...song,
    style: label,
    bpm: clampTempo(keep.bpm ?? style.bpm),
    root: keep.root ?? style.root ?? song.root,
    scale: keep.scale ?? style.scale,
    swing: style.swing ?? song.swing,
  }
  return describeSounds(setFeel(styled, style.feel), style.sounds).song
}

const article = (word: string) => (/^([aeio]|8|11|18)/.test(word) ? 'an' : 'a')

const FEEL_TEXT = { half: 'half-time', double: 'double-time', normal: 'back to the normal groove' } as const

/** Applies one edit and says what changed. Throws EditError with a plain-word reason if it can't. */
export function applyEdit(song: SongSpec, edit: SongEdit): EditResult {
  const genre = getGenre(song.genreId)
  switch (edit.type) {
    case 'new_song': {
      const { genreId, style, label } = resolveStyle(edit)
      if (edit.scale !== undefined && !(edit.scale in SCALES)) fail(`unknown scale "${edit.scale}"`)
      if (edit.root !== undefined && (!Number.isInteger(edit.root) || edit.root < 0 || edit.root > 11)) fail('root must be 0–11 (0 = C)')
      const structure = edit.structure?.filter((item) => SECTION_KINDS.includes(item.kind)).map((item) => ({ kind: item.kind, bars: Math.max(1, Math.min(MAX_BARS, Math.round(item.bars))) })).slice(0, MAX_SECTIONS)
      const seed = nextSeed(song.seed)
      const generated = generateSong(genreId, { seed, title: edit.title, bpm: edit.bpm, root: edit.root, scale: edit.scale, structure })
      // Nothing said about the sound: start from a band that fits the genre (often real instruments).
      // Metal kinds already come on their own recorded guitars, tuning and amp (song/metalRiffs.ts).
      const palette = style || isRiffGenre(genreId) ? undefined : pickSounds(genreId, seededRandom(seed ^ 0x5bd1))
      const described = describeSounds(withStyle(generated, style, label, edit), { ...palette, ...edit.sounds })
      const next = trimWordSounds(generated, described.song)
      const sound = described.labels.length ? ` with ${described.labels.join(', ')}` : ''
      return { song: next, summary: `wrote a new ${label ?? getGenre(genreId).name} song, "${next.title}"${sound}` }
    }
    case 'change_genre': {
      const { genreId, style, label } = resolveStyle(edit)
      const target = getGenre(genreId)
      const { random } = withSeed(song)
      const material = songMaterial(target, random)
      const sections = song.sections.map((section) => ({ ...buildSection(target, section.kind, section.bars, material, random), id: section.id }))
      const plain: SongSpec = { ...song, genreId, style: undefined, bpm: target.bpm.default, swing: target.swing, root: target.key.root, scale: target.key.scale, sections, sounds: { bass: target.sounds.bass, chords: target.sounds.chords, lead: target.sounds.lead }, kit: target.sounds.kit, guitar: undefined, seed: nextSeed(song.seed) }
      const base = isRiffGenre(genreId) ? withRealGuitars(plain, target, random) : plain
      const described = describeSounds(withStyle(base, style, label, {}), edit.sounds)
      return { song: described.song, summary: `turned it into ${label ?? target.name}, same song shape` }
    }
    case 'set_tempo': {
      if (edit.bpm === undefined && edit.delta === undefined) fail('give a bpm or a delta')
      const bpm = clampTempo(edit.bpm ?? song.bpm + (edit.delta ?? 0))
      return { song: { ...song, bpm }, summary: `set the tempo to ${bpm} BPM` }
    }
    case 'set_key': {
      if (edit.scale !== undefined && !(edit.scale in SCALES)) fail(`unknown scale "${edit.scale}" (try ${Object.keys(SCALES).join(', ')})`)
      if (edit.root !== undefined && (!Number.isInteger(edit.root) || edit.root < 0 || edit.root > 11)) fail('root must be 0–11 (0 = C)')
      const next = { ...song, root: edit.root ?? song.root, scale: edit.scale ?? song.scale }
      return { song: next, summary: `moved it to ${NOTE_NAMES[next.root]} ${SCALE_LABELS[next.scale].toLowerCase()}` }
    }
    case 'set_title': {
      const title = String(edit.title ?? '').trim().slice(0, 60)
      if (!title) fail('the title is empty')
      return { song: { ...song, title }, summary: `renamed it "${title}"` }
    }
    case 'regenerate': {
      const { song: seeded, random } = withSeed(song)
      const pool = progressionPool(genre)
      const what = edit.what
      if (!['drums', 'bass', 'chords', 'lead', 'progression', 'all'].includes(what)) fail(`can't regenerate "${what}"`)
      const lead = generateLead(genre, random)
      const next = mapSections(seeded, edit, (section) => {
        const changed = { ...section }
        if (what === 'drums' || what === 'all') changed.drums = varyDrums(drumsForSection(genre, section.kind, section.energy, random), random, 0.22)
        if (what === 'bass' || what === 'all') { changed.bass = pick(random, bassVariantsFor(genre.id).filter((pattern) => pattern !== section.bass)); changed.notes = withoutHand(changed, 'bass') }
        if (what === 'chords' || what === 'all') changed.chords = pick(random, CHORD_VARIANTS.filter((pattern) => pattern !== section.chords))
        if (what === 'lead' || what === 'all') { changed.lead = lead; changed.notes = withoutHand(changed, 'lead') }
        if (what === 'progression' || what === 'all') changed.progression = [...pick(random, pool.filter((option) => option.join() !== section.progression.join()))]
        return changed
      })
      const words: Record<RegenerateWhat, string> = { drums: 'new drums', bass: 'a new bass line', chords: 'a new chord rhythm', lead: 'a new melody', progression: 'new chords', all: 'a fresh take' }
      const dropped = what === 'bass' ? dropLine(next, 'bass') : what === 'lead' ? dropLine(next, 'lead') : what === 'all' ? dropLine(dropLine(next, 'bass'), 'lead') : next
      return { song: dropped, summary: `wrote ${words[what]} for ${targetName(song, edit)}` }
    }
    case 'energy': {
      const up = edit.direction === 'up'
      const next = mapSections(song, edit, (section) => ({
        ...section,
        energy: clampEnergy(section.energy + (up ? 1 : -1)),
        drums: up ? pumpDrums(section.drums) : calmDrums(section.drums),
        parts: up ? { ...section.parts, drums: true, bass: true } : section.energy <= 2 ? { ...section.parts, lead: false } : section.parts,
      }))
      return { song: next, summary: `${up ? 'pushed' : 'pulled back'} the energy in ${targetName(song, edit)}` }
    }
    case 'feel': {
      if (!['half', 'normal', 'double'].includes(edit.feel)) fail(`unknown feel "${edit.feel}"`)
      const { song: seeded, random } = withSeed(song)
      const next = mapSections(seeded, edit, (section) => ({
        ...section,
        drums: edit.feel === 'half' ? halfTimeDrums(genre.drums.main) : edit.feel === 'double' ? doubleTimeDrums(genre.drums.main) : drumsForSection(genre, section.kind, section.energy, random),
      }))
      return { song: next, summary: `${edit.feel === 'normal' ? 'put' : 'made'} ${targetName(song, edit)} ${FEEL_TEXT[edit.feel]}` }
    }
    case 'tone': {
      if (!SYNTH_TWEAKS.includes(edit.tweak)) fail(`unknown sound change "${edit.tweak}"`)
      const parts = !edit.part || edit.part === 'all' ? SYNTH_PARTS : [edit.part]
      if (!parts.every((part) => SYNTH_PARTS.includes(part))) fail(`unknown part "${edit.part}"`)
      const sounds = { ...song.sounds }
      for (const part of parts) sounds[part] = tweakPatch(sounds[part], edit.tweak)
      const kit = edit.tweak === 'heavier' ? { ...song.kit, drive: Math.min(1, song.kit.drive + 0.15) } : song.kit
      return { song: { ...song, sounds, kit }, summary: `made the ${parts.length === 3 ? 'sound' : parts[0]} ${edit.tweak}` }
    }
    case 'parts': {
      if (!SONG_PARTS.includes(edit.part)) fail(`unknown part "${edit.part}"`)
      const next = mapSections(song, edit, (section) => ({ ...section, parts: { ...section.parts, [edit.part]: Boolean(edit.on) } }))
      return { song: next, summary: `${edit.on ? 'brought in' : 'muted'} the ${edit.part === 'lead' ? 'melody' : edit.part} in ${targetName(song, edit)}` }
    }
    case 'add_section': {
      if (!SECTION_KINDS.includes(edit.kind)) fail(`unknown section kind "${edit.kind}"`)
      if (song.sections.length >= MAX_SECTIONS) fail(`a song can have at most ${MAX_SECTIONS} sections`)
      const { song: seeded, random } = withSeed(song)
      let section: Section
      if (edit.copy !== undefined) {
        resolveTarget(song, { section: edit.copy })
        section = { ...song.sections[edit.copy - 1], id: sectionId() }
      } else {
        const sameKind = [...song.sections].reverse().find((candidate) => candidate.kind === edit.kind)
        section = sameKind ? { ...sameKind, id: sectionId() } : buildSection(genre, edit.kind, 8, songMaterial(genre, random), random)
      }
      if (edit.bars !== undefined) section = { ...section, bars: Math.max(1, Math.min(MAX_BARS, Math.round(edit.bars))) }
      const outro = song.sections.findIndex((candidate) => candidate.kind === 'outro')
      const defaultIndex = edit.kind === 'outro' || outro < 0 ? song.sections.length : outro
      const index = edit.position !== undefined ? Math.max(0, Math.min(song.sections.length, Math.round(edit.position) - 1)) : defaultIndex
      const sections = [...song.sections]
      sections.splice(index, 0, section)
      return { song: { ...seeded, sections }, summary: `added a ${SECTION_LABELS[edit.kind].toLowerCase()} at position ${index + 1}` }
    }
    case 'remove_section': {
      const [index] = resolveTarget(song, { section: edit.section })
      if (song.sections.length === 1) fail("that's the only section left")
      const name = sectionName(song, index).toLowerCase()
      return { song: { ...song, sections: song.sections.filter((_, other) => other !== index) }, summary: `cut ${name}` }
    }
    case 'move_section': {
      const [from] = resolveTarget(song, { section: edit.section })
      const to = Math.max(0, Math.min(song.sections.length - 1, Math.round(edit.to) - 1))
      const sections = [...song.sections]
      const [moved] = sections.splice(from, 1)
      sections.splice(to, 0, moved)
      return { song: { ...song, sections }, summary: `moved ${sectionName(song, from).toLowerCase()} to position ${to + 1}` }
    }
    case 'set_bars': {
      const bars = Math.round(edit.bars)
      if (!(bars >= 1 && bars <= MAX_BARS)) fail(`bars must be 1–${MAX_BARS}`)
      return { song: mapSections(song, edit, (section) => ({ ...section, bars, notes: trimHand(section.notes, bars) })), summary: `made ${targetName(song, edit)} ${bars} bars long` }
    }
    case 'set_section': {
      if (edit.to === undefined && edit.level === undefined) fail('say what to change: the section kind or its energy')
      if (edit.to !== undefined && !SECTION_KINDS.includes(edit.to)) fail(`unknown section kind "${edit.to}"`)
      const name = targetName(song, edit)
      const changed = mapSections(song, edit, (section) => ({
        ...section,
        ...(edit.to ? { kind: edit.to } : {}),
        ...(edit.level !== undefined ? { energy: clampEnergy(edit.level) } : {}),
      }))
      const parts = [edit.to ? `made ${name} a ${SECTION_LABELS[edit.to].toLowerCase()}` : '', edit.level !== undefined ? `set the energy to ${clampEnergy(edit.level)} of 3` : ''].filter(Boolean)
      return { song: changed, summary: parts.join(' and ') }
    }
    case 'set_fill':
      return { song: mapSections(song, edit, (section) => ({ ...section, fill: Boolean(edit.on) })), summary: `${edit.on ? 'added a drum fill at the end of' : 'took the fill out of'} ${targetName(song, edit)}` }
    case 'set_lift': {
      // No target: the last chorus, where a lift usually goes.
      const where: Target = edit.section !== undefined || edit.kind ? edit : (() => {
        const last = song.sections.map((section) => section.kind).lastIndexOf('chorus')
        return last >= 0 ? { section: last + 1 } : {}
      })()
      if (!where.section && !where.kind && edit.on) fail('there is no chorus to lift; say which section')
      return { song: mapSections(song, { ...edit, ...where }, (section) => ({ ...section, lift: Boolean(edit.on) || undefined })), summary: edit.on ? `lifted ${targetName(song, where)}: the filters open, the reverb grows, the guitar comes up and the written melody jumps an octave` : `took the lift off ${targetName(song, where)}` }
    }
    case 'set_progression': {
      if (!Array.isArray(edit.progression) || edit.progression.length < 1 || edit.progression.length > 8) fail('a progression is 1–8 scale degrees')
      return { song: mapSections(song, edit, (section) => ({ ...section, progression: edit.progression.map(Number) })), summary: `set the chords in ${targetName(song, edit)} to ${edit.progression.join('-')}` }
    }
    case 'set_drums': {
      if (!edit.drums || typeof edit.drums !== 'object') fail('drums must be an object of 16-character lines')
      return { song: mapSections(song, edit, (section) => ({ ...section, drums: { ...edit.drums } })), summary: `rewrote the drums in ${targetName(song, edit)}` }
    }
    case 'euclid': {
      if (!isDrumVoice(edit.voice)) fail(`unknown drum "${String(edit.voice)}"`)
      const hits = Math.round(Number(edit.hits))
      if (!Number.isFinite(hits) || hits < 0 || hits > 16) fail('hits must be 0 to 16')
      const cycle = edit.cycle === 8 ? 8 : 16
      const line = euclidLine(hits, Number(edit.rotate) || 0, cycle)
      const drumName = DRUM_LABELS[edit.voice].toLowerCase()
      const named = NAMED_RHYTHMS.find((rhythm) => rhythm.hits === hits && rhythm.cycle === cycle && rhythm.rotate === ((Number(edit.rotate) || 0) % cycle))
      return {
        song: mapSections(song, edit, (section) => {
          const drums = { ...section.drums }
          if (hits === 0) delete drums[edit.voice]
          else drums[edit.voice] = line
          return { ...section, drums, parts: { ...section.parts, drums: true } }
        }),
        summary: hits === 0 ? `took the ${drumName} out of ${targetName(song, edit)}` : `spread ${hits} ${drumName} hits evenly${cycle === 8 ? ' (twice a bar)' : ''}${named ? `, a ${named.name.toLowerCase()},` : ''} in ${targetName(song, edit)}`,
      }
    }
    case 'set_bass':
      return { song: dropLine(mapSections(song, edit, (section) => ({ ...section, bass: String(edit.pattern), notes: withoutHand(section, 'bass') })), 'bass'), summary: `rewrote the bass line in ${targetName(song, edit)}` }
    case 'set_chords':
      return { song: mapSections(song, edit, (section) => ({ ...section, chords: String(edit.pattern) })), summary: `changed the chord rhythm in ${targetName(song, edit)}` }
    case 'set_lead':
      return { song: dropLine(mapSections(song, edit, (section) => ({ ...section, lead: String(edit.pattern), notes: withoutHand(section, 'lead'), parts: { ...section.parts, lead: true } })), 'lead'), summary: `wrote a melody for ${targetName(song, edit)}` }
    case 'set_notes': {
      const part = linePart(edit.part)
      if (!Array.isArray(edit.notes)) fail('notes must be a list')
      const notes = edit.notes.map((note) => ({ step: Math.round(Number(note.step)), length: Math.max(1, Math.round(Number(note.length))), midi: Math.round(Number(note.midi)), velocity: Number(note.velocity ?? 0.8) }))
      const changed = mapSections(song, edit, (section) => ({ ...section, notes: { ...section.notes, [part]: notes }, parts: { ...section.parts, [part]: true } }))
      return { song: changed, summary: notes.length ? `wrote the ${PART_NAME[part]} in ${targetName(song, edit)} note by note (${notes.length} note${notes.length === 1 ? '' : 's'})` : `cleared every ${PART_NAME[part]} note in ${targetName(song, edit)}` }
    }
    case 'shift_notes': {
      const part = linePart(edit.part)
      const semitones = Math.round(Number(edit.semitones))
      if (!semitones || Math.abs(semitones) > 24) fail('shift by 1–24 semitones, up or down')
      const changed = mapSections(song, edit, (section, index) => {
        const notes = playedNotes(song, index, part).map((note) => ({ ...note, midi: note.midi + semitones }))
        if (notes.some((note) => note.midi < 12 || note.midi > 108)) fail(`that takes the ${PART_NAME[part]} out of range`)
        return { ...section, notes: { ...section.notes, [part]: notes } }
      })
      const amount = Math.abs(semitones) % 12 === 0 ? `${Math.abs(semitones) / 12 === 1 ? 'an' : Math.abs(semitones) / 12} octave${Math.abs(semitones) === 12 ? '' : 's'}` : `${Math.abs(semitones)} semitone${Math.abs(semitones) === 1 ? '' : 's'}`
      return { song: changed, summary: `moved the ${PART_NAME[part]} in ${targetName(song, edit)} ${semitones > 0 ? 'up' : 'down'} ${amount}` }
    }
    case 'clear_notes': {
      const part = linePart(edit.part)
      const changed = mapSections(song, edit, (section) => ({ ...section, notes: withoutHand(section, part) }))
      return { song: changed, summary: `put the written ${PART_NAME[part]} back in ${targetName(song, edit)}` }
    }
    case 'set_guitar_riff': {
      const riff = edit.riff ? String(edit.riff) : undefined
      const changed = mapSections(song, edit, (section) => {
        if (!riff) { const { riff: _gone, ...rest } = section; return rest }
        return { ...section, riff, parts: { ...section.parts, chords: true } }
      })
      return { song: changed, summary: riff ? `wrote a guitar riff for ${targetName(song, edit)}` : `put the chords back in place of the riff in ${targetName(song, edit)}` }
    }
    case 'set_swing': {
      const raw = edit.swing !== undefined ? Number(edit.swing) : song.swing + Number(edit.delta ?? 0)
      if (!Number.isFinite(raw)) fail('say how much swing, from 0 (straight) to 0.6')
      const swing = Math.round(Math.max(0, Math.min(0.6, raw)) * 100) / 100
      return { song: { ...song, swing }, summary: swing === 0 ? 'made the groove straight (no swing)' : `set the swing to ${Math.round(swing * 100)}%` }
    }
    case 'set_sound': {
      if (!SYNTH_PARTS.includes(edit.part)) fail(`unknown part "${edit.part}"`)
      const wanted = String(edit.preset).toLowerCase()
      const preset = allPatches().find((patch) => patch.name.toLowerCase() === wanted) ?? allPatches().find((patch) => patch.name.toLowerCase().includes(wanted))
      if (!preset) fail(`no sound called "${edit.preset}"`)
      return { song: { ...song, sounds: { ...song.sounds, [edit.part]: preset } }, summary: `switched the ${edit.part} to "${preset.name}"` }
    }
    case 'set_level': {
      if (!MIX_PARTS.includes(edit.part)) fail(`unknown part "${edit.part}"`)
      const level = Math.max(0, Math.min(1, Number(edit.level)))
      if (Number.isNaN(level)) fail('level must be 0–1')
      return { song: { ...song, levels: { ...song.levels, [edit.part]: level } }, summary: `set the ${edit.part} volume to ${Math.round(level * 100)}%` }
    }
    case 'design_sound': {
      if (!SOUND_PARTS.includes(edit.part)) fail(`unknown part "${edit.part}" (try ${SOUND_PARTS.join(', ')})`)
      const settings = edit.settings && typeof edit.settings === 'object' && !Array.isArray(edit.settings) ? edit.settings : undefined
      const description = typeof edit.description === 'string' ? edit.description.slice(0, 200) : ''
      if (!description.trim() && !settings) fail('describe the sound or give settings')
      const partName = edit.part === 'lead' ? 'melody' : edit.part
      if (edit.part === 'drums') {
        const designed = description ? designKit(description, song.kit) : undefined
        if (description && !designed && !settings) fail(`I don't know how to make drums sound "${description}" yet`)
        const kit = settings ? applyKitSettings(designed?.kit ?? song.kit, settings) : designed!.kit
        return { song: { ...song, kit }, summary: `gave the drums ${designed ? `${article(designed.label)} ${designed.label} sound` : 'a new sound'}` }
      }
      const designed = description ? designPatch(description, song.sounds[edit.part], edit.part) : undefined
      if (description && !designed && !settings) fail(`I don't know how to make the ${partName} sound "${description}" yet`)
      let patch = designed?.patch ?? { ...song.sounds[edit.part], name: `${song.sounds[edit.part].name.replace(/ \(edited\)$/, '')} (edited)` }
      if (settings) patch = applyPatchSettings(patch, settings)
      return { song: { ...song, sounds: { ...song.sounds, [edit.part]: patch } }, summary: `gave the ${partName} ${designed ? `${article(designed.label)} ${designed.label} sound` : 'a new sound'}` }
    }
    case 'set_sample': {
      if (!DRUM_VOICES.includes(edit.voice)) fail(`unknown drum "${edit.voice}"`)
      const label = DRUM_LABELS[edit.voice].toLowerCase()
      const samples = { ...song.samples }
      if (edit.sample === undefined) {
        if (!samples[edit.voice]) fail(`the ${label} is already the synth one`)
        delete samples[edit.voice]
        return { song: { ...song, samples: Object.keys(samples).length ? samples : undefined }, summary: `put the synth ${label} back` }
      }
      const sample = validSample(edit.sample)
      if (!sample) fail('that sample is not a Freesound preview I can load')
      samples[edit.voice] = sample
      if (sample!.source === 'mine') return { song: { ...song, samples }, summary: `put your sound "${sample!.name}" on the ${label}` }
      return { song: { ...song, samples }, summary: `put a real ${label} on: "${sample!.name}" by ${sample!.author} (${sample!.license})` }
    }
    case 'next_song':
      return nextSong(song)
    case 'song_kit': {
      const piece = edit.piece ?? 'all'
      if (!['hook', 'answer', 'drums', 'all'].includes(piece)) fail(`can't rewrite "${piece}" (try hook, answer, drums or all)`)
      const fresh = Boolean(edit.fresh || !song.songKit)
      const onlyDials = !fresh && piece === 'all' && edit.dials && Object.keys(edit.dials).length > 0
      // Same seed for a dial change (the kit just gets looser or tighter); a new one otherwise.
      const seed = onlyDials ? song.songKit!.seed : nextSeed(song.songKit?.seed ?? song.seed)
      const next = applySongKit(song, { seed, dials: edit.dials, piece: fresh ? 'all' : piece, fresh })
      const words: Record<KitPiece, string> = { hook: 'wrote a new bass hook (and a guitar answer to fit it)', answer: 'wrote a new guitar answer', drums: 'wrote new drum patterns A to D', all: onlyDials ? 'reworked the kit with the new dials' : 'wrote a new song kit' }
      return { song: { ...next, seed: nextSeed(song.seed) }, summary: fresh ? 'wrote a song kit: a two-bar bass hook, drum patterns A to D, a guitar answer and a 32-bar form' : words[piece] }
    }
    case 'set_instrument': {
      const id = String(edit.instrument ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
      if (!SOUND_PARTS.includes(edit.part)) fail(`unknown part "${edit.part}"`)
      if (edit.part === 'drums') {
        const setId = DRUM_SETS.find((set) => set.id === id.replace(/_/g, '') || set.name.toLowerCase().replace(/[\s-]+/g, '_') === id)?.id ?? id
        if (id === 'synth' || id === 'synth_drums') {
          if (!song.kit.set) fail('the drums are already synthesized')
          const { set: _set, ...kit } = song.kit
          return { song: { ...song, kit }, summary: 'went back to the synth drums' }
        }
        if (!isDrumSet(setId)) fail(`unknown drum kit "${edit.instrument}" (try ${DRUM_SETS.map((set) => set.id).join(', ')} or synth)`)
        const name = DRUM_SETS.find((set) => set.id === setId)!.name
        return { song: { ...song, kit: { ...song.kit, set: setId } }, summary: `put the drums on the ${name.toLowerCase()}` }
      }
      const partName = edit.part === 'chords' ? 'chords' : edit.part
      if (id === 'synth') {
        const current = song.sounds[edit.part]
        if (!current.sample) fail(`the ${partName} is already a synth`)
        const { sample: _sample, ...patch } = current
        return { song: { ...song, sounds: { ...song.sounds, [edit.part]: { ...patch, name: `${patch.name} (synth)` } } }, summary: `put the ${partName} back on the synth` }
      }
      const patch = instrumentPatch(id)
      if (!patch) fail(`I don't have an instrument called "${edit.instrument}"`)
      return { song: { ...song, sounds: { ...song.sounds, [edit.part]: patch! } }, summary: `put the ${partName} on ${getInstrument(id)!.name.toLowerCase()}` }
    }
    case 'guitar': {
      if (edit.tuning !== undefined && !isGuitarTuning(edit.tuning)) fail(`unknown tuning "${edit.tuning}"`)
      if (edit.amp !== undefined && !isAmpId(edit.amp)) fail(`unknown amp "${edit.amp}"`)
      const tuning = getGuitarTuning(edit.tuning ?? song.guitar?.tuning)
      const amp = getAmp(edit.amp ?? song.guitar?.amp ?? defaultAmpFor(song.genreId))
      const changedAmp = edit.amp !== undefined || !song.guitar || !/guitar/.test(song.sounds.chords.sample ?? '')
      const sounds = changedAmp ? { ...song.sounds, chords: guitarPatch(song.sounds.chords, amp) } : song.sounds
      const said = [edit.tuning !== undefined || !song.guitar ? `tuned the guitar to ${tuning.name.replace(/^Guitar, /, '')}` : '', changedAmp ? `put it through the ${amp.name.toLowerCase()} amp` : ''].filter(Boolean)
      return { song: { ...song, sounds, guitar: { tuning: tuning.id, amp: amp.id } }, summary: said.join(' and ') || 'kept the guitar as it is' }
    }
    case 'next_sound': {
      if (!SOUND_PARTS.includes(edit.part)) fail(`unknown part "${edit.part}" (try ${SOUND_PARTS.join(', ')})`)
      const description = typeof edit.description === 'string' && edit.description.trim() ? edit.description.slice(0, 120) : soundChoices(song, edit.part, 1)[0]
      if (!description) fail(`I'm out of other ${PART_WORDS[edit.part]} sounds for this genre. Describe one, like "roomy live drums"`)
      const swapped = withSound(song, edit.part, description)
      if (!swapped) fail(`I don't know how to make the ${PART_WORDS[edit.part]} sound "${description}" yet`)
      return { song: swapped!.song, summary: `put the ${PART_WORDS[edit.part]} on ${article(swapped!.label)} ${swapped!.label} sound, same notes` }
    }
    case 'restore_sound': {
      if (!SOUND_PARTS.includes(edit.part)) fail(`unknown part "${edit.part}"`)
      const label = String(edit.label ?? 'that sound').slice(0, 60)
      if (edit.part === 'drums') {
        if (!edit.kit || typeof edit.kit !== 'object') fail('that saved kit is missing its settings')
        const kit: KitPatch = { ...applyKitSettings(song.kit, edit.kit as unknown as Record<string, unknown>), voices: (edit.kit as KitPatch).voices }
        if (!(edit.kit as KitPatch).set) delete kit.set
        const samples: SongSamples = {}
        for (const [voice, sample] of Object.entries(edit.samples ?? {})) { const valid = validSample(sample); if (valid && DRUM_VOICES.includes(voice as DrumVoice)) samples[voice as DrumVoice] = valid }
        return { song: { ...song, kit, samples: Object.keys(samples).length ? samples : undefined }, summary: `put the drums back on ${label}` }
      }
      if (!edit.patch || typeof edit.patch !== 'object' || typeof edit.patch.name !== 'string') fail('that saved sound is missing its settings')
      const next: SongSpec = { ...song, sounds: { ...song.sounds, [edit.part]: { ...song.sounds[edit.part], ...edit.patch } } }
      if (edit.part === 'bass') delete next.bassRig
      return { song: next, summary: `put the ${PART_WORDS[edit.part]} back on ${label} (${edit.patch.name})` }
    }
    case 'drum_voice': {
      if (!isDrumTarget(edit.target)) fail(`unknown drum "${edit.target}"`)
      const target = edit.target as Parameters<typeof voicesOf>[0]
      const tweaks = (Array.isArray(edit.tweaks) ? edit.tweaks : []).filter((tweak): tweak is DrumTweak => typeof tweak === 'string' && tweak in TWEAK_SAID)
      if (!tweaks.length && !edit.source) fail('say how the drum should change, like deeper, shorter or brighter')
      let kit = song.kit
      let samples = { ...song.samples }
      const voices = voicesOf(target)
      if (edit.source) {
        if (!['tr808', 'acoustic', 'synth'].includes(edit.source)) fail(`unknown kit "${edit.source}"`)
        for (const voice of voices) {
          if (edit.source === 'synth') delete samples[voice]
          else samples[voice] = { source: 'kit', id: 0, name: `${edit.source === 'tr808' ? '808' : 'Live'} ${voice}`, author: 'Riffmancer kit', license: edit.source === 'acoustic' ? 'CC0' : 'Other', licenseUrl: '', page: '', url: drumSetUrl(edit.source, voice), duration: 0 }
        }
      }
      for (const tweak of tweaks) for (const voice of voices) kit = shapeDrum(kit, voice, tweak)
      const name = drumTargetName(target)
      const said = [edit.source === 'synth' ? `put the synth ${name} back` : edit.source ? `put ${edit.source === 'tr808' ? 'an 808' : 'a live'} ${name} in` : '', tweaks.length ? `made the ${name} ${tweaks.map((tweak) => TWEAK_SAID[tweak]).join(' and ')}` : ''].filter(Boolean).join(' and ')
      return { song: { ...song, kit, samples: Object.keys(samples).length ? samples : undefined }, summary: `${said}, the rest of the kit as it was` }
    }
    case 'bass_rig': {
      if (edit.model !== undefined && !isBassModelId(edit.model)) fail(`unknown bass "${edit.model}"`)
      if (edit.amp !== undefined && !isBassAmpId(edit.amp)) fail(`unknown bass amp "${edit.amp}"`)
      const fallback = song.bassRig ?? defaultBassRigFor(song.genreId)
      const model = getBassModel(edit.model ?? fallback.model)
      const amp = getBassAmp(edit.amp ?? fallback.amp)
      const sounds = { ...song.sounds, bass: bassRigPatch(song.sounds.bass, model, amp) }
      return { song: { ...song, sounds, bassRig: { model: model.id, amp: amp.id } }, summary: `put the bass on a ${model.name} bass through the ${amp.name.toLowerCase()}` }
    }
    case 'guitar_play': {
      if (edit.style !== 'strum' && edit.style !== 'fingers') fail('style must be strum or fingers')
      const wanted = edit.nylon ? 'acoustic_guitar_nylon' : undefined
      const current = song.sounds.chords
      const acousticNow = /^acoustic_guitar/.test(current.sample ?? '')
      const sample = wanted ?? (acousticNow ? current.sample! : 'acoustic_guitar_steel')
      const chords = acousticNow && sample === current.sample ? current : { ...ACOUSTIC_GUITAR, sample, name: sample === 'acoustic_guitar_nylon' ? 'Nylon guitar' : 'Acoustic guitar' }
      const how = edit.style === 'fingers' ? 'fingerpicks' : 'strums'
      return { song: { ...song, sounds: { ...song.sounds, chords }, guitarPlay: edit.style }, summary: `${acousticNow ? 'the acoustic guitar' : `put the chords on ${chords.name.toLowerCase()}, which`} now ${how} ${edit.style === 'fingers' ? 'the chords one string at a time' : 'down and up like a person'}` }
    }
    case 'use_my_sound': {
      if (!['bass', 'chords', 'lead'].includes(edit.part)) fail(`unknown part "${edit.part}"`)
      if (!/^mine:[a-z0-9-]{1,40}$/.test(String(edit.sample))) fail('that is not one of your sounds')
      const root = Math.round(Number(edit.root))
      if (!(root >= 24 && root <= 96)) fail('the sound needs a note between C1 and C7')
      const name = String(edit.name ?? 'Your sound').slice(0, 60)
      const current = song.sounds[edit.part]
      const patch = { ...current, name, sample: edit.sample, sampleRoot: root, attack: 0.002, release: 0.4, cutoff: Math.max(current.cutoff, 3000), drive: 0, driveType: undefined, octave: 0 }
      const partName = edit.part === 'lead' ? 'lead' : edit.part
      return { song: { ...song, sounds: { ...song.sounds, [edit.part]: patch } }, summary: `put your sound "${name}" on the ${partName}, pitched to play every note` }
    }
    case 'set_riff': {
      if (!edit.riff) {
        if (!song.riff) fail('there is no riff of yours in the song')
        const { riff: _riff, ...rest } = song
        return { song: rest, summary: 'took your riff out and went back to the written part' }
      }
      const problems = riffProblems(edit.riff)
      if (problems.length) fail(problems.join('; '))
      const riff: SongRiff = { ...edit.riff, notes: edit.riff.notes.map((note) => ({ ...note })) }
      const progression = edit.progression?.filter((degree) => Number.isInteger(degree) && degree >= 1 && degree <= 7)
      // Every section except the quiet ones plays the riff, over chords that follow it.
      const sections = song.sections.map((section) => ({
        ...section,
        progression: progression?.length ? [...progression] : section.progression,
        parts: { ...section.parts, [riff.part]: !['break', 'breakdown'].includes(section.kind) || section.parts[riff.part] },
      }))
      let sounds = song.sounds
      if (edit.instrument) {
        const patch = instrumentPatch(edit.instrument)
        if (!patch) fail(`I don't have an instrument called "${edit.instrument}"`)
        sounds = { ...sounds, [riff.part]: patch! }
      }
      const where = riff.part === 'bass' ? 'the bass' : 'the lead'
      return { song: { ...song, riff, sections, sounds }, summary: `put your riff on ${where}, looping through the song` }
    }
    default:
      return fail(`unknown change "${(edit as { type?: string }).type}"`)
  }
}

/** A written line goes when that part is rewritten as a pattern. */
function dropLine(song: SongSpec, part: 'bass' | 'lead'): SongSpec {
  if (!song.lines?.[part]) return song
  const { [part]: _gone, ...lines } = song.lines
  return { ...song, lines }
}

/**
 * The "Next" button: a completely different song. Metal rotates to the next of the ten kinds;
 * other genres sometimes jump to a sister style; otherwise the same genre (or style) with
 * everything else fresh: new parts, a different band from the genre's palette, another tempo
 * and key, and a varied song shape. A named style is kept, so its song stays in that style.
 */
function nextSong(song: SongSpec): EditResult {
  const seed = nextSeed(song.seed)
  const random = seededRandom(seed ^ 0x2c1b)
  const style = getStyle(song.style)
  let genreId = song.genreId
  let note = ''
  if (isRiffGenre(song.genreId)) {
    genreId = nextKind(song.genreId)
    note = `moved to the next ${isMetalGenre(song.genreId) ? 'metal' : 'rock'} kind, ${getGenre(genreId).name}, `
  } else if (!style) {
    const sisters = SISTER_GENRES[song.genreId] ?? []
    if (sisters.length && random() < 0.35) {
      genreId = pick(random, sisters)
      note = `sister style, ${getGenre(genreId).name}, `
    }
  }
  const genre = getGenre(genreId)
  const keepStyle = genreId === song.genreId ? style : undefined
  const structure = varyStructure(structureFor(genre), random)
  const bpm = keepStyle ? clampTempo(keepStyle.bpm + Math.round((random() - 0.5) * 16)) : pickTempo(genre, random, song.bpm)
  const scale = keepStyle?.scale ?? (genreId === song.genreId ? song.scale : genre.key.scale)
  const generated = generateSong(genre.id, { seed, bpm, root: pickRoot(random, song.root), scale, structure })
  // Skip any sound the song already has, so pressing Next always changes the band. Metal kinds bring
  // their own band (recorded guitars in the kind's tuning and amp), which already changes per kind.
  const metal = isRiffGenre(genre.id)
  const sounds: Partial<Record<SoundPart, string>> = metal ? {} : pickSounds(genre.id, random)
  for (const part of metal ? [] : SOUND_PARTS) {
    for (let tries = 0; tries < 4 && sameSound(song, part, sounds[part]!); tries += 1) sounds[part] = pickSounds(genre.id, random)[part]
  }
  const styled: SongSpec = { ...generated, style: genreId === song.genreId ? song.style : undefined, swing: keepStyle?.swing ?? generated.swing, levels: song.mix ? generated.levels : song.levels }
  // A known style keeps its signature sounds for the parts it names; the rest come from the palette.
  const described = describeSounds(keepStyle ? setFeel(styled, keepStyle.feel) : styled, { ...sounds, ...(keepStyle && random() < 0.5 ? keepStyle.sounds : {}) })
  const next = trimWordSounds(styled, described.song)
  const key = `${NOTE_NAMES[next.root]} ${SCALE_LABELS[next.scale].toLowerCase()}`
  return { song: next, summary: `something different: "${next.title}", ${next.bpm} BPM in ${key}, ${note}${described.labels.length ? `with ${described.labels.join(', ')}` : bandLine(next)}` }
}

/** Lifts the parts whose sound was built from words, where the genre needs it (see PALETTE_TRIM). */
function trimWordSounds(before: SongSpec, after: SongSpec): SongSpec {
  const trim = PALETTE_TRIM[after.genreId]
  if (!trim) return after
  const sounds = { ...after.sounds }
  for (const part of ['bass', 'chords', 'lead'] as const) {
    if (trim[part] && sounds[part] !== before.sounds[part]) sounds[part] = { ...sounds[part], volume: sounds[part].volume + trim[part]! }
  }
  return { ...after, sounds }
}

/** "on recorded guitars in drop C through a high-gain amp" for a song on the guitar rig. */
function bandLine(song: SongSpec): string {
  if (!song.guitar) return 'a new band'
  const tuning = getGuitarTuning(song.guitar.tuning).name.replace(/^\w+(-string)?, /i, '')
  return `on recorded guitars in ${tuning} through the ${getAmp(song.guitar.amp).name.toLowerCase()} amp`
}

function sameSound(song: SongSpec, part: SoundPart, description: string): boolean {
  if (part === 'drums') {
    const designed = designKit(description, song.kit)
    return Boolean(designed && JSON.stringify(designed.kit) === JSON.stringify(song.kit))
  }
  const designed = designPatch(description, song.sounds[part], part)
  return Boolean(designed && designed.patch.name.toLowerCase() === song.sounds[part].name.toLowerCase())
}

export interface EditsOutcome {
  song: SongSpec
  summaries: string[]
  errors: string[]
}

/** Applies edits in order; an edit that fails is skipped and reported, the rest still apply. */
export function applyEdits(song: SongSpec, edits: SongEdit[]): EditsOutcome {
  let current = song
  const summaries: string[] = []
  const errors: string[] = []
  for (const edit of edits) {
    try {
      const result = applyEdit(current, edit)
      current = dropStale(current, result.song)
      summaries.push(result.summary)
    } catch (error) {
      if (!(error instanceof EditError)) throw error
      errors.push(error.message)
    }
  }
  // Edits that rebuild the song (Next, new genre, new structure) keep your words where the sections still match.
  return { song: keepLyrics(song, current), summaries, errors }
}

/** The songs Fret starts from when there is nothing yet: an empty placeholder for edits to replace. */
export function emptySong(): SongSpec {
  return generateSong('post-punk', { seed: 1, title: 'Untitled' })
}
