/**
 * Line doctor: three rewrites of one lyric line (darker, plainer, stranger) that keep the last
 * word, so the rhyme holds, and try to keep the syllable count. Offline it swaps words from small
 * lexicons, matching syllables with the pronouncing dictionary. With the live coach it asks Claude
 * and checks the answers the same way.
 */
import { CLICHES } from './analyze'
import { imageBankFor } from './images'
import { cleanWord, syllables, type Dict } from './words'

export type DoctorMode = 'darker' | 'plainer' | 'stranger'

export const DOCTOR_MODES: { mode: DoctorMode; label: string; hint: string }[] = [
  { mode: 'darker', label: 'Darker', hint: 'Same shape, heavier words.' },
  { mode: 'plainer', label: 'Plainer', hint: 'Say it straight: cut filler, swap the fancy or worn-out words.' },
  { mode: 'stranger', label: 'Stranger', hint: 'Swap a word for an odd, concrete picture from your genre.' },
]

export interface Rewrite {
  mode: DoctorMode
  text: string
  syllables: number
  /** Syllables of the line it came from. */
  original: number
  /** The last word is the same, so the rhyme holds. */
  keepsRhyme: boolean
  /** Nothing could be changed this way. */
  unchanged: boolean
  source: 'offline' | 'live'
}

/** Word → heavier words. Several options so one with the right syllable count can be picked. */
const DARK: Record<string, string[]> = {
  light: ['dark', 'smoke', 'ash'], bright: ['bleak', 'grim', 'pale'], day: ['night', 'dusk'], sun: ['smoke', 'moon', 'ash'], sunshine: ['shadow', 'darkness'],
  warm: ['cold', 'numb'], sweet: ['sour', 'bitter', 'cruel'], love: ['ache', 'rot', 'want'], loving: ['aching', 'rotting'], home: ['grave', 'tomb', 'cell'],
  heart: ['bones', 'ribs', 'chest'], smile: ['scar', 'grin', 'wound'], smiles: ['scars', 'wounds'], dance: ['bleed', 'burn', 'drown'], dancing: ['bleeding', 'burning', 'drowning'],
  sing: ['scream', 'howl', 'wail'], singing: ['screaming', 'howling'], gold: ['rust', 'ash', 'lead'], golden: ['rusted', 'ashen', 'leaden'], happy: ['hollow', 'empty', 'broken'],
  dream: ['dread', 'void'], dreams: ['nightmares', 'graves'], kiss: ['bite', 'bruise', 'wound'], flowers: ['thorns', 'weeds', 'ashes'], flower: ['thorn', 'weed'],
  new: ['dead', 'cold'], alive: ['undone', 'entombed'], life: ['death', 'rot'], live: ['die', 'rot'], hope: ['dread', 'doubt'], sky: ['void', 'smoke'],
  morning: ['midnight', 'mourning'], spring: ['frost', 'fall'], garden: ['graveyard', 'ruin'], blue: ['black', 'grey'], green: ['grey', 'black'], soft: ['cold', 'hard'],
  laugh: ['choke', 'scream'], laughing: ['choking', 'screaming'], friend: ['ghost', 'stranger'], friends: ['ghosts', 'strangers'], hold: ['grip', 'choke'], play: ['bleed', 'burn'],
  safe: ['lost', 'gone'], free: ['chained', 'caged'], rain: ['blood', 'ash'], river: ['flood', 'sewer'], wake: ['drown', 'sink'], open: ['broken', 'shattered'], shine: ['burn', 'rot'],
}

/** Fancy or abstract words → plain everyday ones. */
const PLAIN: Record<string, string[]> = {
  soul: ['gut', 'chest', 'self'], destiny: ['way', 'road', 'life'], eternity: ['forever', 'always'], eternal: ['endless', 'lasting'], forevermore: ['always', 'for good'],
  sorrow: ['sadness', 'grief'], despair: ['dread', 'no hope'], embrace: ['hold', 'hug'], ascend: ['climb', 'rise'], descend: ['fall', 'drop'], behold: ['look', 'see'],
  realm: ['place', 'world'], abyss: ['hole', 'pit'], tranquil: ['quiet', 'calm'], solitude: ['alone time', 'quiet'], radiant: ['shining', 'bright'], weep: ['cry'], weeping: ['crying'],
  heavens: ['sky', 'skies'], amidst: ['in', 'among'], beneath: ['under', 'below'], whilst: ['while'], perchance: ['maybe'], thee: ['you'], thy: ['your'], thou: ['you'],
  emotions: ['feelings'], illusion: ['lie', 'trick'], oblivion: ['nothing', 'blackout'], serenity: ['calm', 'peace'], wander: ['walk', 'roam'], ponder: ['think'],
}

