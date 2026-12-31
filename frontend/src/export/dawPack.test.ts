import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { generateSong } from '../song/generate'
import { totalBars } from '../song/spec'
import {
  addAudacityFiles, assembleDawPack, audacityLabels, audacityLof, barToSeconds, buildMidiFile, dawPackReadme, GM_DRUM_NOTES, MIDI_PPQ,
  songGenreMeta, songKeyLabel, songMidiTracks, songSectionsMeta, DAW_NAMES,
} from './dawPack'

const song = () => generateSong('metal-thrash', { seed: 42 })

describe('DAW export pack', () => {
  it('collects MIDI notes for every part of a song, drums GM-mapped', () => {
    const tracks = songMidiTracks(song())
    const names = tracks.map((track) => track.name)
    expect(names).toContain('Drums')
    expect(names).toContain('Bass')
    expect(names).toContain('Chords / rhythm guitar')
    const drums = tracks.find((track) => track.name === 'Drums')!
    expect(drums.channel).toBe(9)
    const gmNotes = new Set(Object.values(GM_DRUM_NOTES))
    expect(drums.notes.every((note) => gmNotes.has(note.note))).toBe(true)
    expect(drums.notes.some((note) => note.note === GM_DRUM_NOTES.kick)).toBe(true)
    const maxStep = Math.max(...tracks.flatMap((track) => track.notes.map((note) => note.step)))
    expect(maxStep).toBeLessThan(totalBars(song()) * 16)
    for (const track of tracks) {
      expect(track.notes.length).toBeGreaterThan(0)
      expect(track.notes.every((note) => note.note >= 0 && note.note <= 127 && note.velocity > 0)).toBe(true)
    }
  })

  it('writes a valid Standard MIDI File with tempo and track count', () => {
    const tracks = songMidiTracks(song())
    const bytes = buildMidiFile(tracks, { bpm: 190, beatsPerBar: 4, title: 'Test' })
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text.slice(0, 4)).toBe('MThd')
    expect(bytes[8]).toBe(0)
    expect(bytes[9]).toBe(1) // format 1
    expect((bytes[10] << 8) | bytes[11]).toBe(tracks.length + 1)
    expect((bytes[12] << 8) | bytes[13]).toBe(MIDI_PPQ)
    expect(text).toContain('MTrk')
    // Tempo meta event: 60,000,000 / 190 ≈ 315789 µs per beat.
    expect(text).toContain('\xff\x51\x03')
    const single = buildMidiFile([tracks[0]], { bpm: 120, beatsPerBar: 4, title: 'One' })
    expect((single[10] << 8) | single[11]).toBe(2)
  })

  it('README names every DAW, the own-AI chain, tempo, key and sections', () => {
    const current = song()
    const readme = dawPackReadme({
      title: current.title,
      bpm: current.bpm,
      beatsPerBar: 4,
      keyLabel: songKeyLabel(current),
      ...songGenreMeta(current),
      sections: songSectionsMeta(current),
      files: ['mix.wav', 'stems/01-drums.wav', 'midi/all.mid'],
      audioNote: '44.1 kHz WAV.',
      midiNote: 'GM drums.',
      lyricsIncluded: false,
    })
    for (const daw of DAW_NAMES) expect(readme).toContain(daw)
    expect(readme).toContain(`${current.bpm} BPM`)
    expect(readme).toContain(songKeyLabel(current))
    expect(readme).toContain('Bar 1:')
    expect(readme).toContain('Riffmancer AI → stems/MIDI → any DAW')
    expect(readme).toContain('no Suno needed')
    expect(readme).toContain('rights to use')
    expect(readme).toContain('proprietary project files')
    expect(readme).toContain('line up')
  })

  it('assembles a zip whose stems keep identical lengths for alignment', () => {
    const stem = new Uint8Array(44100 * 2 * 2) // same byte length = same duration at same rate
    const zipped = assembleDawPack({
      'README.txt': 'hello',
      'stems/01-drums.wav': stem,
      'stems/02-bass.wav': new Uint8Array(stem),
      'midi/all-parts.mid': buildMidiFile(songMidiTracks(song()), { bpm: 190, beatsPerBar: 4, title: 'T' }),
    })
    const files = unzipSync(zipped)
    expect(Object.keys(files).sort()).toEqual(['README.txt', 'midi/all-parts.mid', 'stems/01-drums.wav', 'stems/02-bass.wav'])
    expect(files['stems/01-drums.wav'].length).toBe(files['stems/02-bass.wav'].length)
    expect(new TextDecoder().decode(files['README.txt'])).toBe('hello')
  })

  it('Audacity .lof opens every stem as a track at 0:00, ignoring the mix and MIDI', () => {
    const lof = audacityLof(['song-mix.wav', 'stems/02-bass.wav', 'stems/01-drums.wav', 'midi/all.mid', 'README.txt'])
    expect(lof).toBe('file "stems/01-drums.wav" offset 0\nfile "stems/02-bass.wav" offset 0\n')
    expect(audacityLof(['only-mix.wav'])).toBe('file "only-mix.wav" offset 0\n')
    expect(audacityLof(['stems/00-all-vocals.wav', 'stems/01-lead-vocal.wav', 'stems/02-double.wav'])).toBe('file "stems/01-lead-vocal.wav" offset 0\nfile "stems/02-double.wav" offset 0\n')
  })

  it('Audacity labels put each section at its bar in seconds', () => {
    expect(barToSeconds(1, 120, 4)).toBe(0)
    expect(barToSeconds(9, 120, 4)).toBe(16)
    const labels = audacityLabels([{ name: 'Intro', startBar: 1, bars: 4 }, { name: 'Verse 1', startBar: 5, bars: 8 }], 120, 4)
    expect(labels).toBe('0.000000\t8.000000\tIntro\n8.000000\t24.000000\tVerse 1\n')
    expect(audacityLabels([], 120, 4)).toBe('')
  })

  it('adds the Audacity files to a pack, labels only when sections are known', () => {
    const files: Record<string, Uint8Array | string> = { 'mix.wav': new Uint8Array(4), 'stems/01-drums.wav': new Uint8Array(4) }
    addAudacityFiles(files, songSectionsMeta(song()), 190, 4)
    expect(files['open-in-audacity.lof']).toContain('stems/01-drums.wav')
    expect(String(files['audacity-labels.txt']).split('\n')[0]).toMatch(/^0\.000000\t[\d.]+\t\S/)
    const studio: Record<string, Uint8Array | string> = { 'stems/01-vocal.wav': new Uint8Array(4) }
    addAudacityFiles(studio, undefined, 120, 4)
    expect(Object.keys(studio).sort()).toEqual(['open-in-audacity.lof', 'stems/01-vocal.wav'])
  })
})
