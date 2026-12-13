/**
 * A small pronouncing dictionary for lyrics: the 30,000 most common English words with their
 * CMU pronunciations (public/lyrics/words.txt). Gives syllable counts, stress, perfect rhymes and
 * near (slant) rhymes, all offline. Words it doesn't know fall back to spelling rules.
 */

export interface WordInfo {
  word: string
  phones: string[]
  /** 0 = most common. */
  rank: number
}

export interface Dict {
  words: Map<string, WordInfo>
  /** Rhyme key (from the last stressed vowel to the end) → words, most common first. */
  byRhyme: Map<string, WordInfo[]>
  /** Last stressed vowel → words, for near rhymes. */
  byVowel: Map<string, WordInfo[]>
}

const VOWEL = /^(AA|AE|AH|AO|AW|AY|EH|ER|EY|IH|IY|OW|OY|UH|UW)/

export const isVowel = (phone: string) => VOWEL.test(phone)

/** Index of the last stressed vowel (primary or secondary), or the last vowel. */
function lastStress(phones: string[]): number {
  for (let index = phones.length - 1; index >= 0; index -= 1) if (/[12]$/.test(phones[index])) return index
  for (let index = phones.length - 1; index >= 0; index -= 1) if (isVowel(phones[index])) return index
  return 0
}

const bare = (phone: string) => phone.replace(/\d/g, '')

export function rhymeKey(phones: string[]): string {
  return phones.slice(lastStress(phones)).map(bare).join(' ')
}

export function stressedVowel(phones: string[]): string {
  return bare(phones[lastStress(phones)] ?? '')
}

export function parseDict(text: string): Dict {
  const words = new Map<string, WordInfo>()
  const byRhyme = new Map<string, WordInfo[]>()
  const byVowel = new Map<string, WordInfo[]>()
  let rank = 0
  for (const line of text.split('\n')) {
    const [word, ...phones] = line.trim().split(' ')
    if (!word || !phones.length || words.has(word)) continue
    const info = { word, phones, rank: rank++ }
    words.set(word, info)
    const key = rhymeKey(phones)
    const vowel = stressedVowel(phones)
    if (!byRhyme.has(key)) byRhyme.set(key, [])
    byRhyme.get(key)!.push(info)
    if (!byVowel.has(vowel)) byVowel.set(vowel, [])
    byVowel.get(vowel)!.push(info)
  }
  return { words, byRhyme, byVowel }
}

let loading: Promise<Dict> | undefined

/** Loads the dictionary once (about 300 KB gzipped). */
export function loadDict(): Promise<Dict> {
  loading ??= fetch('/lyrics/words.txt').then((response) => {
    if (!response.ok) throw new Error('The rhyme dictionary could not load.')
    return response.text()
  }).then(parseDict)
  loading.catch(() => { loading = undefined })
  return loading
}

