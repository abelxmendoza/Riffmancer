import { DRIVE_TYPES } from '../audio/drive.js'
import { DRUM_VOICES, GENRES, getGenre } from '../beatmaker/genres/index.js'
import { chordLabel, NOTE_NAMES, SCALES } from '../beatmaker/theory.js'
import { partLabel } from '../stage/instruments.js'
import { SYNTH_TWEAKS } from '../beatmaker/tweak.js'
import type { SongEdit } from './edit'
import { instrumentNames, KIT_RANGES, PATCH_RANGES, SOUND_PARTS, soundWords } from './sound.js'
import { STYLES } from './styles.js'
import { DRUM_SETS, INSTRUMENT_LIBRARY } from './instruments.js'
import { AMPS, GUITAR_TUNINGS } from './guitar.js'
import { BASS_AMPS, BASS_MODELS } from './bassRig.js'
import { SECTION_KINDS, type SongSpec } from './spec.js'

/**
 * The live AI's toolbox: one tool per song edit, so Claude changes the song through exactly the
 * same rules as the offline brain and the drawer. Plain JSON Schema, no SDK types, so the
 * client tests can check them too.
 */

export interface ToolDefinition {
  name: SongEdit['type']
  description: string
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
}

const kind = { type: 'string', enum: [...SECTION_KINDS], description: 'Every section of this kind (e.g. "chorus" = all choruses).' }
const section = { type: 'integer', minimum: 1, description: '1-based position of one section in the song.' }
const target = { section, kind }
const part16 = (what: string) => ({ type: 'string', minLength: 16, maxLength: 16, description: what })

const describeHint = `Plain words, e.g. "fuzzy wide guitars", "deep gliding 808", "glassy bells, echoey". Instruments: ${instrumentNames().join(', ')}. Describing words: ${soundWords().join(', ')}.`
const sounds = {
  type: 'object',
  description: `How each part should sound. ${describeHint}`,
  properties: Object.fromEntries(SOUND_PARTS.map((part) => [part, { type: 'string', maxLength: 200 }])),
  additionalProperties: false,
}
const style = { type: 'string', maxLength: 40, description: `A style name. Known styles bring their own tempo, mood, feel and sounds: ${STYLES.map((item) => item.id).join(', ')}. Any other name is kept as a label; then also give genre (the closest engine) and sounds.` }
const genre = { type: 'string', enum: GENRES.map((item) => item.id), description: 'The song engine: its grooves and song shapes. Optional when style is a known style.' }

