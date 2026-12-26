import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyEdits } from '../song/edit'
import { commit, EMPTY_HISTORY, currentVersion } from '../song/history'
import { dropStale } from '../song/stale'
import { SongConductor } from '../song/player'
import { isSongSpec, songProblems, totalBars } from '../song/spec'
import { buildVocalChart } from '../live/vocalChart'
import { partOf } from '../rehearse/parts'
import { onTheNeck } from '../rehearse/parts'
import { getTuning } from '../riff/tab'
import { readTimedLyrics } from '../studio/lyrics'
import { sampleBand } from './band'
import { SAMPLE_TITLE, type SampleSong } from './sample'

const sample = JSON.parse(readFileSync('public/sample/song.json', 'utf8')) as SampleSong
const band = sampleBand(sample)

describe('the sample song', () => {
  it('has its files, words and a time for every line, in order', () => {
    for (const file of ['lead-vocals', 'backing-vocals', 'drums', 'bass', 'guitar', 'synth']) expect(existsSync(`public/sample/${file}.mp3`)).toBe(true)
    expect(sample.title).toBe(SAMPLE_TITLE)
    const { times } = readTimedLyrics(sample.lyrics)!
    expect(times).toHaveLength(30)
    expect(times.every((time, index) => time !== null && (!index || time > times[index - 1]!))).toBe(true)
  })

  it('keeps every written note on the beat of the recording', () => {
    const { beats } = sample.grid
    const sixteenths = beats.slice(0, -1).flatMap((beat, i) => [0, 0.25, 0.5, 0.75].map((part) => beat + (beats[i + 1] - beat) * part))
    const off = (time: number) => Math.min(...sixteenths.map((step) => Math.abs(step - time)))
    for (const name of ['Bass', 'Guitar', 'Synth']) for (const note of sample.parts[name].notes!) { expect(off(note.start)).toBeLessThan(0.004); expect(note.end).toBeGreaterThan(note.start) }
    for (const hit of sample.parts.Drums.hits!) expect(off(hit.time)).toBeLessThan(0.004)
  })

  it('can be played: each part is known by name and fits the neck', () => {
    for (const name of Object.keys(sample.parts)) expect(partOf(`${name}.mp3`)?.name).toBe(name)
    for (const name of ['Bass', 'Guitar']) {
      const { notes, tuning } = sample.parts[name], placed = onTheNeck(notes!, getTuning(tuning!))
      expect(placed.length).toBe(notes!.length)
      for (const [index, note] of placed.entries()) expect(note.midi, `${name} ${index}`).toBe(notes![index].midi)
      expect(Math.max(...placed.map((note) => note.fret))).toBeLessThanOrEqual(14)
    }
  })

  it('is a song the live band can play, as long as the recording', () => {
    expect(songProblems(band)).toEqual([])
    expect(isSongSpec(JSON.parse(JSON.stringify(band)))).toBe(true)
    expect(totalBars(band)).toBe(79)
    const conductor = new SongConductor(() => band)
    const played = { bass: [] as number[][], chords: [] as number[][] }
    for (let step = 0; step < 79 * 16; step++) for (const event of conductor.tick().events) if (event.part === 'bass' || event.part === 'chords') played[event.part].push([step, ...event.notes])
    // The band's bass is the recording's bass, note for note.
    expect(played.bass.map(([, midi]) => midi)).toEqual(sample.parts.Bass.notes!.map((note) => note.midi))
    // Bar 26 changes chord halfway: B flat, then D minor.
    const at = (step: number) => played.chords.find(([when]) => when === step)!.slice(1).map((midi) => midi % 12)
    expect(new Set(at(25 * 16))).toEqual(new Set([10, 2, 5]))
    expect(new Set(at(25 * 16 + 8))).toEqual(new Set([2, 5, 9]))
  })

  it('shows the words where the singer sings them, on the band’s own beat', () => {
    const chart = buildVocalChart(band), { times } = readTimedLyrics(sample.lyrics)!, { beats } = sample.grid
    expect(chart.lines).toHaveLength(30)
    chart.lines.forEach((line, index) => {
      const beat = beats.findIndex((time) => time > times[index]!) - 1
      expect(Math.abs(line.beat - beat - (times[index]! - beats[beat]) / (beats[beat + 1] - beats[beat]))).toBeLessThan(0.05)
    })
    expect(chart.beats).toBe(79 * 4)
  })

  it('goes back to the arrangement for anything you change', () => {
    const first = commit(EMPTY_HISTORY, band, 'x')
    const faster = commit(first, { ...band, bpm: 140 }, 'faster')
    expect(currentVersion(faster)!.song.sung).toBeDefined()
    const higher = dropStale(band, { ...band, root: 4 })
    expect(higher.sung).toBeUndefined()
    expect(higher.sections.some((section) => section.chordNotes)).toBe(false)
    const { song: shorter, errors } = applyEdits(band, [{ type: 'set_bars', section: 1, bars: 4 }])
    expect(errors).toEqual([])
    expect(shorter.sections[0].bars).toBe(4)
    expect(shorter.sections[0].chordNotes).toBeUndefined()
    expect(shorter.sections[3].chordNotes).toBeDefined()
    expect(shorter.sung).toBeUndefined()
    expect(songProblems(shorter)).toEqual([])
  })
})
