import { HOP, onsetBands } from './beats'

/** Kick, snare and hi-hat hits from a drum stem. Toms, cymbals and ghost notes land in whichever is closest. */
export type Drum = 'hat' | 'snare' | 'kick'
export interface DrumHit { time: number; drum: Drum }
export const DRUMS: { id: Drum; label: string }[] = [{ id: 'hat', label: 'Hat' }, { id: 'snare', label: 'Snare' }, { id: 'kick', label: 'Kick' }]

function peaks(band: Float32Array, floor: number, apart: number): { at: number; size: number }[] {
  const found: { at: number; size: number }[] = []
  for (let i = 1; i < band.length - 1; i++) {
    if (band[i] < floor || band[i] < band[i - 1] || band[i] <= band[i + 1]) continue
    const last = found.at(-1)
    if (last && i - last.at < apart) { if (band[i] > last.size) found[found.length - 1] = { at: i, size: band[i] } } else found.push({ at: i, size: band[i] })
  }
  return found
}

/** Splits values into a quiet and a loud group when there clearly are two. Returns the line between them. */
function dividingLine(values: number[], gap: number): number | undefined {
  if (values.length < 8) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  let low = sorted[Math.floor(sorted.length * 0.15)], high = sorted[Math.floor(sorted.length * 0.85)]
  for (let round = 0; round < 12; round++) {
    const middle = (low + high) / 2
    const quiet = sorted.filter((value) => value < middle), loud = sorted.filter((value) => value >= middle)
    if (!quiet.length || !loud.length) return undefined
    low = quiet.reduce((a, b) => a + b, 0) / quiet.length
    high = loud.reduce((a, b) => a + b, 0) / loud.length
  }
  return high - low >= gap ? (low + high) / 2 : undefined
}

export function readDrums(samples: Float32Array, sampleRate: number): DrumHit[] {
  const { low, mid, high, ringMid, ringHigh } = onsetBands(samples, sampleRate)
  const usual = (band: Float32Array) => { const loud = [...band].filter((value) => value > 0.15).sort((a, b) => a - b); return loud[Math.floor(loud.length * 0.8)] ?? 1 }
  /** How loud a band stays just after the hit, in dB: a snare rings on, a kick's click doesn't. */
  const ring = (band: Float32Array, at: number) => { let sum = 0, n = 0; for (let i = at + 1; i <= Math.min(band.length - 1, at + 8); i++) { sum += 10 ** band[i]; n++ } return n ? 10 * Math.log10(sum / n) : -70 }
  const [lows, mids, highs] = [usual(low), usual(mid), usual(high)]
  const kicks = peaks(low, lows * 0.45, 8)
  const hats = peaks(high, highs * 0.3, 7)
  const beside = (list: { at: number }[], at: number) => list.some((other) => Math.abs(other.at - at) <= 3)

  const cracks = peaks(mid, mids * 0.45, 10).map(({ at }) => ({ at, mid: ring(ringMid, at), high: ring(ringHigh, at), kick: beside(kicks, at) }))
  const loudest = [...cracks].map((hit) => hit.mid).sort((a, b) => a - b)[Math.floor(cracks.length * 0.9)] ?? 0
  const full = cracks.filter((hit) => hit.mid > loudest - 9)
  const withKick = full.filter((hit) => hit.kick)
  // Kick and snare together ring brighter than the kick alone. No clear difference: call them kicks.
  const line = dividingLine(withKick.map((hit) => hit.high), 3.5)
  const snares = full.filter((hit) => (hit.kick ? line !== undefined && hit.high > line : true))

  return [
    ...kicks.map(({ at }) => ({ time: at * HOP, drum: 'kick' as const })),
    ...snares.map(({ at }) => ({ time: at * HOP, drum: 'snare' as const })),
    ...hats.map(({ at }) => ({ time: at * HOP, drum: 'hat' as const })),
  ].sort((a, b) => a.time - b.time)
}
