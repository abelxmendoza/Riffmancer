import { Midi } from '@tonejs/midi'
import type { DrumPatternText, DrumVoice } from '../../beatmaker/genres'
import { parseDrumPattern, STEPS } from '../../beatmaker/pattern'
import { NOTE_NAMES, SCALE_LABELS } from '../../beatmaker/theory'
import { GM_PROGRAMS } from '../../riff/midi'
import { getInstrument } from '../instruments'
import { SongConductor } from '../player'
import { KIT_PATTERNS, KIT_PATTERN_USE, sectionName, sectionStarts, totalBars, type SongSpec } from '../spec'

/**
 * The song as standard MIDI files for BandLab (or any DAW): one named track per part, drums on
 * channel 10 with General MIDI drum notes, tempo and section markers. Pure, so it is tested.
 */

export const GM_DRUMS: Record<DrumVoice, number> = { kick: 36, rim: 37, snare: 38, clap: 39, closedHat: 42, openHat: 46, tomLow: 45, tomHigh: 50, crash: 49, ride: 51 }
export type MidiPart = 'bass' | 'chords' | 'lead' | 'drums'
export const MIDI_PARTS: MidiPart[] = ['bass', 'chords', 'lead', 'drums']

const PPQ = 480
const STEP_TICKS = PPQ / 4

/** Track names BandLab shows; the song kit's parts say what they are. */
export function trackName(song: SongSpec, part: MidiPart): string {
  if (part === 'drums') return song.songKit ? 'Drums (patterns A-D)' : 'Drums'
  if (part === 'bass' && song.lines?.bass) return 'Bass hook'
  if (part === 'lead' && song.lines?.lead) return 'Guitar answer'
  return song.sounds[part].name.replace(/ \(edited\)$/, '') || part
}

function program(song: SongSpec, part: 'bass' | 'chords' | 'lead'): number {
  const sample = song.sounds[part].sample
  if (sample && GM_PROGRAMS[sample] !== undefined) return GM_PROGRAMS[sample]
  const library = sample ? getInstrument(sample) : undefined
  if (library && 'program' in library && typeof (library as { program?: number }).program === 'number') return (library as { program: number }).program
  return part === 'bass' ? 38 : part === 'chords' ? 89 : 81 // synth bass 1, warm pad, square lead
}

interface NoteOut { midi: number; ticks: number; durationTicks: number; velocity: number }

/** Every note each part plays, start to finish, walking the song like the player does. */
export function songNotes(song: SongSpec): Record<MidiPart, NoteOut[]> {
  const conductor = new SongConductor(() => song)
  const out: Record<MidiPart, NoteOut[]> = { bass: [], chords: [], lead: [], drums: [] }
  const steps = totalBars(song) * STEPS
  for (let index = 0; index < steps; index++) {
    const tick = conductor.tick()
    const ticks = index * STEP_TICKS
    for (const event of tick.events) {
      if (event.part === 'drums') out.drums.push({ midi: GM_DRUMS[event.voice], ticks, durationTicks: STEP_TICKS / 2, velocity: event.velocity })
      else {
        const length = event.part === 'chords' && event.muted ? STEP_TICKS / 2 : event.steps * STEP_TICKS * 0.95
        for (const midi of event.notes) out[event.part].push({ midi, ticks, durationTicks: Math.max(1, Math.round(length)), velocity: event.velocity })
      }
    }
  }
  return out
}

function baseMidi(song: SongSpec, name: string): Midi {
  const midi = new Midi()
  midi.header.setTempo(song.bpm)
  midi.header.timeSignatures.push({ ticks: 0, timeSignature: [4, 4] })
  midi.header.name = name
  return midi
}

/** Adds section markers ("Verse", "Chorus 2") so BandLab's timeline is labelled. */
function addMarkers(midi: Midi, song: SongSpec) {
  sectionStarts(song).forEach((bar, index) => midi.header.meta.push({ type: 'marker', text: sectionName(song, index), ticks: bar * STEPS * STEP_TICKS }))
}