export const SONG_TOOLS: ToolDefinition[] = [
  {
    name: 'new_song',
    description: 'Write a brand-new song, replacing the current one. Use for "make me a ... song". Any genre works: use a known style, or the closest engine plus a style label and sound descriptions. Leave structure out to use the usual song shape.',
    input_schema: {
      type: 'object',
      properties: {
        genre,
        style,
        sounds,
        bpm: { type: 'integer', minimum: 60, maximum: 240 },
        root: { type: 'integer', minimum: 0, maximum: 11, description: 'Key root, 0 = C, 4 = E, 9 = A.' },
        scale: { type: 'string', enum: Object.keys(SCALES) },
        title: { type: 'string' },
        structure: { type: 'array', maxItems: 16, items: { type: 'object', properties: { kind, bars: { type: 'integer', minimum: 1, maximum: 32 } }, required: ['kind', 'bars'] } },
      },
    },
  },
  { name: 'change_genre', description: 'Rewrite the current song in another genre or style, keeping its section layout.', input_schema: { type: 'object', properties: { genre, style, sounds } } },
  { name: 'set_tempo', description: 'Set the tempo (bpm) or nudge it (delta, e.g. +10).', input_schema: { type: 'object', properties: { bpm: { type: 'integer', minimum: 60, maximum: 240 }, delta: { type: 'integer' } } } },
  { name: 'set_key', description: 'Change key root and/or scale (mood). minor = dark, phrygian = evil/heavy, major = bright, dorian = moody.', input_schema: { type: 'object', properties: { root: { type: 'integer', minimum: 0, maximum: 11 }, scale: { type: 'string', enum: Object.keys(SCALES) } } } },
  { name: 'set_title', description: 'Rename the song.', input_schema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } },
  { name: 'regenerate', description: 'Write a fresh version of one layer (or everything) for the target sections.', input_schema: { type: 'object', properties: { what: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead', 'progression', 'all'], description: 'chords = chord rhythm, progression = which chords.' }, ...target }, required: ['what'] } },
  { name: 'energy', description: 'Make target sections hit harder (up) or calmer (down).', input_schema: { type: 'object', properties: { direction: { type: 'string', enum: ['up', 'down'] }, ...target }, required: ['direction'] } },
  { name: 'feel', description: 'Change the drum feel: half-time (heavy, slow), double-time (fast punk beat) or normal.', input_schema: { type: 'object', properties: { feel: { type: 'string', enum: ['half', 'normal', 'double'] }, ...target }, required: ['feel'] } },
  { name: 'tone', description: 'Change how an instrument sounds.', input_schema: { type: 'object', properties: { tweak: { type: 'string', enum: SYNTH_TWEAKS }, part: { type: 'string', enum: ['bass', 'chords', 'lead', 'all'] } }, required: ['tweak'] } },
  { name: 'parts', description: 'Turn an instrument on or off in target sections (lead = the melody).', input_schema: { type: 'object', properties: { part: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead'] }, on: { type: 'boolean' }, ...target }, required: ['part', 'on'] } },
  { name: 'add_section', description: 'Add a section. By default it copies the last section of that kind and goes before the outro.', input_schema: { type: 'object', properties: { kind, bars: { type: 'integer', minimum: 1, maximum: 32 }, position: { type: 'integer', minimum: 1, description: '1-based position to insert at.' }, copy: { type: 'integer', minimum: 1, description: 'Copy this section number instead.' } }, required: ['kind'] } },
  { name: 'remove_section', description: 'Remove one section by its position.', input_schema: { type: 'object', properties: { section }, required: ['section'] } },
  { name: 'move_section', description: 'Move a section to a new position.', input_schema: { type: 'object', properties: { section, to: { type: 'integer', minimum: 1 } }, required: ['section', 'to'] } },
  { name: 'set_bars', description: 'Set how many bars target sections last (1–32).', input_schema: { type: 'object', properties: { bars: { type: 'integer', minimum: 1, maximum: 32 }, ...target }, required: ['bars'] } },
  { name: 'set_section', description: 'Change what target sections are (to: verse, chorus, bridge...) and/or set their energy exactly (level 1 quiet, 2 normal, 3 full power).', input_schema: { type: 'object', properties: { to: { type: 'string', enum: [...SECTION_KINDS], description: 'What the section becomes.' }, level: { type: 'integer', minimum: 1, maximum: 3 }, ...target } } },
  { name: 'set_fill', description: 'Turn the drum fill at the end of target sections on or off.', input_schema: { type: 'object', properties: { on: { type: 'boolean' }, ...target }, required: ['on'] } },
  { name: 'set_lift', description: 'Chorus lift on or off for target sections (default: the last chorus): filters open, reverb grows, the guitar and lead come up 2-3 dB, a written melody plays an octave up.', input_schema: { type: 'object', properties: { on: { type: 'boolean' }, ...target }, required: ['on'] } },
  {
    name: 'song_kit',
    description: 'Song kit: a two-bar plucked-bass hook, four related drum patterns (A verse, B chorus, C breakdown, D fill), a sparse clean-guitar answer and a 32-bar form (intro, verse, chorus, breakdown, final lifted chorus). piece rewrites one part of an existing kit; dials (0-100) set the randomness.',
    input_schema: { type: 'object', properties: { piece: { type: 'string', enum: ['hook', 'answer', 'drums', 'all'] }, fresh: { type: 'boolean', description: 'Start a new kit and its sounds' }, dials: { type: 'object', properties: { fills: { type: 'integer', minimum: 0, maximum: 100 }, octaves: { type: 'integer', minimum: 0, maximum: 100 }, rests: { type: 'integer', minimum: 0, maximum: 100 }, accents: { type: 'integer', minimum: 0, maximum: 100 } }, additionalProperties: false } } },
  },
  { name: 'set_progression', description: 'Set the chords as scale degrees 1–7, one per bar, repeating (e.g. [1, 6, 3, 7]).', input_schema: { type: 'object', properties: { progression: { type: 'array', items: { type: 'integer', minimum: 1, maximum: 7 }, minItems: 1, maxItems: 8 }, ...target }, required: ['progression'] } },
  {
    name: 'set_drums',
    description: 'Write the drum pattern for target sections. One 16-character line per drum, one character per 16th note: X accent, x hit, o ghost, . rest. Omit drums that don\'t play.',
    input_schema: { type: 'object', properties: { drums: { type: 'object', properties: Object.fromEntries(DRUM_VOICES.map((voice) => [voice, part16(voice)])), additionalProperties: false }, ...target }, required: ['drums'] },
  },
  { name: 'euclid', description: 'Euclidean rhythm: spread a number of hits as evenly as possible across the bar on one drum, replacing that drum\'s line (0 hits removes it). cycle 8 repeats the pattern twice a bar (3 hits on cycle 8 = tresillo, 5 = cinquillo); rotate shifts it later by 16th notes. Great for fresh grooves: 4 kicks = four on the floor, 5 or 7 on hats or rims = rolling and off-balance.', input_schema: { type: 'object', properties: { voice: { type: 'string', enum: [...DRUM_VOICES] }, hits: { type: 'integer', minimum: 0, maximum: 16 }, rotate: { type: 'integer', minimum: 0, maximum: 15 }, cycle: { type: 'integer', enum: [8, 16] }, ...target }, required: ['voice', 'hits'] } },
  { name: 'set_bass', description: 'Bass rhythm for target sections, 16 characters relative to the chord: R root accent, r soft root, 3 third, 5 fifth, 7 seventh, 8 octave, - hold, . rest.', input_schema: { type: 'object', properties: { pattern: part16('bass pattern'), ...target }, required: ['pattern'] } },
  { name: 'set_chords', description: 'Chord rhythm for target sections, 16 characters: X accent, x hit, m palm-muted chug, - hold, . rest.', input_schema: { type: 'object', properties: { pattern: part16('chord rhythm'), ...target }, required: ['pattern'] } },
  { name: 'set_lead', description: 'Melody for target sections, 16/32/48/64 characters that repeat. Digits 0–9 are scale steps above the current chord root (0 root, 2 third, 4 fifth, 7 octave), - holds, . rests. Also turns the melody on.', input_schema: { type: 'object', properties: { pattern: { type: 'string', minLength: 16, maxLength: 64 }, ...target }, required: ['pattern'] } },
  {
    name: 'set_notes',
    description: 'Write the bass or the lead (melody) note by note for target sections, replacing what plays there. step counts 16th notes from the start of the section (bar 2 starts at 16), length is in 16ths, midi is the MIDI note (bass usually 28-52, lead 55-84), velocity 0-1. The notes do not follow chord changes, so pick pitches that fit the chords. An empty list makes the part silent there.',
    input_schema: { type: 'object', properties: { part: { type: 'string', enum: ['bass', 'lead'] }, notes: { type: 'array', maxItems: 512, items: { type: 'object', properties: { step: { type: 'integer', minimum: 0 }, length: { type: 'integer', minimum: 1 }, midi: { type: 'integer', minimum: 12, maximum: 108 }, velocity: { type: 'number', minimum: 0.05, maximum: 1 } }, required: ['step', 'length', 'midi'] } }, ...target }, required: ['part', 'notes'] },
  },
  { name: 'set_guitar_riff', description: 'A guitar riff played on the chords part of target sections instead of chord hits (the bass doubles it). One character per 16th, 16-64 characters, counted from each bar\'s chord root on the low string: m palm-muted chug (M accented), 0-9 a-c a single note that many semitones up, P Q R S T U V W a ringing power chord on 0 1 3 5 6 7 8 10 semitones up (lowercase softer), Y/Z two-note boogie shapes, O the full chord strummed down (o up), - hold, . rest. Leave riff out to go back to chords.', input_schema: { type: 'object', properties: { riff: { type: 'string', minLength: 16, maxLength: 64 }, ...target } } },
  { name: 'set_swing', description: 'Swing: how late the off-beat 16ths land. swing sets it exactly (0 straight, 0.15 light, 0.3 shuffle, 0.6 heavy); delta nudges it.', input_schema: { type: 'object', properties: { swing: { type: 'number', minimum: 0, maximum: 0.6 }, delta: { type: 'number', minimum: -0.6, maximum: 0.6 } } } },
  { name: 'shift_notes', description: 'Move the bass or the lead up or down in target sections (12 = an octave), keeping the rhythm. Writes the part out as notes, so it can be edited by hand afterwards.', input_schema: { type: 'object', properties: { part: { type: 'string', enum: ['bass', 'lead'] }, semitones: { type: 'integer', minimum: -24, maximum: 24 }, ...target }, required: ['part', 'semitones'] } },
  { name: 'clear_notes', description: 'Drop notes written by hand for the bass or the lead in target sections, so the written pattern plays again.', input_schema: { type: 'object', properties: { part: { type: 'string', enum: ['bass', 'lead'] }, ...target }, required: ['part'] } },
  { name: 'set_sound', description: 'Switch an instrument to a named preset sound.', input_schema: { type: 'object', properties: { part: { type: 'string', enum: ['bass', 'chords', 'lead'] }, preset: { type: 'string' } }, required: ['part', 'preset'] } },
  {
    name: 'design_sound',
    description: `Change how one part sounds, from a description and/or exact settings. Use for any request about instruments or tone ("make the bass an 808", "guitars fuzzier and wider", "roomy drums"). ${describeHint}`,
    input_schema: {
      type: 'object',
      properties: {
        part: { type: 'string', enum: SOUND_PARTS },
        description: { type: 'string', maxLength: 200 },
        settings: {
          type: 'object',
          description: 'Optional exact numbers, applied after the description. Synth parts: wave (sine, triangle, sawtooth, square, fatsawtooth, fatsquare, fattriangle) and these ranges; drums: the kit ranges.',
          properties: {
            wave: { type: 'string', enum: ['sine', 'triangle', 'sawtooth', 'square', 'fatsawtooth', 'fatsquare', 'fattriangle'] },
            driveType: { type: 'string', enum: [...DRIVE_TYPES], description: 'Distortion flavour: overdrive (warm amp), distortion (hard), fuzz (buzzy), tape (soft), bitcrush (8-bit). Set drive above 0 too.' },
            ...Object.fromEntries(Object.entries({ ...PATCH_RANGES, ...KIT_RANGES }).map(([key, [minimum, maximum]]) => [key, { type: 'number', minimum, maximum }])),
          },
          additionalProperties: false,
        },
      },
      required: ['part'],
    },
  },
  {
    name: 'next_song',
    description: 'The player doesn\'t like the song or wants "something totally different": writes a completely different song with a different band (real and synth instruments from the genre palette), tempo, key and song shape. Metal rotates to the next of the ten metal kinds; other genres stay in genre (a named style is kept) or sometimes jump to a sister style.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'set_instrument',
    description: `Play a part on a real recorded instrument (General MIDI soundfont) or a bundled real drum kit, by id; "synth" goes back to the synthesizer. Use design_sound instead when the player describes the sound in words. Drum kits: ${DRUM_SETS.map((set) => `${set.id} (${set.name})`).join(', ')}. Instruments: ${INSTRUMENT_LIBRARY.map((instrument) => instrument.id).join(', ')}.`,
    input_schema: { type: 'object', properties: { part: { type: 'string', enum: SOUND_PARTS }, instrument: { type: 'string', maxLength: 40 } }, required: ['part', 'instrument'] },
  },
  {
    name: 'guitar',
    description: `Put the chords on an electric guitar with a tuning and/or an amp. Chords are voiced for the tuning (power chords on high-gain amps, low roots in drop tunings). Tunings: ${GUITAR_TUNINGS.map((tuning) => `${tuning.id} (${tuning.name})`).join(', ')}. Amps: ${AMPS.map((amp) => `${amp.id} (${amp.about})`).join(' ')}`,
    input_schema: { type: 'object', properties: { tuning: { type: 'string', enum: GUITAR_TUNINGS.map((tuning) => tuning.id) }, amp: { type: 'string', enum: AMPS.map((amp) => amp.id) } } },
  },
  {
    name: 'guitar_play',
    description: 'Make the chords an acoustic guitar that strums (down on the beat, up on the offbeat) or fingerpicks one string at a time. nylon: true for a classical/nylon guitar.',
    input_schema: { type: 'object', properties: { style: { type: 'string', enum: ['strum', 'fingers'] }, nylon: { type: 'boolean' } }, required: ['style'] },
  },
  {
    name: 'next_sound',
    description: 'Put one instrument on a different sound and keep its notes ("different drums", "change the bass sound"). With description, that sound ("acoustic kit, roomy", "clean guitar, echoey"); without, the next one from the genre\'s palette. For drums it replaces the whole kit.',
    input_schema: { type: 'object', properties: { part: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead'] }, description: { type: 'string', maxLength: 120 } }, required: ['part'] },
  },
  {
    name: 'drum_voice',
    description: 'Change one drum and leave the rest of the kit: "deeper kick", "snare like a gunshot" (gunshot), "shorter hats", "808 kick" (source tr808), "live snare" (source acoustic). target: kick, snare, clap, rim, closedHat, openHat, hats, ride, crash, cymbals, tomHigh, tomLow, toms.',
    input_schema: { type: 'object', properties: { target: { type: 'string' }, tweaks: { type: 'array', items: { type: 'string', enum: ['deeper', 'higher', 'longer', 'shorter', 'louder', 'quieter', 'softer', 'brighter', 'darker', 'punchier', 'gunshot', 'trashy'] } }, source: { type: 'string', enum: ['tr808', 'acoustic', 'synth'] } }, required: ['target'] },
  },
  {
    name: 'bass_rig',
    description: `Put the bass on a bass rig: a bass by how it's built, and/or an amp. Basses: ${BASS_MODELS.map((model) => `${model.id} (${model.recipe})`).join(' ')} Amps: ${BASS_AMPS.map((amp) => `${amp.id} (${amp.about})`).join(' ')} An "SVT" is tube; "Darkglass" is grind; "jazz bass" is j-style, not upright.`,
    input_schema: { type: 'object', properties: { model: { type: 'string', enum: BASS_MODELS.map((model) => model.id) }, amp: { type: 'string', enum: BASS_AMPS.map((amp) => amp.id) } } },
  },
  { name: 'set_level', description: 'Set an instrument\'s volume, 0–1.', input_schema: { type: 'object', properties: { part: { type: 'string', enum: ['drums', 'bass', 'chords', 'lead'] }, level: { type: 'number', minimum: 0, maximum: 1 } }, required: ['part', 'level'] } },
]

const TOOL_NAMES = new Set<string>(SONG_TOOLS.map((tool) => tool.name))

/** Turns a tool call into an edit. Values are checked again by `applyEdit`. */
export function editFromToolCall(name: string, input: unknown): SongEdit | undefined {
  if (!TOOL_NAMES.has(name) || !input || typeof input !== 'object' || Array.isArray(input)) return undefined
  return { ...(input as Record<string, unknown>), type: name } as SongEdit
}

/** A compact copy of the song for the model to read (drops sound-design numbers it doesn't need). */
export function songForModel(song: SongSpec | undefined, focus?: { section?: number; playing?: boolean }) {
  if (!song) return null
  const genre = getGenre(song.genreId)
  const chordName = (degree: number) => chordLabel(degree, song.root, song.scale, genre.voicing).name
  return {
    title: song.title,
    genre: song.genreId,
    style: song.style,
    bpm: song.bpm,
    swing: song.swing,
    key: `${NOTE_NAMES[song.root]} ${song.scale}`,
    root: song.root,
    scale: song.scale,
    /** What each part is played on, the way the player sees it. */
    instruments: { drums: DRUM_SETS.find((set) => set.id === song.kit.set)?.name ?? 'synth kit', bass: 'Bass', chords: partLabel(song, 'chords'), lead: partLabel(song, 'lead') },
    sounds: { bass: song.sounds.bass.name, chords: song.sounds.chords.name, lead: song.sounds.lead.name, drums: song.kit },
    levels: song.levels,
    mixed: song.mix ? { lufs: song.mix.lufs } : undefined,
    guitar: song.guitar,
    bassRig: song.bassRig,
    playersRiff: song.riff ? { part: song.riff.part, bars: song.riff.steps / 16, notes: song.riff.notes.length } : undefined,
    lyrics: song.sections.some((section) => section.lyrics?.trim()) ? 'written (edit them on the Lyrics tab)' : 'none yet',
    /** The section open on the player's screen: "this section", "here" and "this part" mean it. */
    focus: focus?.section !== undefined ? { section: focus.section + 1, kind: song.sections[focus.section]?.kind, playing: Boolean(focus.playing) } : undefined,
    sections: song.sections.map((section, index) => ({
      position: index + 1,
      kind: section.kind,
      bars: section.bars,
      energy: section.energy,
      progression: section.progression,
      chords: section.progression.map(chordName).join(' '),
      parts: section.parts,
      fill: section.fill,
      lift: section.lift || undefined,
      drums: section.drums,
      bassPattern: section.bass,
      chordRhythm: section.chords,
      lead: section.lead,
      guitarRiff: section.riff,
      lyricLines: section.lyrics?.trim() ? section.lyrics.trim().split('\n').length : undefined,
      /** Notes written by hand (set_notes), as [step, length, midi]; they replace that part's pattern here. */
      handNotes: section.notes ? Object.fromEntries(Object.entries(section.notes).map(([part, notes]) => [part, notes!.slice(0, 64).map((note) => [note.step, note.length, note.midi])])) : undefined,
    })),
  }
}
