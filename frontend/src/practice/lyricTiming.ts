/**
 * Times pasted lyrics (for example the lyrics Suno shows for a song) against the isolated vocal:
 * finds where the singer is actually singing, then gives each lyric line one sung phrase, in order.
 * No speech recognition, so it works without faster-whisper. Pure functions, unit-tested.
 */

export interface Phrase {
  start: number
  end: number
}

export interface TimedLine {
  text: string
  start: number
  end: number
}

/** Lyric lines from pasted text: drops blank lines and Suno-style tags like [Verse] or (Chorus). */
export function lyricLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^[[(].*[\])]$/.test(line))
}

/**
 * Where someone is singing: 50 ms loudness frames above a level set from the loudest parts of the
 * track, joined across short breaths and with blips dropped.
 */
export function singingPhrases(samples: Float32Array, sampleRate: number, { gap = 0.35, shortest = 0.4 } = {}): Phrase[] {
  const frame = Math.max(1, Math.round(sampleRate * 0.05))
  const levels: number[] = []
  for (let at = 0; at + frame <= samples.length; at += frame) {
    let sum = 0
    for (let i = at; i < at + frame; i++) sum += samples[i] * samples[i]
    levels.push(Math.sqrt(sum / frame))
  }
  if (!levels.length) return []
  const sorted = [...levels].sort((a, b) => a - b)
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 0
  if (loud <= 1e-4) return []
  const threshold = Math.max(loud * 0.12, 1e-3)
  const seconds = frame / sampleRate
  const raw: Phrase[] = []
  let start = -1
  levels.forEach((level, index) => {
    if (level >= threshold && start < 0) start = index
    if (level < threshold && start >= 0) {
      raw.push({ start: start * seconds, end: index * seconds })
      start = -1
    }
  })
  if (start >= 0) raw.push({ start: start * seconds, end: levels.length * seconds })
  const joined: Phrase[] = []
  for (const phrase of raw) {
    const last = joined[joined.length - 1]
    if (last && phrase.start - last.end < gap) last.end = phrase.end
    else joined.push({ ...phrase })
  }
  return joined.filter((phrase) => phrase.end - phrase.start >= shortest)
}

/**
 * One phrase per lyric line. With more phrases than lines, the phrases across the smallest breaks
 * are merged; with fewer, the longest phrases are split in half. Lines keep their order.
 */
export function fitPhrases(phrases: Phrase[], count: number): Phrase[] {
  if (count <= 0 || !phrases.length) return []
  const list = phrases.map((phrase) => ({ ...phrase }))
  while (list.length > count) {
    let best = 0
    for (let i = 1; i < list.length - 1; i++) {
      if (list[i + 1].start - list[i].end < list[best + 1].start - list[best].end) best = i
    }
    list.splice(best, 2, { start: list[best].start, end: list[best + 1].end })
  }
  while (list.length < count) {
    let longest = 0
    list.forEach((phrase, i) => { if (phrase.end - phrase.start > list[longest].end - list[longest].start) longest = i })
    const { start, end } = list[longest]
    const middle = (start + end) / 2
    list.splice(longest, 1, { start, end: middle }, { start: middle, end })
  }
  return list
}

/** Pasted lyrics laid onto the singing, line by line. */
export function timeLyrics(text: string, samples: Float32Array, sampleRate: number): TimedLine[] {
  const lines = lyricLines(text)
  const phrases = fitPhrases(singingPhrases(samples, sampleRate), lines.length)
  if (!phrases.length) {
    // No clear singing found: spread the lines evenly over the track so there is still a guide.
    const duration = samples.length / sampleRate
    const each = duration / Math.max(1, lines.length)
    return lines.map((line, i) => ({ text: line, start: i * each, end: (i + 1) * each }))
  }
  return lines.map((line, i) => ({ text: line, start: round(phrases[i].start), end: round(phrases[i].end) }))
}

const round = (value: number) => Math.round(value * 100) / 100
