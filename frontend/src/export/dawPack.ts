import { zipSync } from 'fflate'
import { getGenre, type DrumVoice } from '../beatmaker/genres'
import { NOTE_NAMES, SCALE_LABELS } from '../beatmaker/theory'
import { SongConductor } from '../song/player'
import { sectionName, sectionStarts, totalBars, type SongSpec } from '../song/spec'

/**
 * Universal DAW interchange. Riffmancer does not write proprietary project files
 * (.als/.flp/.rpp are closed or undocumented); WAV stems + Standard MIDI Files are
 * what every DAW reads, so the export pack is built from those. Audio-free and
 * unit-tested; rendering lives in export/engine/.
 */

export const DAW_NAMES = [
  'Ableton Live', 'FL Studio', 'Audacity', 'GarageBand', 'Reaper', 'Logic Pro',
  'Cubase', 'Studio One', 'Bitwig', 'Cakewalk', 'BandLab',
] as const

export const DAW_PACK_LABEL = `DAW export pack — ${DAW_NAMES.join(', ')}…`

export const SUNO_CHAIN =
  'Made with Riffmancer\'s own AI: Fret generates whole songs in Create — no Suno needed. ' +
  'Full chain: Riffmancer AI → stems/MIDI → any DAW. ' +
  'Alternative: already have a song from Suno (or Udio, or any AI song generator)? Download it as WAV or MP3, ' +
  'import it into Stem Lab to split it into stems, rehearse in Live Mode with your part muted, turn stems ' +
  'into MIDI, sing along with lyrics in the Studio — then export this pack into any DAW.'

export const RIGHTS_NOTE =
  'Only import songs you have the rights to use; your Suno plan terms govern commercial use of songs you generate there.'

const DAW_IMPORT: Record<(typeof DAW_NAMES)[number], string> = {
  'Ableton Live': 'Set the project tempo to the BPM above, then drag the WAV stems into Arrangement View at bar 1 (turn Warp off, or set it to the same BPM). Drag .mid files onto MIDI tracks.',
  'FL Studio': 'Set the project tempo to the BPM above, then drag the WAV stems into the Playlist at bar 1, one per track. Drag .mid files onto Channel Rack channels / the Piano Roll.',
  Audacity: 'Unzip the pack, then File > Open and pick open-in-audacity.lof: every stem opens on its own track, lined up at 0:00. For section markers, File > Import > Labels and pick audacity-labels.txt. (Or File > Import > Audio and pick the WAV stems by hand.) Audacity is audio-only, so use the WAVs; the .mid files need a DAW with MIDI tracks.',
  GarageBand: 'Set the project tempo and key to the values above, then drag the WAV stems into the timeline at bar 1. Drag .mid files onto software-instrument tracks.',
  Reaper: 'Set the project BPM to the value above, then Insert > Media File (or drag) all WAV stems at bar 1, one per track; choose "separate tracks" if asked. Drag .mid files onto tracks the same way.',
  'Logic Pro': 'Set the project tempo and key to the values above, then drag the WAV stems into the Tracks area at bar 1. Drag .mid files onto software-instrument tracks.',
  Cubase: 'Set the project tempo to the BPM above (Tempo Track), then drag the WAV stems into the Project window at bar 1. Drag .mid files onto MIDI/instrument tracks.',
  'Studio One': 'Set the song tempo to the BPM above, then drag the WAV stems into the arrangement at bar 1. Drag .mid files onto instrument tracks.',
  Bitwig: 'Set the project tempo to the BPM above, then drag the WAV stems into the Arranger at bar 1. Drag .mid files onto instrument tracks.',
  Cakewalk: 'Set the project tempo to the BPM above, then drag the WAV stems into the Track View at bar 1 (or File > Import > Audio). Drag .mid files onto MIDI tracks.',
  BandLab: 'Create a project at the BPM above, then drag/import the WAV stems so each starts at bar 1. MIDI support is limited there; the WAV stems are the safe route.',
}

