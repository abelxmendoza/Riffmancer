import { parseLyrics, allLines } from '../lyrics/analyze'
import { askDoctor, probeCoach } from '../lyrics/coach'
import { doctorLine, lineSyllables, parseLiveRewrites } from '../lyrics/lineDoctor'
import { findRhymes, type Dict } from '../lyrics/words'
import { emptyLyrics, type StudioProject } from './project'

/**
 * Changing a line of the song's words, by hand or with Fret, while the line keeps its place in the
 * song. The AI singer still sings the old words, so those are remembered.
 */

const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** The other places a line is sung with the same words. */
export function sameLines(lines: readonly string[], index: number): number[] {
  const words = plain(lines[index] ?? '')
  return words ? lines.flatMap((line, other) => (other !== index && plain(line) === words ? [other] : [])) : []
}

/** The words with some lines changed; undefined when a new line would stop being a sung line. */
export function changeLines(text: string, which: readonly number[], words: string): string | undefined {
  const line = words.replace(/\s+/g, ' ').trim()
  if (!line) return undefined
  const wanted = new Set(which)
  const before = allLines(parseLyrics(text)).map((entry) => entry.text)
  let index = 0
  const next = text.split('\n').map((raw) => {
    if (index >= before.length || raw.trim() !== before[index]) return raw
    return wanted.has(index++) ? line : raw
  }).join('\n')
  const after = allLines(parseLyrics(next)).map((entry) => entry.text)
  return after.length === before.length && after.every((entry, at) => entry === (wanted.has(at) ? line : before[at])) ? next : undefined
}

/** New words for lines of the song in `project`. `lines` and `times` are what's on screen now. */
export function setLineWords(project: StudioProject, which: readonly number[], words: string, lines: readonly string[], times: readonly number[]): StudioProject | undefined {
  const lyrics = project.lyrics ?? emptyLyrics()
  const text = changeLines(lyrics.text, which, words)
  if (text === undefined) return undefined
  const was = { ...project.sing?.was }
  for (const line of which) {
    const original = was[line] ?? lines[line]
    if (plain(original) === plain(words)) delete was[line]
    else was[line] = original
  }
  // Estimated times would shift with the new syllables, so they're pinned where they are.
  return { ...project, updatedAt: Date.now(), lyrics: { ...lyrics, text, times: lines.map((_, index) => lyrics.times[index] ?? times[index] ?? null) }, ...(project.sing ? { sing: { ...project.sing, was } } : {}) }
}

/** Finds the line someone quoted, even from memory. */
export function findLine(lines: readonly string[], said: string): number | undefined {
  const wanted = new Set(plain(said).split(' ').filter(Boolean))
  if (!wanted.size) return undefined
  let best: { index: number; share: number } | undefined
  lines.forEach((line, index) => {
    const words = new Set(plain(line).split(' '))
    const share = [...wanted].filter((word) => words.has(word)).length / wanted.size
    if (share > (best?.share ?? 0)) best = { index, share }
  })
  return best && best.share >= 0.6 ? best.index : undefined
}

export interface LineIdeas {
  ideas: { text: string; syllables: number }[]
  /** Common words that rhyme with the line's last one. */
  rhymes: string[]
  /** Written by the live AI rather than word swaps on this device. */
  live: boolean
}

const lastWord = /([\p{L}'’]+)([^\p{L}]*)$/u

/** Other ways to say a line that still fit the tune. Live AI when it's switched on, else word swaps made here. */
export async function lineIdeas(line: string, options: { lyrics: string; genre?: string; bpm?: number; dict?: Dict; seed?: number }, fetcher: typeof fetch = fetch): Promise<LineIdeas> {
  const { dict, genre, seed = 0 } = options
  const fit = (texts: string[]) => [...new Map(texts.filter((text) => plain(text) && plain(text) !== plain(line)).map((text) => [plain(text), { text, syllables: lineSyllables(text, dict) }])).values()]
  const end = line.match(lastWord)?.[1]
  const rhymes = end && dict ? findRhymes(end, dict, 10).perfect : []
  if (await probeCoach(fetcher)) {
    const answer = await askDoctor({ line, lyrics: options.lyrics, genre, bpm: options.bpm, feeling: seed ? `Something different from the first ideas (try ${seed + 1})` : undefined }, fetcher).catch(() => '')
    const ideas = fit(parseLiveRewrites(answer, line, dict).map((rewrite) => rewrite.text))
    if (ideas.length) return { ideas, rhymes, live: true }
  }
  const swaps = doctorLine(line, { dict, genreId: genre, seed }).filter((rewrite) => !rewrite.unchanged).map((rewrite) => rewrite.text)
  return { ideas: fit(swaps), rhymes, live: false }
}

/** A message to paste into any AI chat, with what a new line has to fit. */
export function linePrompt(lines: readonly string[], index: number, dict?: Dict): string {
  const line = lines[index]
  const first = Math.max(0, index - 2)
  const around = lines.slice(first, index + 3).map((words, at) => `${first + at === index ? '>' : ' '} ${words}`).join('\n')
  return `I'm singing my own song and I want new words for one line, marked with >.\n\n${around}\n\nGive me 8 options. Each one should have ${lineSyllables(line, dict)} syllables (one more or less is fine), rhyme with "${line.match(lastWord)?.[1] ?? ''}", and put the stress in the same places so it fits the melody. Only list the lines.`
}