const FILLERS = new Set(['just', 'really', 'so', 'oh', 'yeah', 'baby', 'ooh', 'uh', 'very', 'totally', 'literally', 'like'])

/** Worn-out phrases → plainer things a person would actually say. */
const CLICHE_FIX: Record<string, string> = {
  'heart of stone': 'nothing left', 'tears like rain': 'red eyes', 'fire in my soul': 'can\u2019t sit still', 'broken heart': 'bad week', 'cold as ice': 'won\u2019t look up',
  'set me free': 'let me go', 'all alone': 'by myself', 'falling apart': 'coming loose', 'through the night': 'till the bus', 'one more time': 'once again',
  'never let you go': 'keep your number', 'deep inside': 'under it', 'end of the road': 'last stop', 'walk away': 'leave the keys', 'feel alive': 'wake up',
}

/** Everyday concrete nouns that can take a stranger picture when a line has no abstract word. */
const COMMON = new Set(['light', 'smile', 'rain', 'morning', 'eyes', 'hand', 'hands', 'room', 'car', 'street', 'door', 'face', 'bed', 'phone', 'window', 'house', 'town', 'road', 'sky', 'sun', 'moon', 'stars', 'fire', 'water', 'voice', 'words', 'song', 'music', 'city', 'lights', 'floor', 'wall', 'walls', 'clothes', 'hair', 'lips', 'skin', 'blood', 'tears', 'kiss', 'arms'])

/** Heavy nouns for a darker line that had no word in the lexicon. */
const DARK_NOUNS = ['ash', 'bone', 'smoke', 'rust', 'frost', 'teeth', 'rot', 'ruin', 'ashes', 'shadow', 'cinder', 'carrion']

const ABSTRACT = new Set(['love', 'pain', 'hate', 'sadness', 'happiness', 'loneliness', 'fear', 'hope', 'despair', 'anger', 'emotion', 'feeling', 'soul', 'heart', 'life', 'truth', 'freedom', 'darkness', 'misery', 'sorrow', 'grief', 'joy', 'beauty', 'passion', 'desire', 'faith', 'fate', 'dream', 'dreams', 'memory', 'memories', 'world', 'time', 'night', 'day', 'mind', 'thing', 'things'])

interface Token { word: string; lead: string; trail: string }

function tokenize(line: string): Token[] {
  return line.trim().split(/\s+/).filter(Boolean).map((raw) => {
    const match = raw.match(/^([^A-Za-z']*)([A-Za-z'\u2019-]*)(.*)$/)
    return { lead: match?.[1] ?? '', word: match?.[2] ?? raw, trail: match?.[3] ?? '' }
  })
}

/** Index of the last token that is a real word. */
function lastIndex(tokens: Token[]): number {
  for (let index = tokens.length - 1; index >= 0; index -= 1) if (cleanWord(tokens[index].word)) return index
  return -1
}

const join = (tokens: Token[]) => tokens.filter((token) => token.word || token.lead || token.trail).map((token) => `${token.lead}${token.word}${token.trail}`).join(' ')

export const lineSyllables = (line: string, dict?: Dict) => tokenize(line).reduce((sum, token) => sum + (token.word ? syllables(token.word, dict) : 0), 0)

const lastWord = (line: string) => cleanWord(tokenize(line).filter((token) => cleanWord(token.word)).at(-1)?.word ?? '')

function matchCase(from: string, to: string): string {
  if (from === from.toUpperCase() && from.length > 1) return to.toUpperCase()
  if (from[0] && from[0] === from[0].toUpperCase()) return to[0].toUpperCase() + to.slice(1)
  return to
}

/** Pick the option with the same syllables as the word, else the closest; rotate by seed among ties. */
function pickOption(word: string, options: string[], dict: Dict | undefined, seed: number): string {
  const target = syllables(word, dict)
  const ranked = options.map((option, index) => ({ option, gap: Math.abs(lineSyllables(option, dict) - target), index }))
  const best = Math.min(...ranked.map((entry) => entry.gap))
  const tied = ranked.filter((entry) => entry.gap === best)
  return tied[seed % tied.length].option
}

/** Swap words from a lexicon, never the last word. Up to `limit` swaps, starting at a seed-chosen spot. */
function swapWords(tokens: Token[], lexicon: Record<string, string[]>, dict: Dict | undefined, seed: number, limit: number): number {
  const last = lastIndex(tokens)
  const spots = tokens.map((token, index) => ({ index, key: cleanWord(token.word) })).filter(({ index, key }) => index !== last && lexicon[key])
  let swapped = 0
  for (let step = 0; step < spots.length && swapped < limit; step += 1) {
    const { index, key } = spots[(step + seed) % spots.length]
    tokens[index].word = matchCase(tokens[index].word, pickOption(key, lexicon[key], dict, seed))
    swapped += 1
  }
  return swapped
}