export function safeFileName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'riffmancer'
}

export interface DawPackMeta {
  title: string
  bpm: number
  beatsPerBar: number
  /** e.g. "E Phrygian (heavy)"; omit when unknown (imported audio). */
  keyLabel?: string
  genreLabel?: string
  tuningLabel?: string
  sections?: { name: string; startBar: number; bars: number }[]
  files: string[]
  audioNote: string
  midiNote?: string
  lyricsIncluded: boolean
}

export function dawPackReadme(meta: DawPackMeta): string {
  const lines: string[] = [
    `${meta.title} — Riffmancer DAW export pack`,
    '',
    `Works in every DAW: ${DAW_NAMES.join(', ')}, and anything else that reads WAV and MIDI.`,
    'Riffmancer does not generate proprietary project files (.als, .flp, .rpp …) — those formats are',
    'closed or undocumented. WAV stems + Standard MIDI Files are the universal interchange every DAW reads.',
    '',
    `Tempo: ${meta.bpm} BPM`,
    `Time signature: ${meta.beatsPerBar}/4`,
  ]
  if (meta.keyLabel) lines.push(`Key: ${meta.keyLabel}`)
  if (meta.genreLabel) lines.push(`Genre/style: ${meta.genreLabel}`)
  if (meta.tuningLabel) lines.push(`Guitar tuning: ${meta.tuningLabel}`)
  lines.push('', 'Alignment: every WAV stem is the same length and starts at the same point.')
  lines.push('Drop them all at bar 1 / 0:00 in your DAW and they line up. Set the DAW tempo first.')
  lines.push('', `Audio: ${meta.audioNote}`)
  if (meta.midiNote) lines.push(`MIDI: ${meta.midiNote}`)
  if (meta.sections?.length) {
    lines.push('', 'Sections (bar numbers are 1-based, for markers in your DAW):')
    for (const section of meta.sections) lines.push(`  Bar ${section.startBar}: ${section.name} (${section.bars} bars)`)
  }
  lines.push('', 'Files in this pack:')
  for (const file of meta.files) lines.push(`  ${file}`)
  if (meta.lyricsIncluded) lines.push('', 'Lyrics are in lyrics.txt.')
  lines.push('', 'Import instructions by DAW:')
  for (const daw of DAW_NAMES) lines.push(`  ${daw}: ${DAW_IMPORT[daw]}`)
  lines.push('', SUNO_CHAIN, '', RIGHTS_NOTE, '')
  return lines.join('\n')
}

// ---- Audacity ----

export const AUDACITY_LOF = 'open-in-audacity.lof'
export const AUDACITY_LABELS = 'audacity-labels.txt'

/**
 * Audacity "List of Files" (.lof): opening it with File > Open imports every listed file
 * as its own track. Paths are relative to the .lof, so it works wherever the zip is unpacked.
 */
export function audacityLof(audioFiles: string[]): string {
  // stems/00-all-vocals.wav repeats the vocal tracks already listed, so it stays out of the import.
  const stems = audioFiles.filter((file) => file.startsWith('stems/') && file.endsWith('.wav') && !file.endsWith('/00-all-vocals.wav')).sort()
  const list = stems.length ? stems : audioFiles.filter((file) => file.endsWith('.wav')).sort()
  return list.map((file) => `file "${file.replace(/"/g, '')}" offset 0`).join('\n') + '\n'
}

/** Seconds from the top of the song to the start of a 1-based bar. */
export function barToSeconds(bar: number, bpm: number, beatsPerBar: number): number {
  return ((bar - 1) * beatsPerBar * 60) / bpm
}

/**
 * Audacity label track (File > Import > Labels): one "start<TAB>end<TAB>name" line per
 * section, in seconds. Returns '' when there are no sections.
 */
