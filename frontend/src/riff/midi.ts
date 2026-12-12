import { Midi } from '@tonejs/midi'
import { riffToTimes, type Riff } from './notes'

/** A standard MIDI file of the riff, to drag into any DAW (Ableton, Logic, FL, GarageBand…). */
export function riffToMidi(riff: Riff, name = 'Riffmancer riff', program = 29): Uint8Array {
  const midi = new Midi()
  midi.header.setTempo(riff.bpm)
  midi.header.name = name
  const track = midi.addTrack()
  track.name = name
  track.instrument.number = program
  for (const note of riffToTimes(riff)) track.addNote({ midi: note.midi, time: note.start, duration: note.duration, velocity: note.velocity })
  return midi.toArray()
}

/** General MIDI program numbers for the instruments people pick most. */
export const GM_PROGRAMS: Record<string, number> = {
  acoustic_grand_piano: 0, electric_piano_1: 4, rock_organ: 18, acoustic_guitar_nylon: 24, acoustic_guitar_steel: 25,
  electric_guitar_clean: 27, electric_guitar_muted: 28, overdriven_guitar: 29, distortion_guitar: 30,
  acoustic_bass: 32, electric_bass_finger: 33, electric_bass_pick: 34, fretless_bass: 35, slap_bass_1: 36,
  violin: 40, cello: 42, string_ensemble_1: 48, trumpet: 56, alto_sax: 65, flute: 73,
}
