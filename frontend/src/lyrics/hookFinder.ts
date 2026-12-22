/**
 * Hook finder: reads every section's lyrics and picks the phrases that would make the strongest
 * chorus title. A good hook is short, concrete, lands on a stressed syllable, and already wants
 * to repeat. Worn-out phrases and filler-only phrases score low.
 */
import { CLICHES, SENSORY, STOP } from './analyze'
import { cleanWord, stresses, type Dict } from './words'

export interface HookCandidate {
  phrase: string
  /** The section it came from, e.g. "Verse 1". */
  from: string
  score: number
  why: string[]
}

const words = (text: string) => text.split(/\s+/).map((word) => word.replace(/^[^A-Za-z']+|[^A-Za-z']+$/g, '')).filter((word) => cleanWord(word))
const norm = (text: string) => words(text).map(cleanWord).join(' ')

function score(phrase: string[], all: string[], dict: Dict | undefined): { score: number; why: string[] } {
  const text = phrase.join(' ')
  const key = norm(text)
  const why: string[] = []
  let total = 0
  if (SENSORY.test(key)) { total += 2; why.push('something you can see or touch') }
  const last = phrase[phrase.length - 1]
  const lastStress = stresses(last, dict)
  if (lastStress[lastStress.length - 1] === 1) { total += 1.5; why.push('ends on a strong syllable') }
  const repeats = all.filter((line) => ` ${norm(line)} `.includes(` ${key} `)).length
  if (repeats > 1) { total += 2 + repeats * 0.5; why.push(`already shows up ${repeats} times`) }
  if (phrase.length >= 2 && phrase.length <= 4) { total += 1; why.push('short enough to shout') }
  if (CLICHES.some((cliche) => key.includes(cliche.replace(/[’']/g, "'")))) { total -= 3; why.push('a worn-out phrase') }
  const content = phrase.filter((word) => !STOP.has(cleanWord(word))).length
  if (!content) total -= 4
  if (STOP.has(cleanWord(last))) total -= 2
  if (STOP.has(cleanWord(phrase[0])) && phrase.length <= 2) total -= 2.5
  if (phrase.length >= 3) total += 0.5
  return { score: total, why }
}

export function findHooks(sections: { name: string; lyrics?: string }[], dict?: Dict, count = 3): HookCandidate[] {
  const lines = sections.flatMap((section) => (section.lyrics ?? '').split('\n').map((text) => ({ text: text.trim(), from: section.name }))).filter((line) => line.text)
  const all = lines.map((line) => line.text)
  const seen = new Map<string, HookCandidate>()
  for (const line of lines) {
    const list = words(line.text)
    const options: string[][] = []
    if (list.length <= 7) options.push(list)
    // Hooks sit at the ends of lines.
    for (let size = 2; size <= 4; size += 1) if (list.length > size) options.push(list.slice(-size))
    for (const phrase of options) {
      // "the door" alone is too thin to be a title; its longer phrase gets the credit instead.
      if (phrase.length <= 2 && STOP.has(cleanWord(phrase[0]))) continue
      // A phrase that starts mid-thought ("but the sweat", "and the rain") isn't a hook on its own.
      if (/^(but|and|or|so|nor|yet|than|then|like)$/.test(cleanWord(phrase[0]))) continue
      const key = norm(phrase.join(' '))
      if (!key || seen.has(key)) continue
      const { score: value, why } = score(phrase, all, dict)
      seen.set(key, { phrase: phrase.join(' '), from: line.from, score: value, why })
    }
  }
  const ranked = [...seen.values()].filter((candidate) => candidate.score > 0).sort((a, b) => b.score - a.score || a.phrase.length - b.phrase.length)
  // Don't offer a phrase and a piece of it.
  const picked: HookCandidate[] = []
  for (const candidate of ranked) {
    const key = norm(candidate.phrase)
    if (picked.some((other) => norm(other.phrase).includes(key) || key.includes(norm(other.phrase)))) continue
    picked.push(candidate)
    if (picked.length >= count) break
  }
  return picked
}

/** Put the hook at the top of a section's lyrics (unless it's already its first line). */
export function withHookFirst(lyrics: string | undefined, hook: string): string {
  const lines = (lyrics ?? '').split('\n')
  if (norm(lines[0] ?? '') === norm(hook)) return lyrics ?? ''
  const capital = hook.charAt(0).toUpperCase() + hook.slice(1)
  return [capital, ...lines.filter((line, index) => index > 0 || line.trim())].join('\n')
}