export function audacityLabels(sections: { name: string; startBar: number; bars: number }[], bpm: number, beatsPerBar: number): string {
  if (!sections.length || bpm <= 0) return ''
  const fmt = (seconds: number) => seconds.toFixed(6)
  return sections.map((section) => {
    const start = barToSeconds(section.startBar, bpm, beatsPerBar)
    const end = barToSeconds(section.startBar + section.bars, bpm, beatsPerBar)
    return `${fmt(start)}\t${fmt(end)}\t${section.name.replace(/[\t\n]/g, ' ')}`
  }).join('\n') + '\n'
}

/** Adds the Audacity project list (and section labels when known) to a pack's files. */
export function addAudacityFiles(files: Record<string, Uint8Array | string>, sections: { name: string; startBar: number; bars: number }[] | undefined, bpm: number, beatsPerBar: number): void {
  files[AUDACITY_LOF] = audacityLof(Object.keys(files))
  const labels = audacityLabels(sections ?? [], bpm, beatsPerBar)
  if (labels) files[AUDACITY_LABELS] = labels
}

/** Zips pack files (text files may be strings). README.txt should be one of them. */
export function assembleDawPack(files: Record<string, Uint8Array | string>): Uint8Array {
  const encoded: Record<string, Uint8Array> = {}
  for (const [name, content] of Object.entries(files)) {
    encoded[name] = typeof content === 'string' ? new TextEncoder().encode(content) : content
  }
  return zipSync(encoded, { level: 0 })
}

// ---- Standard MIDI File writing (format 1, PPQ 480) ----

export const MIDI_PPQ = 480
const TICKS_PER_STEP = MIDI_PPQ / 4 // one 16th note

export interface MidiNote {
  /** Start in 16th-note steps from the top of the song. */
  step: number
  /** Length in 16th-note steps (fractions allowed, e.g. palm-muted 0.5). */
  steps: number
  note: number
  velocity: number // 0-1
}

export interface MidiTrack {
  name: string
  channel: number // 0-15; drums use 9 (GM channel 10)
  program?: number
  notes: MidiNote[]
}

/** General MIDI drum map for Riffmancer voices. */
export const GM_DRUM_NOTES: Record<DrumVoice, number> = {
  kick: 36, snare: 38, clap: 39, rim: 37, closedHat: 42,
  openHat: 46, ride: 51, crash: 49, tomHigh: 50, tomLow: 45,
}

function varLen(value: number): number[] {
  const bytes = [value & 0x7f]
  let rest = value >> 7
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80)
    rest >>= 7
  }
  return bytes
}

function chunk(type: string, data: number[]): number[] {
  return [...type].map((char) => char.charCodeAt(0)).concat(
    [(data.length >> 24) & 0xff, (data.length >> 16) & 0xff, (data.length >> 8) & 0xff, data.length & 0xff],
    data,
  )
}

function trackChunk(events: { tick: number; bytes: number[] }[]): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick)
  const data: number[] = []
  let last = 0
  for (const event of sorted) {
    data.push(...varLen(Math.max(0, event.tick - last)), ...event.bytes)
    last = event.tick
  }
  data.push(0x00, 0xff, 0x2f, 0x00) // end of track
  return chunk('MTrk', data)
}

