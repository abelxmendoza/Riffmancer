import { describe, expect, it } from 'vitest'
import { Midi } from '@tonejs/midi'
import { inScale } from '../beatmaker/theory'
import { seededRandom } from '../song/random'
import { cleanUp, detectKey, estimateRiffTempo, pickLine, regrid, removeStrays, soundsLikeBass, type RawNote, type Riff, type RiffNote } from './notes'
import { fingerRiff, getTuning, noteNames, renderTab, suggestTuning } from './tab'
import { degreeOf, makeBetter, nextParts, riffProgression, shiftInKey, variations } from './improve'
import { riffToMidi } from './midi'

/** A riff played by a slightly sloppy human: timing jitter, uneven picking. */
function played(grid: [number, number, number][], bpm: number, seed = 1, jitter = 0.018, start = 0.31): RawNote[] {
  const random = seededRandom(seed)
  const step = 60 / bpm / 4
  return grid.map(([midi, at, length]) => ({
    midi,
    start: start + at * step + (random() - 0.5) * 2 * jitter,
    duration: length * step * (0.85 + random() * 0.1),
    velocity: 0.6 + random() * 0.35,
  }))
}

// Two bars in E minor: E E G A | E B A (power-ish metal riff on the low strings).
const E_RIFF: [number, number, number][] = [
  [40, 0, 2], [40, 2, 2], [43, 4, 2], [45, 6, 2], [40, 8, 2], [47, 10, 2], [45, 12, 4],
  [40, 16, 2], [40, 18, 2], [43, 20, 2], [45, 22, 2], [40, 24, 2], [50, 26, 2], [47, 28, 4],
]

const steps = (riff: Riff) => riff.notes.map((note) => [note.midi, note.step])

describe('finding the beat', () => {
  it('finds the tempo of a sloppily played riff (or exactly half/double)', () => {
    for (const bpm of [96, 128, 150, 172]) {
      const { bpm: found } = estimateRiffTempo(played(E_RIFF, bpm, bpm))
      const ratios = [found / bpm, (found * 2) / bpm, found / (bpm * 2)]
      expect(ratios.some((ratio) => Math.abs(ratio - 1) < 0.03)).toBe(true)
    }
  })

  it('gets 120 BPM from note starts heard in a real transcription (picked a little early and late)', () => {
    const starts = [0.209, 0.476, 0.697, 0.952, 1.219, 1.44, 1.707, 2.207, 2.683, 3.206]
    const { bpm } = estimateRiffTempo(starts.map((start) => ({ midi: 40, start, duration: 0.2, velocity: 0.7 })))
    expect(Math.abs(bpm - 120)).toBeLessThan(1.5)
  })
})