export const cleanWord = (word: string) => word.toLowerCase().replace(/[^a-z']/g, '').replace(/^'+|'+$/g, '')

/** Spelling-based syllable guess for words the dictionary doesn't have. */
export function guessSyllables(word: string): number {
  let text = cleanWord(word).replace(/'/g, '')
  if (!text) return 0
  if (text.length <= 3) return 1
  text = text.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, '').replace(/^y/, '')
  const groups = text.match(/[aeiouy]{1,2}/g)
  return Math.max(1, groups?.length ?? 1)
}

export function syllables(word: string, dict?: Dict): number {
  const info = dict?.words.get(cleanWord(word))
  return info ? info.phones.filter(isVowel).length : guessSyllables(word)
}

/** Stress per syllable: 1 = stressed, 0 = not ("1 0" for "fire-y"). Unknown words: first syllable stressed. */
export function stresses(word: string, dict?: Dict): number[] {
  const info = dict?.words.get(cleanWord(word))
  if (info) return info.phones.filter(isVowel).map((phone) => (/[12]$/.test(phone) ? 1 : 0))
  const count = guessSyllables(word)
  return Array.from({ length: count }, (_, index) => (index === 0 ? 1 : 0))
}

/** A comparable rhyme sound for any word (dictionary, else the spelling's last vowel group on). */
export function rhymeSound(word: string, dict?: Dict): string {
  const clean = cleanWord(word)
  const info = dict?.words.get(clean)
  if (info) return rhymeKey(info.phones)
  const match = clean.match(/[aeiouy]+[^aeiouy]*$/)
  return match ? `~${match[0]}` : `~${clean}`
}

export interface RhymeResults {
  perfect: string[]
  near: string[]
  known: boolean
}

const FINAL_CLASS: Record<string, string> = { P: 'stop', B: 'stop', T: 'stop', D: 'stop', K: 'stop', G: 'stop', M: 'nasal', N: 'nasal', NG: 'nasal', F: 'fric', V: 'fric', TH: 'fric', DH: 'fric', S: 'fric', Z: 'fric', SH: 'fric', ZH: 'fric', CH: 'fric', JH: 'fric', L: 'liquid', R: 'liquid' }

/** The kind of sound a word ends on after its stressed vowel (stop, nasal, hiss, …, or open). */
function endingClass(phones: string[]): string {
  const after = phones.slice(lastStress(phones) + 1).map(bare)
  const last = after[after.length - 1]
  const end = !last || isVowel(last) ? 'open' : FINAL_CLASS[last] ?? 'other'
  // Count the weak syllables after the stress too, so "fire" (fi-er) pairs with "rider", not "my".
  return `${after.filter(isVowel).length}:${end}`
}

/** Perfect rhymes and near rhymes (same stressed vowel, similar ending), most common words first. */
export function findRhymes(word: string, dict: Dict, limit = 24): RhymeResults {
  const clean = cleanWord(word)
  const info = dict.words.get(clean)
  if (!info) return { perfect: [], near: [], known: false }
  const key = rhymeKey(info.phones)
  const perfect = (dict.byRhyme.get(key) ?? []).filter((other) => other.word !== clean && !other.word.endsWith(clean) && !clean.endsWith(other.word)).slice(0, limit).map((other) => other.word)
  const endClass = endingClass(info.phones)
  const syllableCount = info.phones.filter(isVowel).length
  const near = (dict.byVowel.get(stressedVowel(info.phones)) ?? []).filter((other) => {
    if (other.word === clean || rhymeKey(other.phones) === key) return false
    return endingClass(other.phones) === endClass && Math.abs(other.phones.filter(isVowel).length - syllableCount) <= 1
  }).slice(0, limit).map((other) => other.word)
  return { perfect, near, known: true }
}

/** True when two words rhyme: perfect, or near (same stressed vowel and the same kind of ending sound). */
export function rhymeKind(a: string, b: string, dict?: Dict): 'perfect' | 'near' | undefined {
  const left = cleanWord(a)
  const right = cleanWord(b)
  if (!left || !right) return undefined
  if (left === right) return 'perfect'
  const one = dict?.words.get(left)
  const two = dict?.words.get(right)
  if (one && two) {
    if (rhymeKey(one.phones) === rhymeKey(two.phones)) return 'perfect'
    if (stressedVowel(one.phones) === stressedVowel(two.phones) && endingClass(one.phones) === endingClass(two.phones)) return 'near'
    return undefined
  }
  return rhymeSound(left, dict) === rhymeSound(right, dict) ? 'perfect' : undefined
}

// ---- Rhyme types (Pat Pattison's ladder, from most settled to most open) ----

export type RhymeType = 'perfect' | 'family' | 'additive' | 'assonance' | 'consonance'

export const RHYME_TYPES: Record<RhymeType, { label: string; feel: string; how: string; use: string }> = {
  perfect: { label: 'Perfect', feel: 'settled', how: 'Same stressed vowel and the same sounds after it.', use: 'Closes a thought. Save it for the line that should land, like the end of the chorus.' },
  family: { label: 'Family', feel: 'nearly settled', how: 'Same vowel, and the endings are cousins (b/d/g, p/t/k, m/n/ng, f/s/sh, v/z).', use: 'Sounds almost perfect but less obvious, so it never feels forced.' },
  additive: { label: 'Add or drop', feel: 'a bit open', how: 'Same vowel, one word adds a sound at the end (free / freed, line / lines).', use: 'Lands softly. Good inside a verse when the thought keeps going.' },
  assonance: { label: 'Assonance', feel: 'open', how: 'Only the stressed vowel matches.', use: 'Keeps the section moving and unresolved. Great mid-verse or for internal rhyme.' },
  consonance: { label: 'Consonance', feel: 'unsettled', how: 'Different vowel, same sounds after it (back / rock).', use: 'Leaves tension hanging. Use it where the song should feel uneasy.' },
}

export const RHYME_ORDER: RhymeType[] = ['perfect', 'family', 'additive', 'assonance', 'consonance']

/** Consonant families: voicing ignored, so b/p, d/t and g/k count as family too. */
const FAMILY: Record<string, string> = { P: 'stop', B: 'stop', T: 'stop', D: 'stop', K: 'stop', G: 'stop', M: 'nasal', N: 'nasal', NG: 'nasal', F: 'fric', V: 'fric', TH: 'fric', DH: 'fric', S: 'fric', Z: 'fric', SH: 'fric', ZH: 'fric', CH: 'fric', JH: 'fric', L: 'L', R: 'R', W: 'W', Y: 'Y', HH: 'HH' }

const tailOf = (phones: string[]) => phones.slice(lastStress(phones)).map(bare)
const consonantsOf = (tail: string[]) => tail.slice(1).filter((phone) => !isVowel(phone))
/** Weak vowels after the stress (AH, IH, IY…) blur together when sung, so they match, except the r-colored ER. */
const sameSlot = (a: string, b: string, family: boolean) => a === b || (isVowel(a) && isVowel(b) && a !== 'ER' && b !== 'ER') || (family && !isVowel(a) && !isVowel(b) && FAMILY[a] !== undefined && FAMILY[a] === FAMILY[b])
const sameTail = (a: string[], b: string[], family: boolean) => a.length === b.length && a.every((phone, index) => index === 0 || sameSlot(phone, b[index], family))

/** What kind of rhyme two pronunciations make, or undefined if none. */
export function rhymeTypeOf(a: string[], b: string[]): RhymeType | undefined {
  const one = tailOf(a)
  const two = tailOf(b)
  if (one.join(' ') === two.join(' ')) return 'perfect'
  const syllablesAfter = (tail: string[]) => tail.slice(1).filter(isVowel).length
  // An R after the vowel colors it ("heart" is not "hot"), so both need it or neither.
  if (one[0] === two[0] && (one[1] === 'R') === (two[1] === 'R')) {
    if (sameTail(one, two, false) || sameTail(one, two, true)) return 'family'
    const [short, long] = one.length <= two.length ? [one, two] : [two, one]
    if (long.length > short.length && sameTail(short, long.slice(0, short.length), true) && long.slice(short.length).every((phone) => !isVowel(phone))) return 'additive'
    return 'assonance'
  }
  const left = consonantsOf(one)
  if (left.length && left.join(' ') === consonantsOf(two).join(' ') && syllablesAfter(one) === syllablesAfter(two)) return 'consonance'
  return undefined
}

/** The rhyme type between two words, using the dictionary. */
export function rhymeType(a: string, b: string, dict?: Dict): RhymeType | undefined {
  const left = cleanWord(a)
  const right = cleanWord(b)
  if (!left || !right) return undefined
  if (left === right) return 'perfect'
  const one = dict?.words.get(left)
  const two = dict?.words.get(right)
  if (one && two) return rhymeTypeOf(one.phones, two.phones)
  return rhymeSound(left, dict) === rhymeSound(right, dict) ? 'perfect' : undefined
}

const byConsonants = new WeakMap<Dict, Map<string, WordInfo[]>>()
function consonanceIndex(dict: Dict): Map<string, WordInfo[]> {
  let index = byConsonants.get(dict)
  if (index) return index
  index = new Map()
  for (const info of dict.words.values()) {
    const key = consonantsOf(tailOf(info.phones)).join(' ')
    if (!key) continue
    if (!index.has(key)) index.set(key, [])
    index.get(key)!.push(info)
  }
  byConsonants.set(dict, index)
  return index
}

export interface RhymeGroup {
  type: RhymeType
  words: string[]
}

/** Rhymes for a word sorted into types, from settled (perfect) to unsettled (consonance), common words first. */
export function rhymesByType(word: string, dict: Dict, limit = 16): RhymeGroup[] {
  const clean = cleanWord(word)
  const info = dict.words.get(clean)
  if (!info) return []
  const count = info.phones.filter(isVowel).length
  const related = (other: string) => other === clean || other.endsWith(clean) || clean.endsWith(other)
  const groups = new Map<RhymeType, string[]>(RHYME_ORDER.map((type) => [type, []]))
  const candidates = [...(dict.byVowel.get(stressedVowel(info.phones)) ?? []), ...(consonanceIndex(dict).get(consonantsOf(tailOf(info.phones)).join(' ')) ?? [])]
  const seen = new Set<string>()
  for (const other of candidates) {
    // Skip abbreviations the dictionary spells without vowels ("dr", "mr").
    if (seen.has(other.word) || related(other.word) || !/[aeiouy]/.test(other.word)) continue
    seen.add(other.word)
    if (Math.abs(other.phones.filter(isVowel).length - count) > 1) continue
    const type = rhymeTypeOf(info.phones, other.phones)
    const list = type && groups.get(type)
    if (list && list.length < limit) list.push(other.word)
  }
  // The candidate lists are each in frequency order; keep each group in it too.
  for (const [type, list] of groups) groups.set(type, list.sort((a, b) => dict.words.get(a)!.rank - dict.words.get(b)!.rank))
  return RHYME_ORDER.map((type) => ({ type, words: groups.get(type)! })).filter((group) => group.words.length)
}