/** Builds a Standard MIDI File (format 1) any DAW can import. */
export function buildMidiFile(tracks: MidiTrack[], options: { bpm: number; beatsPerBar: number; title: string; swing?: number }): Uint8Array {
  const swingTicks = Math.round((options.swing ?? 0) * TICKS_PER_STEP)
  const tickOf = (step: number) => Math.round(step * TICKS_PER_STEP) + (Math.floor(step) % 2 === 1 ? swingTicks : 0)
  const microsPerBeat = Math.round(60_000_000 / options.bpm)
  const conductor = trackChunk([
    { tick: 0, bytes: [0xff, 0x03, ...varLen(options.title.length), ...[...options.title].map((char) => char.charCodeAt(0) & 0x7f)] },
    { tick: 0, bytes: [0xff, 0x51, 0x03, (microsPerBeat >> 16) & 0xff, (microsPerBeat >> 8) & 0xff, microsPerBeat & 0xff] },
    { tick: 0, bytes: [0xff, 0x58, 0x04, options.beatsPerBar, 2, 24, 8] },
  ])
  const trackChunks = tracks.map((track) => {
    const events: { tick: number; bytes: number[] }[] = [
      { tick: 0, bytes: [0xff, 0x03, ...varLen(track.name.length), ...[...track.name].map((char) => char.charCodeAt(0) & 0x7f)] },
    ]
    if (track.program !== undefined && track.channel !== 9) {
      events.push({ tick: 0, bytes: [0xc0 | track.channel, track.program & 0x7f] })
    }
    for (const note of track.notes) {
      const start = tickOf(note.step)
      const end = Math.max(start + 10, tickOf(note.step + note.steps) - 5)
      const velocity = Math.max(1, Math.min(127, Math.round(note.velocity * 127)))
      events.push({ tick: start, bytes: [0x90 | track.channel, note.note & 0x7f, velocity] })
      events.push({ tick: end, bytes: [0x80 | track.channel, note.note & 0x7f, 0] })
    }
    return trackChunk(events)
  })
  const header = chunk('MThd', [0, 1, ((tracks.length + 1) >> 8) & 0xff, (tracks.length + 1) & 0xff, (MIDI_PPQ >> 8) & 0xff, MIDI_PPQ & 0xff])
  return new Uint8Array([...header, ...conductor, ...trackChunks.flat()])
}

export type SongPart = 'drums' | 'bass' | 'chords' | 'lead'

export const SONG_PART_LABELS: Record<SongPart, string> = {
  drums: 'Drums', bass: 'Bass', chords: 'Chords / rhythm guitar', lead: 'Lead / solo',
}

/** Walks a whole Create song and collects every note, per part. Pure; no audio. */
export function songMidiTracks(song: SongSpec): MidiTrack[] {
  const notes: Record<SongPart, MidiNote[]> = { drums: [], bass: [], chords: [], lead: [] }
  const conductor = new SongConductor(() => song)
  const totalSteps = totalBars(song) * 16
  for (let step = 0; step < totalSteps; step += 1) {
    const tick = conductor.tick()
    for (const event of tick.events) {
      if (event.part === 'drums') {
        notes.drums.push({ step, steps: 0.25, note: GM_DRUM_NOTES[event.voice], velocity: event.velocity })
      } else {
        for (const note of event.notes) {
          notes[event.part].push({ step, steps: event.steps, note, velocity: event.velocity })
        }
      }
    }
  }
  const meta: Record<SongPart, { channel: number; program?: number }> = {
    drums: { channel: 9 },
    bass: { channel: 0, program: 33 }, // GM electric bass (finger)
    chords: { channel: 1, program: 30 }, // GM distortion guitar
    lead: { channel: 2, program: 30 },
  }
  return (Object.keys(notes) as SongPart[])
    .filter((part) => notes[part].length > 0)
    .map((part) => ({ name: SONG_PART_LABELS[part], ...meta[part], notes: notes[part] }))
}

export function songKeyLabel(song: SongSpec): string {
  return `${NOTE_NAMES[song.root]} ${SCALE_LABELS[song.scale]}`
}

export function songSectionsMeta(song: SongSpec): { name: string; startBar: number; bars: number }[] {
  const starts = sectionStarts(song)
  return song.sections.map((section, index) => ({
    name: sectionName(song, index),
    startBar: starts[index] + 1,
    bars: section.bars,
  }))
}

export function songGenreMeta(song: SongSpec): { genreLabel: string; tuningLabel?: string } {
  const genre = getGenre(song.genreId)
  return {
    genreLabel: genre.amp ? `${genre.name} (${genre.amp})` : genre.name,
    tuningLabel: genre.tuning?.label,
  }
}