function addPart(midi: Midi, song: SongSpec, part: MidiPart, notes: NoteOut[]) {
  const track = midi.addTrack()
  track.name = trackName(song, part)
  if (part === 'drums') {
    track.channel = 9
    track.instrument.number = 0
  } else {
    track.channel = MIDI_PARTS.indexOf(part)
    track.instrument.number = program(song, part)
  }
  for (const note of notes) track.addNote({ midi: note.midi, ticks: note.ticks, durationTicks: note.durationTicks, velocity: Math.max(0.05, Math.min(1, note.velocity)) })
}

/** The whole song, one track per part. */
export function songToMidi(song: SongSpec): Uint8Array {
  const midi = baseMidi(song, song.title)
  addMarkers(midi, song)
  const notes = songNotes(song)
  for (const part of MIDI_PARTS) if (notes[part].length) addPart(midi, song, part, notes[part])
  return midi.toArray()
}

/** One file per part (BandLab on Android merges multi-track files into one track). */
export function partMidis(song: SongSpec): Partial<Record<MidiPart, Uint8Array>> {
  const notes = songNotes(song)
  const files: Partial<Record<MidiPart, Uint8Array>> = {}
  for (const part of MIDI_PARTS) {
    if (!notes[part].length) continue
    const midi = baseMidi(song, `${song.title} - ${trackName(song, part)}`)
    addMarkers(midi, song)
    addPart(midi, song, part, notes[part])
    files[part] = midi.toArray()
  }
  return files
}

/** Drum patterns A to D as four one-bar clips in a row, each with a marker, for BandLab's Drum Machine. */
export function patternsToMidi(song: SongSpec, patterns: Record<string, DrumPatternText>): Uint8Array {
  const midi = baseMidi(song, `${song.title} - drum patterns`)
  const track = midi.addTrack()
  track.name = 'Drum patterns A-D'
  track.channel = 9
  KIT_PATTERNS.forEach((name, bar) => {
    const pattern = patterns[name]
    if (!pattern) return
    midi.header.meta.push({ type: 'marker', text: `${name} (${KIT_PATTERN_USE[name]})`, ticks: bar * STEPS * STEP_TICKS })
    const grid = parseDrumPattern(pattern)
    for (const [voice, steps] of Object.entries(grid) as [DrumVoice, number[]][]) {
      steps.forEach((velocity, step) => {
        if (velocity > 0) track.addNote({ midi: GM_DRUMS[voice], ticks: (bar * STEPS + step) * STEP_TICKS, durationTicks: STEP_TICKS / 2, velocity })
      })
    }
  })
  return midi.toArray()
}

/** The note that goes in the zip: tempo, key, form, and how to bring it into BandLab. */
export function bandlabReadme(song: SongSpec, files: string[]): string {
  const key = `${NOTE_NAMES[song.root]} ${SCALE_LABELS[song.scale].toLowerCase()}`
  const form = sectionStarts(song).map((bar, index) => `  bar ${bar + 1}: ${sectionName(song, index)} (${song.sections[index].bars} bars)`).join('\n')
  const kit = song.songKit
  return [
    `${song.title}`,
    `Made with Riffmancer.`,
    '',
    `Tempo: ${song.bpm} BPM   Key: ${key}   Time: 4/4   Length: ${totalBars(song)} bars`,
    '',
    'Form:',
    form,
    '',
    ...(kit ? ['Song kit dials: ' + Object.entries(kit.dials).map(([name, value]) => `${name} ${value}`).join(', '), 'Drum patterns: A verse, B chorus, C breakdown, D fill (drum-patterns.mid, one bar each).', ''] : []),
    'Into BandLab:',
    `  1. In BandLab Studio, set the project tempo to ${song.bpm} BPM.`,
    '  2. Drag song.mid in for every part as MIDI (or the files in midi-per-part/ one at a time on Android).',
    '     Swap the instruments in BandLab: Vaporbass for the bass hook, a clean guitar for the answer.',
    '  3. Or drag the WAVs from stems/ in to keep Riffmancer\'s own sounds.',
    '     BandLab adds a little silence to imported audio: drag each audio region back so it starts at bar 1.',
    '  4. mix.wav is the whole song, as a reference while you mix.',
    '',
    'Files:',
    ...files.map((file) => `  ${file}`),
    '',
  ].join('\n')
}
