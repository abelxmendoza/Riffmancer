/**
 * Synthetic songs for testing the listener: a drum loop, a bass line and chords in a known
 * tempo and key, either clean or heavily distorted. Test-only.
 */
export interface FakeSong {
  bpm: number
  /** Chord roots as MIDI notes, one per bar. */
  chords: number[][]
  distorted?: boolean
  /** Extra sub bass (an 808-style low end). */
  subBass?: boolean
  seconds?: number
  sampleRate?: number
  /** Hats per beat (2 = eighths, 4 = sixteenths). */
  hats?: number
}

const midiHz = (note: number) => 440 * 2 ** ((note - 69) / 12)

export function fakeSong(song: FakeSong): { sampleRate: number; channels: Float32Array[] } {
  const sampleRate = song.sampleRate ?? 22050
  const seconds = song.seconds ?? 20
  const out = new Float32Array(Math.floor(sampleRate * seconds))
  const beat = 60 / song.bpm
  const bar = beat * 4
  let noise = 12345
  const random = () => { noise = (noise * 1103515245 + 12345) & 0x7fffffff; return noise / 0x7fffffff * 2 - 1 }
  const add = (start: number, length: number, fn: (t: number) => number) => {
    const from = Math.floor(start * sampleRate)
    const to = Math.min(out.length, from + Math.floor(length * sampleRate))
    for (let i = from; i < to; i++) out[i] += fn((i - from) / sampleRate)
  }
  const hats = song.hats ?? 2
  for (let t = 0, n = 0; t < seconds; t += beat, n++) {
    // Kick on 1 and 3, snare on 2 and 4.
    if (n % 2 === 0) add(t, 0.25, (x) => Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-x * 30)) * x) * Math.exp(-x * 12) * 0.9)
    else add(t, 0.18, (x) => random() * Math.exp(-x * 25) * 0.5 + Math.sin(2 * Math.PI * 190 * x) * Math.exp(-x * 30) * 0.3)
    for (let h = 0; h < hats; h++) add(t + (h * beat) / hats, 0.04, (x) => random() * Math.exp(-x * 90) * 0.12)
  }
  const chordOf = (time: number) => song.chords[Math.floor(time / bar) % song.chords.length]
  for (let t = 0; t < seconds; t += beat / 2) {
    const chord = chordOf(t)
    // Bass: chord root two octaves down, eighth notes.
    const bassHz = midiHz(chord[0] - 24)
    add(t, beat / 2, (x) => {
      const raw = Math.sin(2 * Math.PI * bassHz * x) * 0.35 * Math.exp(-x * 3)
      return song.subBass ? raw + Math.sin(2 * Math.PI * (bassHz / 2) * x) * 0.4 : raw
    })
  }
  for (let t = 0; t < seconds; t += bar) {
    const chord = chordOf(t)
    add(t, bar, (x) => {
      let sum = 0
      for (const note of chord) {
        const hz = midiHz(note)
        // A saw for the guitar-ish part; a soft sine pad when clean.
        sum += song.distorted ? ((((hz * x) % 1) * 2 - 1) * 0.5) : Math.sin(2 * Math.PI * hz * x) * 0.25
      }
      return song.distorted ? Math.tanh(sum * 6) * 0.35 : sum * 0.6
    })
  }
  const peak = out.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1
  for (let i = 0; i < out.length; i++) out[i] = (out[i] / peak) * 0.9
  return { sampleRate, channels: [out] }
}

/** A minor: Am F C G, around middle C. */
export const A_MINOR = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]]
/** D major: D G A D. */
export const D_MAJOR = [[62, 66, 69], [55, 59, 62], [57, 61, 64], [62, 66, 69]]
