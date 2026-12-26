import { analyzeLyrics, SENSORY, STOP } from './analyze.js'
import { cleanWord, RHYME_ORDER, type Dict, type RhymeType } from './words.js'

/**
 * Lyric inspiration from other artists: the server (api/inspiration.ts) finds songs with Firecrawl
 * and reads their lyrics, and this file turns them into a study of themes, images, point of view,
 * rhyme habits and song shape. Only the study ever leaves the server: never the lyrics themselves,
 * so the app can't be used to copy anyone's words.
 */

// ---- What someone asks for ----

export interface InspirationAsk {
  artists: string[]
  album?: string
  songs: string[]
}

export const INSPIRATION_REQUEST = /\b(lyric(al)?|song|writing) inspiration\b|\binspir\w* (from|by)\b|\b(themes?|imagery|lyrics?|topics?) (from|of|in|like) (the )?(album|songs?|artists?)\b|\b(study|analy[sz]e|break down) (the )?(lyrics|songs|album|themes)\b|\bwrite like\b|\blyrics (from|by|like)\b/

const tidy = (text: string) => text.replace(/^["“'‘]|["”'’]$/g, '').replace(/[?.!]+$/, '').trim()

/** Splits "A, B and C" into names, keeping quoted titles together. */
export function splitNames(text: string): string[] {
  const quoted = [...text.matchAll(/["“]([^"”]+)["”]/g)].map((match) => match[1].trim())
  if (quoted.length) return quoted
  return text.split(/\s*(?:,|&|\+|\/|\band\b|\bplus\b)\s*/i).map(tidy).filter((name) => name.length > 1)
}

/** Reads an ask like "inspiration from Joy Division's Closer album" or "themes from Disorder and Atrocity Exhibition by Joy Division". */
export function parseInspirationAsk(text: string): InspirationAsk | undefined {
  const source = text.trim()
  const after = [/inspir\w*\s+(?:from|by)\s+(.+)$/i, /write like\s+(.+)$/i, /(?:themes?|imagery|topics?|lyrics?)\s+(?:from|of|in|by|like)\s+(.+)$/i, /(?:study|analy[sz]e|break down)\s+(?:the\s+)?(?:themes?|lyrics|songs)?\s*(?:of|from|in|by)?\s*(.+)$/i]
    .map((pattern) => source.match(pattern)).find(Boolean)
  let rest = (after?.[1] ?? '').replace(/[?.!]+$/, '').replace(/^(?:the\s+)?(?:lyrics|songs)\s+(?:of|from|by)\s+/i, '').replace(/^(?:the\s+)?(?:artists?|bands?|singers?)\s+/i, '').trim()
  if (!rest) return undefined
  rest = rest.replace(/\s+(?:for|to help|so i can|to write|and give|and get)\b.*$/i, '')
  // "the album X by Y", "album X by Y", "Y's album X", "Y's X album", "X album by Y"
  let match = rest.match(/^(?:the\s+)?album\s+(.+?)\s+by\s+(.+)$/i) ?? rest.match(/^(.+?)\s+album\s+by\s+(.+)$/i)
  if (match) return { artists: splitNames(match[2]), album: tidy(match[1]), songs: [] }
  match = rest.match(/^(.+?)['’]s\s+(?:album\s+)?(.+?)(?:\s+album|\s+record|\s+lp)?$/i)
  if (match && /album|record|\blp\b/i.test(rest)) return { artists: splitNames(match[1]), album: tidy(match[2]), songs: [] }
  match = rest.match(/^(?:the\s+)?songs?\s+(.+?)\s+by\s+(.+)$/i) ?? rest.match(/^(.+?)\s+by\s+(.+)$/i)
  if (match) return { artists: splitNames(match[2]), songs: splitNames(match[1]) }
  return { artists: splitNames(rest), songs: [] }
}

// ---- Pulling lyrics out of a scraped page ----

const LINK = /!?\[([^\]]*)\]\([^)]*\)/g
const HEADER = /^\[([^\]]{2,40})\]$/

/** The lyrics on a page as markdown: the longest run of short, lyric-like lines (with [Verse] headers kept). */
export function extractLyrics(markdown: string): string {
  const rows = markdown.split('\n').map((raw) => {
    const line = raw.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(LINK, '$1').replace(/[*_`>]+/g, '').replace(/\\/g, '').trim()
    if (!line) return { kind: 'blank' as const, line }
    if (HEADER.test(line)) return { kind: 'header' as const, line }
    const words = line.split(/\s+/).length
    const lyric = line.length <= 90 && words <= 16 && !/https?:|www\.|©|cookie|sign up|log ?in|subscribe|embed|translations?|contributors?|\blyrics\b/i.test(line) && !/^(#|\||-{2,}|\d+\.\s|[-+•]\s)/.test(line) && /[a-zà-ÿ]/i.test(line)
    return { kind: lyric ? ('lyric' as const) : ('other' as const), line }
  })
  let best: string[] = []
  let bestCount = 0
  let run: string[] = []
  let count = 0
  let blanks = 0
  const close = () => { if (count > bestCount) { best = run; bestCount = count } run = []; count = 0; blanks = 0 }
  for (const row of rows) {
    if (row.kind === 'other') { close(); continue }
    if (row.kind === 'blank') { if (run.length && ++blanks > 2) close(); else if (run.length) run.push(''); continue }
    blanks = 0
    run.push(row.line)
    if (row.kind === 'lyric') count += 1
  }
  close()
  return bestCount >= 6 ? best.join('\n').replace(/\n{3,}/g, '\n\n').trim() : ''
}

/** "Joy Division – Disorder Lyrics | Genius Lyrics" → "Disorder". */
export function songTitle(pageTitle: string, artist?: string): string {
  let title = pageTitle.split(/\s+[|·•]\s+/)[0].replace(/\s*(?:\(|\[)?\s*(?:official\s+)?lyrics?\s*(?:\)|\])?\s*$/i, '').replace(/\s+lyrics\b.*$/i, '').trim()
  if (artist) {
    const escaped = artist.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    title = title.replace(new RegExp(`^${escaped}\\s*[-–—:]\\s*`, 'i'), '').replace(new RegExp(`\\s*[-–—]\\s*${escaped}$`, 'i'), '').replace(new RegExp(`\\s+by\\s+${escaped}$`, 'i'), '')
  }
  return title.replace(/^["“]|["”]$/g, '').trim() || pageTitle
}

// ---- The study ----

/** Broad song themes and the words that point to them (English and Spanish). */
export const THEMES: { id: string; label: string; words: RegExp }[] = [
  { id: 'love-lost', label: 'Love and heartbreak', words: /\b(love|loved|lover|heart|goodbye|miss|missing|kiss|tears?|cry|crying|leave|leaving|left|gone|ex|amor|corazón|corazon|beso|lágrimas|adiós|extraño)\b/g },
  { id: 'desire', label: 'Desire and the body', words: /\b(want|need|touch|body|skin|lips|bed|taste|hips|sweat|cuerpo|piel|labios|deseo|ganas|perreo|bellaca?)\b/g },
  { id: 'death', label: 'Death and decay', words: /\b(dead|die|dying|death|grave|ghosts?|funeral|bones?|blood|rot|corpse|coffin|tomb|muerte|muerto|sangre)\b/g },
  { id: 'isolation', label: 'Isolation', words: /\b(alone|lonely|empty|nobody|silence|silent|walls?|room|isolation|distance|soledad|solo|sola|vacío)\b/g },
  { id: 'rage', label: 'Rage and rebellion', words: /\b(fight|hate|war|scream|kill|riot|system|rage|enemy|fist|burn|destroy|revolution|guerra|odio|fuego)\b/g },
  { id: 'night-city', label: 'Night, cities and escape', words: /\b(city|streets?|night|tonight|lights?|drive|driving|car|run|running|away|road|highway|train|neon|noche|calle|ciudad)\b/g },
  { id: 'despair', label: 'Despair and numbness', words: /\b(dark|darkness|fall|falling|lost|cold|numb|shadows?|nothing|fear|afraid|pain|broken|sick|tired|hollow|oscuro|miedo|dolor)\b/g },
  { id: 'hope', label: 'Hope and freedom', words: /\b(light|rise|free|freedom|sun|sunrise|dreams?|hope|morning|believe|fly|alive|wings|libre|sueño|sol|luz)\b/g },
  { id: 'faith', label: 'Faith, sin and the devil', words: /\b(god|heaven|hell|pray|prayer|angels?|devil|sin|sins|soul|holy|church|cross|jesus|dios|cielo|infierno|pecado|alma)\b/g },
  { id: 'time', label: 'Time and memory', words: /\b(time|remember|yesterday|years?|forget|forgot|past|memory|memories|old|young|again|forever|tiempo|recuerdo|ayer|nunca)\b/g },
  { id: 'party', label: 'Party and the dance floor', words: /\b(dance|dancing|party|club|move|drink|drunk|floor|dj|bass|baila|bailar|fiesta|discoteca|beber|gata|mami|papi)\b/g },
]

export interface SongStudy {
  artist: string
  title: string
  url: string
  lines: number
  sections: number
  /** Rhyme scheme per section, like "ABAB · AA". */
  scheme: string
  syllablesPerLine: number
  themes: string[]
  repeatedLines: number
}

export interface InspirationStudy {
  ask: InspirationAsk
  songs: SongStudy[]
  /** Titles that were asked for but couldn't be found or read. */
  missing: string[]
  themes: { label: string; share: number }[]
  images: string[]
  words: string[]
  /** Share of lines sung as "I", to "you", as "we", about "they/he/she". */
  pov: { i: number; you: number; we: number; they: number }
  rhymeMix: Partial<Record<RhymeType, number>>
  /** Share of rhyming lines among all lines. */
  rhymeDensity: number
  syllablesPerLine: number
  linesPerSection: number
  /** Share of songs with a line repeated (a hook). */
  hookShare: number
  /** 0–1: concrete images versus abstract feeling words. */
  imagery: number
  prompts: string[]
}

const POV = { i: /\b(i|i'm|i've|i'll|me|my|mine|myself|yo|mi|me)\b/, you: /\b(you|you're|your|yours|tú|tu|te|ti)\b/, we: /\b(we|we're|us|our|nosotros)\b/, they: /\b(they|them|their|he|she|him|her|ellos|ella|él)\b/ }

const top = (counts: Map<string, number>, limit: number) => [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([word]) => word)
const percent = (value: number) => Math.round(value * 100)

/** Studies songs' lyrics (never returned) and returns what they have in common. */
export function studySongs(songs: { artist: string; title: string; url: string; lyrics: string }[], options: { ask: InspirationAsk; missing?: string[]; dict?: Dict }): InspirationStudy {
  const studies: SongStudy[] = []
  const themeHits = new Map<string, number>()
  const images = new Map<string, number>()
  const words = new Map<string, number>()
  const pov = { i: 0, you: 0, we: 0, they: 0 }
  const rhymeMix = new Map<RhymeType, number>()
  let lineCount = 0
  let rhymed = 0
  let syllableTotal = 0
  let sectionCount = 0
  let hooks = 0
  let imagerySum = 0
  for (const song of songs) {
    const report = analyzeLyrics(song.lyrics, { bpm: 100, dict: options.dict })
    if (!report.lines.length) continue
    const lower = song.lyrics.toLowerCase()
    const songThemes = THEMES.map((theme) => ({ label: theme.label, hits: (lower.match(theme.words) ?? []).length })).filter((theme) => theme.hits >= 2).sort((a, b) => b.hits - a.hits)
    for (const theme of songThemes) themeHits.set(theme.label, (themeHits.get(theme.label) ?? 0) + theme.hits)
    for (const match of lower.match(new RegExp(SENSORY.source, 'g')) ?? []) images.set(match, (images.get(match) ?? 0) + 1)
    for (const word of lower.split(/\s+/).map(cleanWord)) {
      if (word && word.length > 3 && !STOP.has(word)) words.set(word, (words.get(word) ?? 0) + 1)
    }
    for (const line of report.lines) {
      const text = line.text.toLowerCase()
      for (const key of Object.keys(POV) as (keyof typeof POV)[]) if (POV[key].test(text)) pov[key] += 1
      if (line.rhyme) rhymed += 1
      if (line.rhymeType) rhymeMix.set(line.rhymeType, (rhymeMix.get(line.rhymeType) ?? 0) + 1)
      syllableTotal += line.syllables
    }
    lineCount += report.lines.length
    sectionCount += report.sections.length
    if (report.repeatedLines.length) hooks += 1
    imagerySum += report.imagery
    studies.push({
      artist: song.artist,
      title: song.title,
      url: song.url,
      lines: report.lines.length,
      sections: report.sections.length,
      scheme: report.sections.slice(0, 4).map((section) => section.scheme).join(' · '),
      syllablesPerLine: Math.round((report.lines.reduce((sum, line) => sum + line.syllables, 0) / report.lines.length) * 10) / 10,
      themes: songThemes.slice(0, 3).map((theme) => theme.label),
      repeatedLines: report.repeatedLines.length,
    })
  }
  const lines = Math.max(1, lineCount)
  const typed = [...rhymeMix.values()].reduce((a, b) => a + b, 0) || 1
  const themeTotal = [...themeHits.values()].reduce((a, b) => a + b, 0) || 1
  const study: InspirationStudy = {
    ask: options.ask,
    songs: studies,
    missing: options.missing ?? [],
    themes: [...themeHits.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([label, hits]) => ({ label, share: hits / themeTotal })),
    images: top(images, 12),
    words: top(words, 12),
    pov: { i: pov.i / lines, you: pov.you / lines, we: pov.we / lines, they: pov.they / lines },
    rhymeMix: Object.fromEntries(RHYME_ORDER.filter((type) => rhymeMix.has(type)).map((type) => [type, rhymeMix.get(type)! / typed])),
    rhymeDensity: rhymed / lines,
    syllablesPerLine: Math.round((syllableTotal / lines) * 10) / 10,
    linesPerSection: Math.round((lineCount / Math.max(1, sectionCount)) * 10) / 10,
    hookShare: studies.length ? hooks / studies.length : 0,
    imagery: studies.length ? imagerySum / studies.length : 0,
    prompts: [],
  }
  study.prompts = writingPrompts(study)
  return study
}

/** Writing prompts that borrow the approach, never the words. */
export function writingPrompts(study: InspirationStudy): string[] {
  if (!study.songs.length) return []
  const prompts: string[] = []
  const [first, second] = study.themes
  const images = study.images.slice(0, 4)
  if (first) prompts.push(`Write a verse about ${first.label.toLowerCase()}${second ? ` that turns into ${second.label.toLowerCase()} by the chorus` : ''}, set in one real place from your own life.`)
  if (images.length >= 2) prompts.push(`Their songs keep coming back to things like ${images.join(', ')}. Pick two objects from your own room instead and build a chorus around them.`)
  const { i, you, we } = study.pov
  if (you > i && you > we) prompts.push('They mostly sing to someone ("you"). Write your next verse as a message to one person who will never hear it.')
  else if (we > 0.2) prompts.push('They lean on "we", which makes a crowd sing along. Try a chorus that starts with "we".')
  else prompts.push('They mostly sing as "I". Try the opposite: tell your story about "she" or "he", like a scene in a film.')
  const open = (study.rhymeMix.assonance ?? 0) + (study.rhymeMix.consonance ?? 0) + (study.rhymeMix.additive ?? 0)
  if (open > (study.rhymeMix.perfect ?? 0)) prompts.push('Most of their rhymes are open (assonance and near rhymes), so nothing sounds forced. Rhyme your verse loosely and save one perfect rhyme for the last chorus line.')
  else if (study.rhymeDensity > 0) prompts.push('They rhyme tightly with perfect rhymes. Write a chorus where every line ends on a settled rhyme, then break the pattern once in the bridge.')
  prompts.push(`Their lines run about ${Math.round(study.syllablesPerLine)} syllables, about ${Math.round(study.linesPerSection)} lines a section${study.hookShare >= 0.5 ? ', with a repeated hook in most songs' : ''}. Match that shape with your own words.`)
  return prompts
}

/** A short spoken summary of a study, for Fret. */
export function studySummary(study: InspirationStudy): { text: string; list: string[] } {
  const who = study.ask.album ? `${study.ask.artists.join(' & ')}'s ${study.ask.album}` : study.ask.artists.join(', ')
  if (!study.songs.length) return { text: `I couldn't read any lyrics for ${who}. Try another spelling, or name a few songs.`, list: [] }
  const list = [
    `Themes: ${study.themes.map((theme) => `${theme.label} (${percent(theme.share)}%)`).join(', ') || 'mixed'}`,
    `Images they use: ${study.images.slice(0, 8).join(', ') || 'mostly feelings, few concrete things'}`,
    `Point of view: "I" in ${percent(study.pov.i)}% of lines, "you" in ${percent(study.pov.you)}%, "we" in ${percent(study.pov.we)}%`,
    `Rhyme: ${percent(study.rhymeDensity)}% of lines rhyme; ${Object.entries(study.rhymeMix).map(([type, share]) => `${type} ${percent(share)}%`).join(', ') || 'mostly unrhymed'}`,
    `Shape: ~${study.syllablesPerLine} syllables a line, ~${study.linesPerSection} lines a section, hooks in ${percent(study.hookShare)}% of songs`,
  ]
  return { text: `📚 I read ${study.songs.length} song${study.songs.length === 1 ? '' : 's'} from ${who} and studied the writing, not the words. Here's what they do:`, list }
}

// ---- Browser side ----

const ENDPOINT = '/api/inspiration'

/** True when the server has a Firecrawl key. */
export async function probeInspiration(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher(ENDPOINT, { headers: { accept: 'application/json' } })
    return response.ok && ((await response.json()) as { configured?: boolean }).configured === true
  } catch {
    return false
  }
}

export async function fetchInspiration(ask: InspirationAsk, fetcher: typeof fetch = fetch): Promise<InspirationStudy> {
  const response = await fetcher(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ask) })
  const body = (await response.json().catch(() => ({}))) as InspirationStudy & { error?: string }
  if (response.status === 503 || body.error === 'not_configured') throw new Error('Lyric inspiration needs a Firecrawl key (FIRECRAWL_API_KEY) on the server.')
  if (!response.ok) throw new Error(body.error ?? `The lookup answered ${response.status}`)
  return body
}
