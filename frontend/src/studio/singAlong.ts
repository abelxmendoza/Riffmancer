import type { KnownWords, VoiceNote } from './voiceNotes'

/**
 * Lines the lyrics up with the AI singer: the notes heard in its voice are close to one per sung
 * syllable, so the lines are laid over the notes in order, each taking about as many notes as it has
 * syllables, and each line starting where the voice comes back in after a breath. Words then start
 * on the note their first syllable lands on. No speech recognition: held notes and runs make it an
 * estimate, but it follows the singer's own pace instead of spreading lines evenly.
 */

export interface LineSyllables {
  text: string
  /** Syllables per word, in order. */
  words: number[]
}

export interface SingAlong { times: number[]; words: KnownWords[] }

const BIG = 1e12

export function alignLinesToNotes(lines: readonly LineSyllables[], notes: readonly VoiceNote[], prior?: readonly number[]): SingAlong | undefined {
  const count = lines.length, total = notes.length
  if (!count || total < count) return undefined
  const syllables = lines.map((line) => Math.max(1, line.words.reduce((sum, n) => sum + n, 0)))
  const want = syllables.reduce((sum, n) => sum + n, 0)
  // Notes per syllable for this singer: same-pitch syllables often join into one note.
  const rate = Math.min(1.2, Math.max(0.35, total / want))
  const gapBefore = (index: number) => (index === 0 ? 3 : Math.max(0, notes[index][0] - notes[index - 1][1]))
  const span = (from: number, to: number) => notes[to - 1][1] - notes[from][0]
  // Cost of line `line` taking notes [from, to).
  const take = (line: number, from: number, to: number) => {
    const expected = syllables[line] * rate
    const size = to - from
    let cost = 3 * Math.log((size + 0.5) / (expected + 0.5)) ** 2
    cost -= Math.min(gapBefore(from), 1.5) * 2.2
    // A long breath inside a line usually means a line break was missed.
    for (let i = from + 1; i < to; i++) { const gap = gapBefore(i); if (gap > 0.6) cost += (gap - 0.6) * 3 }
    if (span(from, to) > 14) cost += (span(from, to) - 14)
    const guess = prior?.[line]
    if (guess !== undefined && Number.isFinite(guess)) cost += Math.min(4, Math.abs(notes[from][0] - guess) / 6)
    return cost
  }
  const maxSkip = 24
  const maxLen = (line: number) => Math.max(4, Math.ceil(syllables[line] * rate * 2.5) + 3)
  // best[l][j]: lines 0..l-1 placed, the last one ending before note j.
  let best = new Float64Array(total + 1).fill(BIG)
  const back: Int32Array[] = []
  const startOf: Int32Array[] = []
  // Notes before the first line (intro hums, ad-libs) cost a little each.
  const first = new Float64Array(total + 1).fill(BIG)
  const firstFrom = new Int32Array(total + 1).fill(-1)
  for (let from = 0; from < total; from++) {
    for (let to = from + 1; to <= Math.min(total, from + maxLen(0)); to++) {
      const value = from * 0.15 + take(0, from, to)
      if (value < first[to]) { first[to] = value; firstFrom[to] = from }
    }
  }
  best = first
  startOf.push(firstFrom)
  back.push(new Int32Array(total + 1).fill(-1))
  for (let line = 1; line < count; line++) {
    const next = new Float64Array(total + 1).fill(BIG)
    const prev = new Int32Array(total + 1).fill(-1)
    const starts = new Int32Array(total + 1).fill(-1)
    for (let end = line; end < total; end++) {
      if (best[end] >= BIG) continue
      for (let from = end; from < Math.min(total, end + maxSkip + 1); from++) {
        const skip = (from - end) * 0.6
        for (let to = from + 1; to <= Math.min(total, from + maxLen(line)); to++) {
          const value = best[end] + skip + take(line, from, to)
          if (value < next[to]) { next[to] = value; prev[to] = end; starts[to] = from }
        }
      }
    }
    best = next
    back.push(prev)
    startOf.push(starts)
  }
  let end = -1, score = BIG
  for (let to = count; to <= total; to++) {
    const value = best[to] + (total - to) * 0.15
    if (value < score) { score = value; end = to }
  }
  if (end < 0) return undefined
  const ranges: [number, number][] = new Array(count)
  for (let line = count - 1; line >= 0; line--) {
    const from = startOf[line][end]
    if (from < 0) return undefined
    ranges[line] = [from, end]
    end = back[line][end]
  }
  const times = ranges.map(([from]) => Math.round(notes[from][0] * 100) / 100)
  const words = lines.map((line, index) => {
    const [from, to] = ranges[index]
    const size = to - from
    const lineSyllables = syllables[index]
    let before = 0
    const at = line.words.map((n) => {
      const note = from + Math.min(size - 1, Math.floor((before / lineSyllables) * size + 1e-9))
      before += Math.max(1, n)
      return Math.round((notes[note][0] - times[index]) * 100) / 100
    })
    // Never let two words land on the same moment.
    for (let i = 1; i < at.length; i++) if (at[i] <= at[i - 1]) at[i] = Math.round((at[i - 1] + 0.12) * 100) / 100
    return { text: line.text, at }
  })
  return { times, words }
}

/**
 * Word starts for lines whose start times are already known: each word starts on the note its first
 * syllable lands on, counting the notes sung between this line's start and the next one's. Lines
 * with no notes of their own get an empty entry, so the karaoke spreads them by length instead.
 */
export function wordsOnNotes(lines: readonly LineSyllables[], times: readonly (number | null | undefined)[], notes: readonly VoiceNote[], end = Infinity): KnownWords[] {
  const none = { text: '', at: [] }
  return lines.map((line, index) => {
    const from = times[index]
    if (typeof from !== 'number' || !Number.isFinite(from) || !line.words.length) return none
    const next = times.slice(index + 1).find((time): time is number => typeof time === 'number' && Number.isFinite(time)) ?? end
    const until = Math.min(next, from + 9)
    const mine = notes.filter((note) => note[0] >= from - 0.15 && note[0] < until - 0.1)
    if (!mine.length) return none
    const total = line.words.reduce((sum, n) => sum + Math.max(1, n), 0)
    let before = 0
    const at = line.words.map((count) => {
      const note = mine[Math.min(mine.length - 1, Math.floor((before * mine.length) / total))]
      before += Math.max(1, count)
      return Math.round(Math.max(0, note[0] - from) * 100) / 100
    })
    at[0] = 0
    for (let i = 1; i < at.length; i++) if (at[i] <= at[i - 1]) at[i] = Math.round((at[i - 1] + 0.12) * 100) / 100
    return { text: line.text, at }
  })
}
