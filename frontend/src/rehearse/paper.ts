import { Midi } from '@tonejs/midi'
import { renderTab, type Tuning } from '../riff/tab'
import { NOTE_NAMES } from '../beatmaker/theory'
import { stepOf } from './beats'
import { chordName, type ChordSpan } from './chords'
import { DRUMS, type DrumHit } from './drums'
import { groupNotes, type FretNote, type TimedNote } from './parts'

/** A part you can print or send to the player: tab, note names or drum tab, in bars with section names. */

export interface PaperInfo { title: string; part: string; bpm?: number; key?: string; beats: number[]; downbeat: number; sections: { name: string; time: number }[]; chords?: readonly ChordSpan[] }

const PER_BAR = 16

function pages(info: PaperInfo, last: number, write: (firstBar: number, bars: number) => string): string {
  const first = Math.floor(Math.min(0, stepOf(info.beats[0] ?? 0, info.beats, info.downbeat)) / PER_BAR)
  const starts = info.sections.map((section) => ({ name: section.name, bar: Math.round(stepOf(section.time, info.beats, info.downbeat) / PER_BAR) }))
  const end = Math.ceil((last + 1) / PER_BAR)
  const out: string[] = []
  for (let bar = first; bar < end;) {
    const here = starts.filter((section) => section.bar === bar).at(-1)
    if (here) out.push(`[${here.name}]`)
    const next = starts.find((section) => section.bar > bar)?.bar ?? Infinity
    const bars = Math.min(2, end - bar, next - bar)
    const named = info.chords?.flatMap((chord) => { const step = stepOf(chord.start, info.beats, info.downbeat); const last = stepOf(chord.end, info.beats, info.downbeat); return last > bar * PER_BAR && step < (bar + bars) * PER_BAR ? [`${chordName(chord)}${step > bar * PER_BAR ? ` (bar ${Math.floor(step / PER_BAR) - first + 1}${step % PER_BAR ? `, beat ${Math.floor((((step % PER_BAR) + PER_BAR) % PER_BAR) / 4) + 1}` : ''})` : ''}`] : [] })
    out.push(`Bar ${bar - first + 1}${named?.length ? `   ${named.join(', ')}` : ''}`, write(bar, bars), '')
    bar += bars
  }
  return out.join('\n')
}

const heading = (info: PaperInfo, extra = '') => `${info.title}\n${info.part}${extra}\n${[info.bpm && `${Math.round(info.bpm)} BPM`, info.key].filter(Boolean).join(', ')}\nWorked out by ear from the recording, so check it against the song.\n\n`

export function tabPaper(info: PaperInfo, notes: readonly FretNote[], tuning: Tuning): string {
  const places = notes.map((note) => ({ step: stepOf(note.start, info.beats, info.downbeat), length: 1, string: note.string, fret: note.fret, midi: note.midi }))
  return heading(info, `, ${tuning.name}`) + pages(info, Math.max(0, ...places.map((place) => place.step)), (bar, bars) =>
    renderTab({ tuning, moved: 0, positions: places.filter((place) => place.step >= bar * PER_BAR && place.step < (bar + bars) * PER_BAR).map((place) => ({ ...place, step: place.step - bar * PER_BAR })) }, bars, 2))
}

export const noteName = (midi: number) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`

export function notesPaper(info: PaperInfo, notes: readonly TimedNote[]): string {
  const hits = groupNotes(notes).map((group) => ({ step: stepOf(group[0].start, info.beats, info.downbeat), text: group.map((note) => noteName(note.midi)).join('+') }))
  return heading(info) + pages(info, Math.max(0, ...hits.map((hit) => hit.step)), (bar, bars) => Array.from({ length: bars * 4 }, (_, beat) => {
    const from = bar * PER_BAR + beat * 4
    const inside = hits.filter((hit) => hit.step >= from && hit.step < from + 4)
    return `${beat % 4 ? '  ' : beat ? '\n  ' : '  '}${(beat % 4) + 1}: ${inside.map((hit) => `${['', 'e ', '& ', 'a '][hit.step - from]}${hit.text}`).join('  ') || '-'}`
  }).join('   '))
}

export function drumPaper(info: PaperInfo, hits: readonly DrumHit[]): string {
  const steps = hits.map((hit) => ({ drum: hit.drum, step: stepOf(hit.time, info.beats, info.downbeat) }))
  return heading(info) + pages(info, Math.max(0, ...steps.map((hit) => hit.step)), (bar, bars) => DRUMS.map(({ id, label }) => {
    const on = new Set(steps.filter((hit) => hit.drum === id).map((hit) => hit.step))
    return `${label.padEnd(5)}|${Array.from({ length: bars }, (_, b) => Array.from({ length: PER_BAR }, (_, s) => (on.has((bar + b) * PER_BAR + s) ? (id === 'hat' ? 'x' : 'o') : '-')).join('')).join('|')}|`
  }).join('\n'))
}

const DRUM_MIDI = { kick: 36, snare: 38, hat: 42 } as const

/** The part as MIDI, in the song's own time so it lines up with the stems. */
export function partMidi(info: PaperInfo, notes: readonly TimedNote[], hits: readonly DrumHit[] = [], program = 33): Uint8Array {
  const midi = new Midi()
  midi.header.setTempo(info.bpm ?? 120)
  const track = midi.addTrack()
  track.name = info.part
  if (hits.length) { track.channel = 9; for (const hit of hits) track.addNote({ midi: DRUM_MIDI[hit.drum], time: hit.time, duration: 0.05, velocity: 0.8 }) }
  else { track.instrument.number = program; for (const note of notes) track.addNote({ midi: note.midi, time: note.start, duration: Math.max(0.05, note.end - note.start), velocity: Math.max(0.1, Math.min(1, note.velocity)) }) }
  return midi.toArray()
}

const FLATS: Record<string, string> = { 'A#': 'B♭', 'D#': 'E♭', 'G#': 'A♭' }
/** "B♭ major", not "A# major": the names players use. */
export const keyText = (root: number, scale = '') => { const name = NOTE_NAMES[((root % 12) + 12) % 12]; return `${/major/.test(scale) ? FLATS[name] ?? name : name} ${scale}`.trim() }
