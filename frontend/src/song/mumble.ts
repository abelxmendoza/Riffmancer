import { isVowel, type Dict } from '../lyrics/words'

/**
 * Mumble to words: sing nonsense over the beat ("da DA da"), and this finds the syllables you
 * sang, which ones you leaned on, and which line each falls in. It writes the rhythm back as a
 * dummy line (the way many songwriters start) and suggests real words with the same stress shape.
 */

export interface HeardSyllable {
  /** Seconds from the start of the recording. */
  time: number
  /** Loudness, 0–1 relative to the loudest syllable. */
  strength: number
  stressed: boolean
}

const FRAME = 0.01

/** Syllable onsets in a mono recording: peaks of the loudness envelope, at least 110 ms apart. */
export function findSyllables(samples: Float32Array, sampleRate: number): HeardSyllable[] {
  const hop = Math.max(1, Math.round(sampleRate * FRAME))
  const env: number[] = []
  for (let start = 0; start + hop <= samples.length; start += hop) {
    let sum = 0
    for (let i = start; i < start + hop; i++) sum += samples[i] * samples[i]
    env.push(Math.sqrt(sum / hop))
  }
  if (!env.length) return []
  // Smooth over ~30 ms so one vowel makes one hump.
  const smooth = env.map((_, i) => (env[Math.max(0, i - 1)] + env[i] + env[Math.min(env.length - 1, i + 1)]) / 3)
  const peak = Math.max(...smooth)
  if (peak < 0.01) return []
  const sorted = [...smooth].sort((a, b) => a - b)
  const floor = sorted[Math.floor(sorted.length * 0.2)]
  const threshold = floor + (peak - floor) * 0.18
  const minGap = Math.round(0.11 / FRAME)
  const found: { frame: number; value: number }[] = []
  let below = true
  let lastOnset = -minGap
  for (let i = 1; i < smooth.length - 1; i++) {
    if (smooth[i] < threshold * 0.7) below = true
    if (!below) continue
    // A syllable starts when the envelope climbs through the threshold; keep its highest point.
    if (smooth[i] >= threshold && i - lastOnset >= minGap) {
      let top = i
      while (top + 1 < smooth.length && smooth[top + 1] >= smooth[top]) top++
      found.push({ frame: i, value: smooth[top] })
      lastOnset = i
      below = false
    }
  }
  if (!found.length) return []
  const loudest = Math.max(...found.map((item) => item.value))
  const values = found.map((item) => item.value).sort((a, b) => a - b)
  const median = values[Math.floor(values.length / 2)]
  return found.map((item) => ({
    time: item.frame * FRAME,
    strength: item.value / loudest,
    // Leaned-on syllables stand out from the middle of the take.
    stressed: found.length === 1 || item.value >= median * 1.15 || item.value / loudest > 0.85,
  }))
}

export interface MumbleLine {
  line: number
  /** "da DA da DA". */
  pattern: string
  stresses: boolean[]
}

/** Splits heard syllables into the section's lines (each gets an equal share of the beats). */
export function mumbleToLines(heard: HeardSyllable[], options: { bpm: number; beats: number; lines: number; offset?: number }): MumbleLine[] {
  const lines = Math.max(1, options.lines)
  const per = options.beats / lines
  const beat = 60 / options.bpm
  const out: MumbleLine[] = Array.from({ length: lines }, (_, line) => ({ line, pattern: '', stresses: [] }))
  for (const syllable of heard) {
    const at = (syllable.time - (options.offset ?? 0)) / beat
    if (at < -0.25 || at >= options.beats) continue
    const line = Math.min(lines - 1, Math.max(0, Math.floor((at + 0.25) / per)))
    out[line].stresses.push(syllable.stressed)
  }
  for (const line of out) line.pattern = line.stresses.map((stressed) => (stressed ? 'DA' : 'da')).join(' ')
  return out
}

/** Stress shape of a dictionary word: "10" for a word stressed on the first of two syllables. */
const shapeOf = (phones: string[]) => phones.filter(isVowel).map((phone) => (/[12]$/.test(phone) ? '1' : '0')).join('')

/**
 * Common words for each slice of a stress pattern. A line's syllables are cut into words of one to
 * three syllables, preferring a cut before each stress, and each slice gets words that sound like it.
 */
export function wordsForPattern(stresses: boolean[], dict: Dict, perSlot = 5): { shape: string; words: string[] }[] {
  const slots: boolean[][] = []
  let current: boolean[] = []
  stresses.forEach((stressed, index) => {
    if (current.length && (current.length >= 3 || (stressed && current.some(Boolean)))) { slots.push(current); current = [] }
    current.push(stressed)
    if (index === stresses.length - 1) slots.push(current)
  })
  const byShape = new Map<string, string[]>()
  const wanted = new Set(slots.map((slot) => slot.map((stressed) => (stressed ? '1' : '0')).join('')))
  const ranked = [...dict.words.values()].filter((info) => (info.word.length > 1 || info.word === 'i') && /[aeiouy]/.test(info.word) && !/'/.test(info.word)).sort((a, b) => a.rank - b.rank)
  for (const info of ranked) {
    const shape = shapeOf(info.phones)
    // One-syllable words fit either stress.
    const keys = shape.length === 1 ? ['1', '0'] : [shape]
    for (const key of keys) {
      if (!wanted.has(key)) continue
      const list = byShape.get(key) ?? []
      if (list.length < 40) { list.push(info.word); byShape.set(key, list) }
    }
  }
  return slots.map((slot, index) => {
    const shape = slot.map((stressed) => (stressed ? '1' : '0')).join('')
    const pool = byShape.get(shape) ?? []
    // Different slots with the same shape get different words.
    const start = (index * perSlot) % Math.max(1, pool.length)
    return { shape: slot.map((stressed) => (stressed ? 'DA' : 'da')).join('-'), words: [...pool.slice(start), ...pool.slice(0, start)].slice(0, perSlot) }
  })
}
