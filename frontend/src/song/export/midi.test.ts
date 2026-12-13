import { Midi } from '@tonejs/midi'
import { describe, expect, it } from 'vitest'
import { generateSong } from '../generate'
import { applySongKit } from '../kit'
import { totalBars } from '../spec'
import { bandlabReadme, GM_DRUMS, partMidis, patternsToMidi, songNotes, songToMidi } from './midi'

const song = applySongKit(generateSong('post-punk', { seed: 4 }), { seed: 9 })

describe('song MIDI for BandLab', () => {
  const midi = new Midi(songToMidi(song))
  it('has a named track per part, drums on channel 10, the tempo and section markers', () => {
    expect(midi.tracks.map((track) => track.name)).toEqual(['Bass hook', expect.any(String), 'Guitar answer', 'Drums (patterns A-D)'])
    expect(midi.tracks[3].channel).toBe(9)
    expect(Math.round(midi.header.tempos[0].bpm)).toBe(song.bpm)
    expect(midi.header.meta.filter((event) => event.type === 'marker').map((event) => event.text)).toEqual(['Intro', 'Verse', 'Chorus 1', 'Breakdown', 'Chorus 2'])
  })
  it('holds every note the player plays, with the hook\'s own loudness', () => {
    const notes = songNotes(song)
    expect(midi.tracks[0].notes.length).toBe(notes.bass.length)
    expect(new Set(midi.tracks[0].notes.map((note) => Math.round(note.velocity * 100))).size).toBeGreaterThan(1)
    const end = Math.max(...midi.tracks.flatMap((track) => track.notes.map((note) => note.ticks)))
    expect(end).toBeLessThan(totalBars(song) * 16 * 120)
    expect(midi.tracks[3].notes.every((note) => Object.values(GM_DRUMS).includes(note.midi))).toBe(true)
  })
  it('also comes as one file per part', () => {
    const files = partMidis(song)
    expect(Object.keys(files).sort()).toEqual(['bass', 'chords', 'drums', 'lead'])
    expect(new Midi(files.bass!).tracks).toHaveLength(1)
  })
  it('puts drum patterns A to D in four bars with markers', () => {
    const patterns = new Midi(patternsToMidi(song, song.songKit!.patterns))
    expect(patterns.header.meta.map((event) => event.text)).toEqual(['A (verse)', 'B (chorus)', 'C (breakdown)', 'D (fill)'])
    expect(Math.max(...patterns.tracks[0].notes.map((note) => note.ticks))).toBeLessThan(4 * 16 * 120)
  })
  it('writes a README with the tempo, key and form', () => {
    const readme = bandlabReadme(song, ['song.mid'])
    expect(readme).toContain(`${song.bpm} BPM`)
    expect(readme).toContain('bar 1: Intro')
    expect(readme).toContain('drag each audio region back')
  })
})