describe('clean up', () => {
  it('puts every note back on the grid, removes junk and fixes a slip', () => {
    const raw = played(E_RIFF, 140)
    // An overtone, a blip, a split note, and one wrong note (F instead of E).
    raw.push({ midi: 52, start: raw[0].start + 0.005, duration: 0.1, velocity: 0.3 })
    raw.push({ midi: 70, start: 0.9, duration: 0.02, velocity: 0.5 })
    raw[4] = { ...raw[4], midi: 41 }
    const { riff, changes } = cleanUp(raw, { bpm: 140 })
    expect(riff.bars).toBe(2)
    expect(riff.root).toBe(4)
    expect(['minor', 'phrygian', 'dorian']).toContain(riff.scale)
    expect(steps(riff)).toEqual(E_RIFF.map(([midi, step]) => [midi, step]).sort((a, b) => a[1] - b[1] || a[0] - b[0]))
    expect(changes.join(' ')).toMatch(/stray/)
    expect(changes.join(' ')).toMatch(/off-key/)
  })

  it('finds the tempo by itself too', () => {
    const { riff } = cleanUp(played(E_RIFF, 132, 7))
    expect(Math.abs(riff.bpm - 132) <= 3 || Math.abs(riff.bpm - 66) <= 2).toBe(true)
  })

  it('keeps a note played on purpose even when it is outside the key', () => {
    // The flat second, hit three times: that's phrygian, not a mistake.
    const grid: [number, number, number][] = [[40, 0, 2], [41, 2, 2], [40, 4, 2], [41, 6, 2], [40, 8, 2], [41, 10, 2], [43, 12, 4]]
    const { riff } = cleanUp(played(grid, 120), { bpm: 120 })
    expect(riff.notes.filter((note) => note.midi === 41)).toHaveLength(3)
    expect(riff.root).toBe(4)
    expect(riff.scale).toBe('phrygian')
  })

  it('drops overtones and joins split notes', () => {
    const raw: RawNote[] = [
      { midi: 40, start: 0, duration: 0.2, velocity: 0.8 },
      { midi: 52, start: 0.01, duration: 0.2, velocity: 0.4 },
      { midi: 68, start: 0.01, duration: 0.1, velocity: 0.3 },
      { midi: 45, start: 0.25, duration: 0.1, velocity: 0.8 },
      { midi: 45, start: 0.35, duration: 0.05, velocity: 0.3 },
    ]
    const { notes, removed } = removeStrays(raw)
    expect(notes.map((note) => note.midi)).toEqual([40, 45])
    expect(removed).toBe(3)
  })

  it('pulls the tune or the bass line out of a full song', () => {
    const raw: RawNote[] = [
      { midi: 40, start: 0, duration: 0.4, velocity: 0.8 }, { midi: 64, start: 0.01, duration: 0.4, velocity: 0.6 }, { midi: 55, start: 0.02, duration: 0.4, velocity: 0.6 },
      { midi: 43, start: 0.5, duration: 0.4, velocity: 0.8 }, { midi: 67, start: 0.5, duration: 0.4, velocity: 0.6 },
    ]
    expect(pickLine(raw, 'top').map((note) => note.midi)).toEqual([64, 67])
    expect(pickLine(raw, 'bottom').map((note) => note.midi)).toEqual([40, 43])
  })

  it('reads keys from the notes', () => {
    const notes = (midis: number[]) => midis.map((midi) => ({ midi, weight: 1 }))
    expect(detectKey(notes([45, 48, 52, 50, 48, 47, 45, 43, 45]))).toMatchObject({ root: 9 })
    expect(detectKey(notes([62, 66, 69, 67, 66, 64, 62, 61, 62]))).toMatchObject({ root: 2, scale: 'major' })
  })

  it('can halve or double the grid and spots bass lines', () => {
    const { riff } = cleanUp(played(E_RIFF, 140), { bpm: 140 })
    expect(regrid(riff, 2).bpm).toBe(280)
    expect(regrid(riff, 2).bars).toBe(4)
    expect(regrid(riff, 0.5).notes[1].step).toBe(1)
    expect(soundsLikeBass({ ...riff, notes: riff.notes.map((note) => ({ ...note, midi: note.midi - 12 })) })).toBe(true)
    expect(soundsLikeBass({ ...riff, notes: riff.notes.map((note) => ({ ...note, midi: note.midi + 12 })) })).toBe(false)
  })
})

const riffOf = (grid: [number, number, number][], extra: Partial<Riff> = {}): Riff => ({
  notes: grid.map(([midi, step, length]) => ({ midi, step, length, velocity: 0.8 })), bpm: 140, root: 4, scale: 'minor', bars: 2, ...extra,
})

describe('tabs', () => {
  it('plays an E riff on the low strings with open E', () => {
    const tab = fingerRiff(riffOf(E_RIFF), getTuning('standard'))
    const first = tab.positions.filter((place) => place.step === 0)[0]
    expect(first).toMatchObject({ string: 0, fret: 0 })
    expect(tab.positions.every((place) => place.fret <= 7)).toBe(true)
    const text = renderTab(tab, 2)
    const lines = text.split('\n')
    expect(lines).toHaveLength(6)
    expect(lines[0].startsWith('e|')).toBe(true)
    expect(lines[5]).toMatch(/^E\|0-+0-+3-+/)
    expect(lines.every((line) => line.length === lines[0].length)).toBe(true)
  })

  it('picks drop D when the riff goes down to D and a bass tuning for bass', () => {
    const riff = riffOf([[38, 0, 4], [45, 4, 4], [50, 8, 4]])
    expect(suggestTuning(riff, 'guitar').id).toMatch(/drop-d|d-standard/)
    expect(suggestTuning(riffOf([[28, 0, 4], [31, 4, 4]]), 'bass').id).toBe('bass')
    expect(suggestTuning(riffOf([[23, 0, 4]]), 'bass').id).toBe('bass-five')
  })

  it('holds a chord with each note on its own string and moves out-of-range notes', () => {
    const tab = fingerRiff(riffOf([[40, 0, 4], [47, 0, 4], [52, 0, 4], [20, 4, 4]]), getTuning('standard'))
    const chord = tab.positions.filter((place) => place.step === 0)
    expect(new Set(chord.map((place) => place.string)).size).toBe(3)
    expect(tab.moved).toBe(1)
  })

  it('writes note names', () => {
    expect(noteNames(riffOf([[40, 0, 2], [47, 0, 2], [43, 2, 2]]))).toBe('[E2 B2] G2')
  })
})