/** Swap one noun (abstract first, then everyday) for one from `nouns`, matching syllables. */
function swapNoun(tokens: Token[], nouns: string[], dict: Dict | undefined, seed: number): boolean {
  const last = lastIndex(tokens)
  const find = (set: Set<string>) => tokens.map((token, index) => ({ index, key: cleanWord(token.word) })).filter(({ index, key }) => index !== last && set.has(key))
  const spots = find(ABSTRACT).length ? find(ABSTRACT) : find(COMMON)
  if (!spots.length) return false
  const { index, key } = spots[seed % spots.length]
  const plural = key.endsWith('s') && !key.endsWith('ss')
  const options = nouns.filter((noun) => noun !== key).map((noun) => (plural && !noun.endsWith('s') ? `${noun}s` : noun))
  tokens[index].word = matchCase(tokens[index].word, pickOption(key, options, dict, seed))
  return true
}

function darker(line: string, dict: Dict | undefined, seed: number): string {
  const tokens = tokenize(line)
  if (!swapWords(tokens, DARK, dict, seed, 2)) swapNoun(tokens, DARK_NOUNS, dict, seed)
  return join(tokens)
}

function plainer(line: string, dict: Dict | undefined, seed: number): string {
  let text = line
  for (const cliche of CLICHES) {
    const fix = CLICHE_FIX[cliche]
    if (!fix) continue
    const pattern = new RegExp(`\\b${cliche.replace(/[.*+?^${}()|[\]\\']/g, '.')}\\b`, 'i')
    // Keep the rhyme: only fix a cliché that doesn't end the line.
    if (pattern.test(text) && !new RegExp(`${pattern.source}\\W*$`, 'i').test(text)) text = text.replace(pattern, fix)
  }
  const tokens = tokenize(text)
  const last = lastIndex(tokens)
  const before = lineSyllables(line, dict)
  // Drop filler words, but not so many that the line loses more than two syllables.
  for (let index = 0; index < tokens.length; index += 1) {
    if (index === last || !FILLERS.has(cleanWord(tokens[index].word))) continue
    if (before - lineSyllables(join(tokens), dict) >= 2) break
    tokens[index] = { lead: tokens[index].lead, word: '', trail: tokens[index].trail.replace(/^,/, '') }
  }
  swapWords(tokens, PLAIN, dict, seed, 2)
  return join(tokens).replace(/\s+([,.!?])/g, '$1')
}

function stranger(line: string, dict: Dict | undefined, seed: number, genreId?: string): string {
  const tokens = tokenize(line)
  swapNoun(tokens, imageBankFor(genreId).nouns, dict, seed)
  return join(tokens)
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function describe(mode: DoctorMode, line: string, text: string, dict: Dict | undefined, source: Rewrite['source']): Rewrite {
  return {
    mode,
    text,
    syllables: lineSyllables(text, dict),
    original: lineSyllables(line, dict),
    keepsRhyme: lastWord(text) === lastWord(line),
    unchanged: same(text, line),
    source,
  }
}

/** Three offline rewrites. Bump `seed` for a different pick. */
export function doctorLine(line: string, options: { dict?: Dict; genreId?: string; seed?: number } = {}): Rewrite[] {
  const { dict, genreId } = options
  if (!line.trim()) return []
  // Mix the line into the seed so different lines don't all get the same picture.
  const seed = (options.seed ?? 0) + [...line].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 0)
  return [
    describe('darker', line, darker(line, dict, seed), dict, 'offline'),
    describe('plainer', line, plainer(line, dict, seed), dict, 'offline'),
    describe('stranger', line, stranger(line, dict, seed, genreId), dict, 'offline'),
  ]
}

/** Parse the live coach's JSON answer ({ darker, plainer, stranger }) into checked rewrites. */
export function parseLiveRewrites(answer: string, line: string, dict?: Dict): Rewrite[] {
  const match = answer.match(/\{[\s\S]*\}/)
  if (!match) return []
  let body: Record<string, unknown>
  try {
    body = JSON.parse(match[0]) as Record<string, unknown>
  } catch {
    return []
  }
  return DOCTOR_MODES.flatMap(({ mode }) => {
    const text = body[mode]
    return typeof text === 'string' && text.trim() ? [describe(mode, line, text.trim().split('\n')[0].slice(0, 200), dict, 'live')] : []
  })
}
