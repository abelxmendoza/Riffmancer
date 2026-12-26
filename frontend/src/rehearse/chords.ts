import { NOTE_NAMES } from '../beatmaker/theory'
import { makeFft } from '../studio/analysis/fft'

/** Which chord the whole band is playing, beat by beat. Even when a part's own notes are patchy, this says what it's part of. */
export interface ChordSpan { start: number; end: number; root: number; minor: boolean }

const FLATS: Record<number, string> = { 10: 'B♭', 3: 'E♭', 8: 'A♭' }
/** "Dm", "B♭": the names players use. */
export const chordName = ({ root, minor }: { root: number; minor: boolean }) => `${FLATS[root] ?? NOTE_NAMES[root]}${minor ? 'm' : ''}`

const SIZE = 8192
const MAJOR = [0, 2, 4, 5, 7, 9, 11]

/** How much of each of the 12 notes sounds in every beat, in the bass and overall. */
function colours(samples: Float32Array, sampleRate: number, beats: readonly number[]) {
  const rate = sampleRate / 2, run = makeFft(SIZE)
  const shape = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE))
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE)
  return beats.map((beat, index) => {
    const middle = Math.round(((beat + (beats[index + 1] ?? beat + 0.5)) / 2) * sampleRate)
    for (let i = 0; i < SIZE; i++) { const at = middle + (i - SIZE / 2) * 2; re[i] = (((samples[at] ?? 0) + (samples[at + 1] ?? 0)) / 2) * shape[i]; im[i] = 0 }
    run(re, im)
    const all = new Float64Array(12), bass = new Float64Array(12)
    const size = (bin: number) => Math.hypot(re[bin], im[bin])
    for (let bin = 14; bin < (1500 * SIZE) / rate; bin++) {
      const now = size(bin)
      if (now < size(bin - 1) || now < size(bin + 1)) continue
      const hz = (bin * rate) / SIZE, exact = 69 + 12 * Math.log2(hz / 440), note = Math.round(exact)
      const near = 1 - Math.abs(exact - note)
      if (hz > 120) all[note % 12] += Math.sqrt(now) * near * (hz > 700 ? 0.5 : 1)
      if (hz < 220) bass[note % 12] += now * near
    }
    // A note's own overtones sound like a major third and a fifth above it.
    const pure = all.map((value, note) => Math.max(0, value - 0.15 * all[(note + 8) % 12] - 0.09 * all[(note + 5) % 12]))
    const flat = (values: Float64Array) => { const length = Math.hypot(...values); return length ? values.map((value) => value / length) : values }
    return { all: flat(pure), bass: flat(bass) }
  })
}

/** Chords change on the beat, mostly on the bar line, so a change anywhere else has to earn it. */
export function findChords(samples: Float32Array, sampleRate: number, beats: readonly number[], downbeat: number): ChordSpan[] {
  if (beats.length < 4) return []
  let loudest = 0
  const level = beats.map((beat, index) => {
    let sum = 0, n = 0
    for (let i = Math.round(beat * sampleRate); i < Math.min(samples.length, Math.round((beats[index + 1] ?? beat + 0.5) * sampleRate)); i += 4) { sum += samples[i] ** 2; n++ }
    const value = Math.sqrt(sum / Math.max(1, n)); loudest = Math.max(loudest, value); return value
  })
  if (loudest < 1e-4) return []
  const heard = colours(samples, sampleRate, beats)
  // The seven notes the song mostly uses. A chord made only of those is likelier than one that isn't.
  const total = Array.from({ length: 12 }, (_, note) => heard.reduce((sum, { all }) => sum + all[note], 0))
  const homes = Array.from({ length: 12 }, (_, root) => MAJOR.map((step) => (step + root) % 12))
  const amount = (home: number[]) => home.reduce((sum, note) => sum + total[note], 0)
  const scale = homes.reduce((a, b) => (amount(b) > amount(a) ? b : a))
  const scores = heard.map(({ all, bass }) => Array.from({ length: 24 }, (_, chord) => {
    const root = chord % 12, tones = [root, (root + (chord < 12 ? 4 : 3)) % 12, (root + 7) % 12]
    return (all[tones[0]] + 0.9 * all[tones[1]] + 0.9 * all[tones[2]]) / 1.62 + 0.3 * bass[root] + (tones.every((tone) => scale.includes(tone)) ? 0.14 : 0)
  }))
  let best = [...scores[0]]
  const from: number[][] = []
  for (let beat = 1; beat < beats.length; beat++) {
    const place = (((beat - downbeat) % 4) + 4) % 4
    const cost = place === 0 ? 0.2 : place === 2 ? 0.35 : 0.8
    const top = best.indexOf(Math.max(...best))
    from.push(best.map((value, chord) => (best[top] - cost > value ? top : chord)))
    best = best.map((value, chord) => Math.max(value, best[top] - cost) + scores[beat][chord])
  }
  const path = [best.indexOf(Math.max(...best))]
  for (let beat = from.length - 1; beat >= 0; beat--) path.unshift(from[beat][path[0]])
  const spans: ChordSpan[] = []
  path.forEach((chord, beat) => {
    if (level[beat] < loudest * 0.02) return
    const start = beats[beat], end = beats[beat + 1] ?? start + 0.5, last = spans.at(-1)
    if (last && last.end === start && last.root === chord % 12 && last.minor === chord >= 12) last.end = end
    else spans.push({ start, end, root: chord % 12, minor: chord >= 12 })
  })
  return spans
}