describe('making it better', () => {
  const base = riffOf([...E_RIFF.slice(0, 7), ...E_RIFF.slice(0, 7).map(([m, s, l]) => [m, s + 16, l] as [number, number, number])], { bars: 4 })
  // Bar 3 almost repeats bar 1 but one note slipped.
  base.notes.push(...E_RIFF.slice(0, 7).map(([midi, step, length], i): RiffNote => ({ midi: i === 3 ? 47 : midi, step: step + 32, length, velocity: 0.8 })))

  it('adds power chords and chugs for metal, fixes the drifted repeat and lands on the root', () => {
    const { riff, changes } = makeBetter(base, 'metal')
    const text = changes.join(' ')
    expect(text).toMatch(/power chords/)
    expect(text).toMatch(/bar 3 match bar 1/)
    const last = Math.max(...riff.notes.map((note) => note.step))
    expect(Math.min(...riff.notes.filter((note) => note.step === last).map((note) => note.midi)) % 12).toBe(4)
    expect(riff.notes.every((note) => note.step < 64)).toBe(true)
  })

  it('keeps everything in key for other styles', () => {
    for (const genre of ['punk', 'post-punk', 'reggaeton', 'pop', undefined]) {
      const { riff } = makeBetter(base, genre)
      const rootNotes = riff.notes.filter((note) => !riff.notes.some((other) => other.step === note.step && other.midi === note.midi - 7))
      expect(rootNotes.every((note) => inScale(note.midi, 4, 'minor'))).toBe(true)
    }
  })
})

describe('variations and next parts', () => {
  const riff = riffOf(E_RIFF)

  it('moves notes in key by scale steps', () => {
    expect(shiftInKey(40, 2, 4, 'minor')).toBe(43)
    expect(shiftInKey(45, -1, 4, 'minor')).toBe(43)
    expect(degreeOf(52, 4, 'minor')).toEqual({ degree: 0, octave: 4 })
    expect(riffProgression(riff)).toEqual([1, 1])
  })

  it('gives different variations that stay on the grid', () => {
    const list = variations(riff, seededRandom(3), 4)
    expect(list).toHaveLength(4)
    expect(new Set(list.map((item) => item.id)).size).toBe(4)
    for (const item of list) {
      expect(item.riff.notes.length).toBeGreaterThan(0)
      expect(item.riff.notes.every((note) => Number.isInteger(note.step) && note.step >= 0 && note.step < item.riff.bars * 16 && note.length >= 1)).toBe(true)
    }
    // Asking again with a new seed gives a different set.
    const again = variations(riff, seededRandom(99), 4).map((item) => item.id).join()
    expect(again).not.toBe(list.map((item) => item.id).join())
  })

  it('suggests a chorus, build, bridge, breakdown and lead line from the riff', () => {
    const parts = nextParts(riff, seededRandom(5), 'metal')
    expect(parts.map((part) => part.kind)).toEqual(['chorus', 'build', 'bridge', 'breakdown', 'solo'])
    for (const part of parts) {
      expect(part.riff.notes.length).toBeGreaterThan(3)
      expect(part.riff.notes.every((note) => note.step >= 0 && note.step < part.riff.bars * 16)).toBe(true)
      expect(part.progression.every((degree) => degree >= 1 && degree <= 7)).toBe(true)
    }
    const lead = parts.find((part) => part.kind === 'solo')!
    expect(lead.riff.notes.every((note) => [0, 3, 5, 7, 10].includes((note.midi - 4 + 120) % 12))).toBe(true)
    expect(Math.min(...lead.riff.notes.map((note) => note.midi))).toBeGreaterThan(50)
  })
})

describe('MIDI', () => {
  it('writes a file a DAW can read back', () => {
    const midi = new Midi(riffToMidi(riffOf(E_RIFF)))
    expect(Math.round(midi.header.tempos[0].bpm)).toBe(140)
    expect(midi.tracks[0].notes).toHaveLength(E_RIFF.length)
    expect(midi.tracks[0].notes[2].midi).toBe(43)
  })
})
