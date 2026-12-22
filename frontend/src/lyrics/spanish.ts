/**
 * Spanish lyrics: syllables, stress and rhyme by the language's own rules, so reggaeton, norteño
 * or any Spanish line is counted right. No dictionary needed: Spanish spelling says how a word
 * sounds. Lines count sinalefa (a word ending in a vowel runs into the next word's vowel), the way
 * they are sung.
 */

const STRONG = new Set(['a', 'e', 'o', 'á', 'é', 'ó', 'í', 'ú'])
const WEAK = new Set(['i', 'u', 'ü'])
const ACCENTED = new Set(['á', 'é', 'í', 'ó', 'ú'])
const isVowel = (char: string) => STRONG.has(char) || WEAK.has(char)
const PLAIN: Record<string, string> = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' }
const plain = (text: string) => text.replace(/[áéíóúü]/g, (char) => PLAIN[char])

export const cleanSpanish = (word: string) => word.toLowerCase().replace(/[^a-záéíóúüñ]/g, '')

/** Spelling that sounds the same but drops silent letters: "que" → "ke", "guitarra" → "gitarra". */
function sounded(word: string): string {
  return cleanSpanish(word).replace(/qu(?=[eiéí])/g, 'k').replace(/gu(?=[eiéí])/g, 'g').replace(/y$/, 'i').replace(/^y(?=[^aeiouáéíóú]|$)/, 'i')
}

/** Vowel groups that make one syllable each, in order, with where they sit in the sounded word. */
function nuclei(word: string): { start: number; end: number; vowels: string }[] {
  const text = sounded(word)
  const out: { start: number; end: number; vowels: string }[] = []
  let index = 0
  while (index < text.length) {
    if (!isVowel(text[index])) { index += 1; continue }
    let end = index + 1
    while (end < text.length && isVowel(text[end])) {
      const before = text[end - 1]
      const next = text[end]
      // Two strong vowels split into two syllables (hiatus); an accented í or ú counts as strong.
      if (STRONG.has(before) && STRONG.has(next)) break
      end += 1
    }
    out.push({ start: index, end, vowels: text.slice(index, end) })
    index = end
  }
  return out
}

export function spanishSyllables(word: string): number {
  return Math.max(cleanSpanish(word) ? 1 : 0, nuclei(word).length)
}

/** Which syllable carries the stress, from 0. */
export function spanishStressIndex(word: string): number {
  const groups = nuclei(word)
  if (groups.length <= 1) return 0
  const marked = groups.findIndex((group) => [...group.vowels].some((char) => ACCENTED.has(char)))
  if (marked >= 0) return marked
  const clean = cleanSpanish(word)
  // Words ending in a vowel, n or s lean on the second to last syllable; the rest on the last.
  return /[aeiouns]$/.test(clean) ? groups.length - 2 : groups.length - 1
}

/** Stress per syllable, 1 = stressed. */
export function spanishStresses(word: string): number[] {
  const count = spanishSyllables(word)
  const at = spanishStressIndex(word)
  return Array.from({ length: count }, (_, index) => (index === at ? 1 : 0))
}

const words = (line: string) => line.split(/\s+/).map(cleanSpanish).filter(Boolean)

/** Syllables in a sung line, with sinalefa between words. */
export function spanishLineSyllables(line: string): number {
  const list = words(line)
  let total = 0
  list.forEach((word, index) => {
    total += spanishSyllables(word)
    const next = list[index + 1]
    if (next && /[aeiouáéíóúy]$/.test(word) && /^h?[aeiouáéíóú]/.test(next)) total -= 1
  })
  return Math.max(0, total)
}

/** The rhyme part of a word: from its stressed vowel to the end ("corazón" → "on"). */
function rhymeTail(word: string): { full: string; vowels: string } {
  const text = sounded(word)
  const groups = nuclei(word)
  if (!groups.length) return { full: plain(text), vowels: '' }
  const stressed = groups[spanishStressIndex(word)]
  // In a diphthong the rhyme starts at the strong (or the last) vowel.
  const inside = [...stressed.vowels].findIndex((char) => STRONG.has(char))
  const from = stressed.start + (inside >= 0 ? inside : stressed.vowels.length - 1)
  const full = plain(text.slice(from)).replace(/v/g, 'b').replace(/z|c(?=[ei])/g, 's').replace(/h/g, '')
  const vowels = groups.slice(groups.indexOf(stressed)).map((group, index) => {
    const chars = [...plain(index === 0 ? text.slice(from, group.end) : group.vowels)]
    return chars.find((char) => 'aeo'.includes(char)) ?? chars[chars.length - 1]
  }).join('')
  return { full, vowels }
}

export type SpanishRhyme = 'consonante' | 'asonante'

export const SPANISH_RHYMES: Record<SpanishRhyme, { label: string; feel: string }> = {
  consonante: { label: 'Rima consonante', feel: 'Every sound matches from the stressed vowel on (corazón / canción). Closed and final.' },
  asonante: { label: 'Rima asonante', feel: 'Only the vowels match (noche / torre). Softer, very common in Spanish songs.' },
}

export function spanishRhyme(a: string, b: string): SpanishRhyme | undefined {
  const one = cleanSpanish(a)
  const two = cleanSpanish(b)
  if (!one || !two || one === two) return undefined
  const x = rhymeTail(one)
  const y = rhymeTail(two)
  if (x.full && x.full === y.full) return 'consonante'
  if (x.vowels && x.vowels === y.vowels) return 'asonante'
  return undefined
}

/** Words that only Spanish lines use (English look-alikes such as "no" and "me" left out). */
const SPANISH_WORDS = new Set(['que', 'el', 'la', 'los', 'las', 'de', 'del', 'mi', 'tu', 'yo', 'en', 'con', 'por', 'para', 'como', 'y', 'un', 'una', 'es', 'te', 'se', 'lo', 'le', 'mas', 'pero', 'si', 'ya', 'muy', 'todo', 'nada', 'amor', 'quiero', 'vida', 'noche', 'eres', 'estoy', 'soy', 'cuando', 'donde', 'porque', 'tengo', 'tienes', 'mami', 'papi', 'calle', 'contigo', 'sin', 'nunca', 'siempre', 'ella', 'nos', 'hoy', 'aqui', 'aquí', 'bailar', 'baila', 'perreo', 'corazon', 'corazón', 'besos', 'beso', 'fuego', 'cielo', 'luna', 'sol', 'mujer', 'hombre', 'dime', 'ven', 'vamos', 'quiere', 'sabe', 'mira', 'otra', 'vez'])

/** Whether a line is written in Spanish. */
export function isSpanishLine(line: string): boolean {
  if (/[ñáéíóú¿¡]/i.test(line)) return true
  const list = line.toLowerCase().split(/\s+/).map((word) => word.replace(/[^a-z]/g, '')).filter(Boolean)
  if (list.length < 2) return false
  const hits = list.filter((word) => SPANISH_WORDS.has(word)).length
  return hits >= 2 && hits / list.length >= 0.3
}
