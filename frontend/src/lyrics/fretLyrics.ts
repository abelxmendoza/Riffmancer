import type { MessageAction } from '../assistant/fretChat'
import { looksLikeLyrics } from '../assistant/attachments'
import { getGenre } from '../beatmaker/genres'
import { seededRandom } from '../song/random'
import { checkSectionLyrics, lyricLines } from '../song/songLyrics'
import { sectionName, type SongSpec, type SongStory } from '../song/spec'
import { sectionJob, storyIsSet, storyLine } from '../song/story'
import { findFeeling, metaphors } from './brainstorm'
import { parseLyricsAsk } from './bus'
import { findHooks } from './hookFinder'
import { IMAGE_BANKS, imageBankFor, imagePrompts } from './images'
import { doctorLine, type DoctorMode, type Rewrite } from './lineDoctor'
import { findSection, lineAt, nextEmptySection, saveToSection } from './sheet'
import { RHYME_ORDER, RHYME_TYPES, rhymesByType, rhymeType, type Dict } from './words'

/**
 * Fret's lyric brain: every lyric ask in the chat (write a verse, rhymes, fix a line, find the hook,
 * the story, check my lyrics, save this) answered right there, with buttons that put the words on
 * the lyric sheet. Pure: the chat runs the live AI calls it asks for and applies the buttons.
 */

export type LyricIntent =
  | { kind: 'sheet' }
  | { kind: 'save'; section?: string; text: string }
  | { kind: 'paste'; text: string }
  | { kind: 'write'; section?: string; topic: string }
  | { kind: 'doctor'; line?: string; where?: { section: string; number: number }; modes: DoctorMode[]; whole?: boolean }
  | { kind: 'hook' }
  | { kind: 'story'; story?: SongStory }
  | { kind: 'check'; section?: string }
  | { kind: 'rhymes'; word: string }
  | { kind: 'pair'; a: string; b: string }
  | { kind: 'rhymeTypes' }
  | { kind: 'images'; feeling?: string }
  /** Belongs to the Studio (karaoke, singing along, studying an artist). */
  | { kind: 'studio' }
  | { kind: 'coach'; question: string }

export interface LyricReply {
  text: string
  list?: string[]
  lyrics?: string[]
  actions?: MessageAction[]
  /** A change to the song to apply now (story, saved lines). */
  change?: { song: SongSpec; note: string }
  /** Go to the lyric sheet. */
  open?: boolean
}

const SECTION_WORD = /\b(verse|chorus|hook|bridge|pre-?chorus|intro|outro|build|breakdown|drop)( \d)?\b/
const DOCTOR_WORDS: Record<DoctorMode, RegExp> = {
  darker: /\b(darker|dark|grimmer|bleaker|heavier)\b/,
  plainer: /\b(plainer|plain|simpler|simple|cleaner|clearer|less cheesy|shorter|tighter|tighten|shorten)\b/,
  stranger: /\b(stranger|weirder|strange|weird|odder|more original|fresher|surreal)\b/,
}
const QUOTED = /["“”']([^"“”]{3,140})["“”']/

/** Does this message belong to the lyric brain? */
export function isLyricAsk(text: string): boolean {
  const lower = text.toLowerCase()
  if (/\b(lyrics?|lyric sheet|rhym\w*|syllables?|prosody|stresses|metaphors?|similes?|imagery|songwrit\w*|karaoke|sing along)\b/.test(lower)) return true
  if (/\b(write|draft|pen)\b.*\b(verse|chorus|hook|bridge|bars|lines|words)\b/.test(lower)) return true
  if (/\b(find|pick|what'?s|which is)\b.*\bhook\b/.test(lower)) return true
  if (/\bstory\b/.test(lower) && !/\bstory ?mode\b/.test(lower)) return true
  if (/^(save|add|put|paste)\b.*\b(to|in|into)\b/.test(lower) && /[:\n]/.test(text) && SECTION_WORD.test(lower)) return true
  if (QUOTED.test(text) && (/\b(rewrite|fix|improve|punch up|line)\b/.test(lower) || Object.values(DOCTOR_WORDS).some((words) => words.test(lower)))) return true
  if (/\b(fix|rewrite|improve)\b.*\bline \d/.test(lower)) return true
  if (/\bcheck\b.*\b(verse|chorus|bridge|my lines|my words)\b/.test(lower)) return true
  return looksLikeLyrics(text)
}

const modesIn = (lower: string): DoctorMode[] => (Object.keys(DOCTOR_WORDS) as DoctorMode[]).filter((mode) => DOCTOR_WORDS[mode].test(lower))

/** "I'm a night nurse singing to my ex, and by the end I stop waiting" or "story: a | b | c". */
export function parseStory(text: string): SongStory | undefined {
  const body = text.replace(/^.*?\bstory\b\s*(is)?\s*[:\-–]?\s*/i, '').trim()
  const parts = body.split(/\s*[|/]\s*/)
  if (parts.length === 3 && parts.every(Boolean)) return { speaker: parts[0], listener: parts[1], turn: parts[2] }
  const match = body.match(/^(?:i'?m|i am|it'?s|the singer is|a song from)\s+(.+?)\s+(?:singing |talking |speaking |writing )?to\s+(.+?)(?:\s*(?:[,;.]|\band\b)\s*(?:and\s+)?(?:by the end,?|in the end,?|the turn is|until|then|till)\s*(.+))?$/i)
  if (!match) return undefined
  return { speaker: match[1].trim(), listener: match[2].trim().replace(/[,.]$/, ''), turn: (match[3] ?? '').trim().replace(/\.$/, '') }
}

export function parseLyricIntent(text: string): LyricIntent {
  const lower = text.toLowerCase().trim()
  if (/\b(karaoke|sing along|lyrics on screen|follow the lyrics)\b/.test(lower)) return { kind: 'studio' }
  const ask = parseLyricsAsk(text)
  if (ask.kind === 'inspire') return { kind: 'studio' }
  if (/\b(lyric sheet|lyrics? (doc|page|sheet)|finali[sz]e|export (my |the )?lyrics|download (my |the )?lyrics|print (my |the )?lyrics)\b|^(open|show)( me)? (my |the )?(lyrics|words)\b/.test(lower)) return { kind: 'sheet' }

  const save = text.match(/^(?:save|add|put|paste)\b(.*?)\b(?:to|in|into)\s+(?:the\s+)?([a-z-]+(?: \d)?)\s*[:\n-]\s*([\s\S]+)$/i)
  if (save && SECTION_WORD.test(save[2].toLowerCase())) return { kind: 'save', section: save[2], text: save[3].trim() }

  const quoted = text.match(QUOTED)?.[1]
  const numbered = lower.match(/\bline (\d+)\s*(?:of|in|from)?\s*(?:the\s+)?([a-z-]+(?: \d)?)/)
  const modes = modesIn(lower)
  const doctorAsk = /\b(rewrite|fix|improve|punch up|redo)\b/.test(lower) || modes.length > 0
  if (doctorAsk && (quoted || numbered)) {
    return { kind: 'doctor', line: quoted, where: !quoted && numbered ? { section: numbered[2], number: Number(numbered[1]) } : undefined, modes: modes.length ? modes : ['darker', 'plainer', 'stranger'] }
  }
  if (doctorAsk && /\b(the |my )?(lyrics|words)\b/.test(lower) && modes.length) return { kind: 'doctor', modes, whole: true }

  if (/\b(find|pick|what'?s|which is|where'?s)\b.*\bhook\b/.test(lower) && !/\bwrite\b/.test(lower)) return { kind: 'hook' }
  if (/\bstory\b/.test(lower)) return { kind: 'story', story: parseStory(text) }
  if (/\bcheck\b|\bhow (are|is) (my|the)\b|\bstress|\bsyllables?\b|\bprosody\b|\bdo(es)? (my|the) (lines|lyrics|words) (fit|work)/.test(lower) && !/\brhyme with\b/.test(lower)) {
    const named = lower.match(SECTION_WORD)
    return { kind: 'check', section: named ? named[0] : undefined }
  }
  if (ask.kind === 'pair') return { kind: 'pair', a: ask.a, b: ask.b }
  if (ask.kind === 'rhymeTypes') return { kind: 'rhymeTypes' }
  if (ask.kind === 'rhymes') return { kind: 'rhymes', word: ask.word }
  if (ask.kind === 'metaphor') return { kind: 'images', feeling: ask.feeling }
  if (/\b(images?|imagery|ideas|prompts?)\b/.test(lower) && !/\bwrite\b/.test(lower)) return { kind: 'images' }

  const write = lower.match(/\b(?:write|draft|pen|give me|make|start)\b(.*)$/)
  if (write && /\b(verse|chorus|hook|bridge|bars|lines|lyrics|words|song)\b/.test(write[1])) {
    const named = write[1].match(SECTION_WORD)
    const topic = (write[1].match(/\b(?:about|on|for)\s+(?!the beat|this beat|my song)(.+)$/)?.[1] ?? '').replace(/[.!?]+$/, '').trim()
    return { kind: 'write', section: named ? named[0] : undefined, topic }
  }
  if (looksLikeLyrics(text) && !/\?\s*$/.test(text.trim())) return { kind: 'paste', text: text.trim() }
  return { kind: 'coach', question: text.trim() }
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "hum" → "hums", "drift" → "drifts", "crush" → "crushes". */
const thirdPerson = (verb: string) => (/(s|sh|ch|x|z)$/.test(verb) ? `${verb}es` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ies` : `${verb}s`)

/** How many lines a section wants (one per two bars, 2 to 8) and roughly how many syllables each. */
export function lineTarget(song: SongSpec, index: number): { lines: number; syllables: number } {
  const bars = song.sections[index]?.bars ?? 8
  const lines = Math.max(2, Math.min(8, Math.round(bars / 2)))
  const beats = (bars * 4) / lines
  return { lines, syllables: Math.round(Math.min(beats * 1.5, 12)) }
}

/**
 * Rough starter lines from the genre's image bank, two pairs that rhyme where the dictionary
 * knows a rhyme. Made to be rewritten, and labelled that way in the reply.
 */
export function draftLines(song: SongSpec, index: number, topic: string, dict: Dict | undefined, seed: number): string[] {
  const bank = imageBankFor(song.genreId)
  const random = seededRandom(seed + index * 31)
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length) % list.length]
  // Rhyme partners come from the image banks' own words, so no names or odd dictionary words.
  const pool = [...new Set(Object.values(IMAGE_BANKS).flatMap((other) => other.nouns))]
  const rhymeFor = (word: string) => {
    if (!dict) return undefined
    const partners = pool.filter((other) => other !== word && !other.endsWith(word) && !word.endsWith(other))
    for (const wanted of ['perfect', 'family'] as const) {
      const found = partners.filter((other) => rhymeType(word, other, dict) === wanted)
      if (found.length) return found[Math.floor(random() * found.length) % found.length]
    }
    return undefined
  }
  const { lines } = lineTarget(song, index)
  const subject = topic || pick(['you', 'this town', 'the night', 'the last call'])
  const out: string[] = []
  const used = new Set<string>()
  for (let pair = 0; out.length < lines; pair += 1) {
    let end = pick(bank.nouns)
    let rhyme = rhymeFor(end)
    for (let tries = 0; (!rhyme || used.has(end) || used.has(rhyme)) && tries < 20; tries += 1) { end = pick(bank.nouns); rhyme = rhymeFor(end) }
    used.add(end)
    if (rhyme) used.add(rhyme)
    const place = pick(bank.places)
    let subjectNoun = pick(bank.nouns)
    for (let tries = 0; (subjectNoun === end || subjectNoun === rhyme) && tries < 6; tries += 1) subjectNoun = pick(bank.nouns)
    const first = pair % 2 === 0
      ? `${cap(place)}, the ${subjectNoun} ${thirdPerson(pick(bank.verbs))} like the ${end}`
      : `I ${pick(bank.verbs)} with ${subject} under the ${end}`
    const second = first.startsWith('I ')
      ? `and nothing ${thirdPerson(pick(bank.verbs))} in ${place} but ${rhyme ?? pick(bank.nouns)}`
      : `nobody talks about ${subject} but the ${rhyme ?? pick(bank.nouns)}`
    out.push(first, second)
  }
  return out.slice(0, lines)
}

/** The ask sent to the live coach to write a section. */
export function writePrompt(song: SongSpec, index: number, topic: string): string {
  const { lines, syllables } = lineTarget(song, index)
  const genre = getGenre(song.genreId).name
  const story = storyIsSet(song.story) ? ` The story: ${storyLine(song.story)}.` : ''
  const job = sectionJob(song, index)
  return `Write the ${sectionName(song, index)} of a ${genre} song at ${song.bpm} BPM: ${lines} lines, about ${syllables} syllables each, concrete images, no clichés.${topic ? ` It's about ${topic}.` : ''}${story}${job ? ` This section's job: ${job}` : ''} Keep it consistent with the lyrics already written. Reply with only the lines, one per line.`
}

/** Lines out of a live answer: no numbering, bullets, quotes or headings. */
export function linesFrom(answer: string, max = 8): string[] {
  return answer.split('\n')
    .map((line) => line.trim().replace(/^(?:(?:\d+[.)]|[-*•])\s*)+/, '').replace(/^["“]|["”]$/g, '').trim())
    .filter((line) => line && !/^\[.*\]$/.test(line) && !/^(verse|chorus|bridge|hook)\b.*:$/i.test(line) && !/^(here|sure|okay)\b/i.test(line))
    .slice(0, max)
}

function sectionFor(song: SongSpec, named: string | undefined, fallbackKind?: string): number {
  return (named !== undefined ? findSection(song, named) : undefined) ?? nextEmptySection(song, fallbackKind)
}

/** Buttons to save lines: the section asked for, plus the next empty one if different. */
function saveActions(song: SongSpec, index: number, text: string): MessageAction[] {
  const name = sectionName(song, index)
  const hasWords = Boolean(song.sections[index]?.lyrics?.trim())
  const actions: MessageAction[] = [{ kind: 'save', label: hasWords ? `Add to ${name}` : `Save to ${name}`, section: name, text }]
  if (hasWords) actions.push({ kind: 'save', label: `Replace ${name}`, section: name, text, replace: true })
  const other = nextEmptySection(song)
  if (other !== index && other >= 0) actions.push({ kind: 'save', label: `Save to ${sectionName(song, other)}`, section: sectionName(song, other), text })
  return actions
}

/** Rewrites as a reply: each with a button to use it. */
export function doctorReply(song: SongSpec | undefined, line: string, rewrites: Rewrite[], modes: DoctorMode[]): LyricReply {
  const shown = rewrites.filter((rewrite) => modes.includes(rewrite.mode))
  const usable = shown.filter((rewrite) => !rewrite.unchanged)
  if (!usable.length) return { text: `I couldn't find a word in "${line}" to swap that way. Ask for another kind (darker, plainer, stranger), or I can do much more once the live AI key is on.` }
  const onSheet = Boolean(song?.sections.some((section) => lyricLines(section.lyrics).some((other) => other.toLowerCase() === line.toLowerCase())))
  const actions: MessageAction[] = usable.map((rewrite) => (onSheet
    ? { kind: 'replaceLine', label: `Use ${rewrite.mode}`, from: line, to: rewrite.text }
    : song ? { kind: 'save', label: `Save ${rewrite.mode}`, section: sectionName(song, nextEmptySection(song)), text: rewrite.text } : { kind: 'ask', label: `Again, ${rewrite.mode}`, text: `make "${rewrite.text}" ${rewrite.mode}` }))
  const offline = usable.every((rewrite) => rewrite.source === 'offline')
  return {
    text: `🩺 "${line}", ${usable.length === 1 ? 'one way' : `${usable.length} ways`}:${offline ? ' (word swaps for now. With the live AI key I rewrite the whole line.)' : ''}`,
    lyrics: usable.map((rewrite) => `${cap(rewrite.mode)}: ${rewrite.text}  (${rewrite.syllables} syll${rewrite.keepsRhyme ? '' : ', rhyme moved'})`),
    actions,
  }
}

/** The reply for an intent that needs no live AI (the chat calls the coach for write/doctor/coach when it's on). */
export function lyricReply(intent: LyricIntent, song: SongSpec | undefined, dict: Dict | undefined, seed = 1): LyricReply {
  const needSong = (): LyricReply => ({ text: '✍️ Make a song first (Create, or just ask me for one), and I\'ll write straight into its lyric sheet: verses, the chorus, the hook, all of it.' })
  switch (intent.kind) {
    case 'sheet':
      return song ? { text: `📄 Opening the lyric sheet for "${song.title}". Edit anything there, then finalize it to download a Word doc or a text file.`, open: true } : needSong()
    case 'studio':
      return { text: '' }
    case 'save': {
      if (!song) return needSong()
      const index = findSection(song, intent.section ?? '') ?? nextEmptySection(song)
      return { text: `📄 Saved to ${sectionName(song, index)} on the lyric sheet.`, actions: [{ kind: 'sheet', label: 'Open the sheet' }], change: { song: saveToSection(song, index, intent.text), note: `lyrics for ${sectionName(song, index)}` } }
    }
    case 'paste': {
      if (!song) return { text: 'Nice. Make a song first and I\'ll keep these on its lyric sheet.' }
      const lines = intent.text.split('\n').filter((line) => line.trim()).length
      return { text: `📝 ${lines} lines. Where do they go?`, actions: [...saveActions(song, nextEmptySection(song), intent.text), { kind: 'ask', label: 'Check them first', text: `check these lines:\n${intent.text}` }] }
    }
    case 'write': {
      if (!song) return needSong()
      const index = sectionFor(song, intent.section, intent.section ? undefined : 'verse')
      const lines = draftLines(song, index, intent.topic, dict, seed)
      const bank = imageBankFor(song.genreId)
      return {
        text: `✍️ Rough starter lines for ${sectionName(song, index)} from the "${bank.label}" images. Rewrite them in your own words, or ask me to fix any line. With the live AI key on, I write the real thing.`,
        lyrics: lines,
        actions: [...saveActions(song, index, lines.join('\n')), { kind: 'ask', label: 'Different lines', text: `write the ${sectionName(song, index).toLowerCase()}${intent.topic ? ` about ${intent.topic}` : ''} again` }],
      }
    }
    case 'doctor': {
      if (intent.whole) {
        if (!song) return needSong()
        const lines = song.sections.flatMap((section) => lyricLines(section.lyrics).filter(Boolean))
        if (!lines.length) return { text: 'There are no lyrics on the sheet yet. Ask me to write a verse, or paste yours in.' }
        const swaps = lines.map((line) => ({ line, rewrite: doctorLine(line, { dict, genreId: song.genreId, seed }).find((rewrite) => intent.modes.includes(rewrite.mode) && !rewrite.unchanged) })).filter((item) => item.rewrite)
        if (!swaps.length) return { text: 'I couldn\'t find words to swap that way. Quote one line and I\'ll try it three ways.' }
        return {
          text: `🩺 ${swaps.length} line${swaps.length === 1 ? '' : 's'} I can make ${intent.modes.join(' and ')}. Use the ones you like:`,
          lyrics: swaps.slice(0, 8).map((item) => `${item.line} → ${item.rewrite!.text}`),
          actions: swaps.slice(0, 6).map((item) => ({ kind: 'replaceLine', label: `Use: ${item.rewrite!.text.slice(0, 28)}${item.rewrite!.text.length > 28 ? '…' : ''}`, from: item.line, to: item.rewrite!.text })),
        }
      }
      const line = intent.line ?? (song && intent.where ? (() => { const index = findSection(song, intent.where.section); return index === undefined ? undefined : lineAt(song, index, intent.where.number) })() : undefined)
      if (!line) return { text: intent.where ? `I couldn't find line ${intent.where.number} of ${intent.where.section}. Quote the line instead, like: make "the streetlights hum" darker.` : 'Which line? Put it in quotes, like: make "I miss you every night" stranger.' }
      return doctorReply(song, line, doctorLine(line, { dict, genreId: song?.genreId, seed }), intent.modes)
    }
    case 'hook': {
      if (!song) return needSong()
      const hooks = findHooks(song.sections.map((section, index) => ({ name: sectionName(song, index), lyrics: section.lyrics })), dict, 3)
      if (!hooks.length) return { text: 'I need some lyrics on the sheet to find a hook in. Write a verse first, or paste yours here.' }
      return {
        text: '🎣 The phrases most likely to stick:',
        list: hooks.map((hook) => `"${hook.phrase}" (${hook.from}): ${hook.why.slice(0, 2).join(', ')}`),
        actions: hooks.map((hook) => ({ kind: 'hook', label: `Open the chorus with "${hook.phrase}"`, phrase: hook.phrase })),
      }
    }
    case 'story': {
      if (!song) return needSong()
      if (intent.story) {
        const next = { ...song, story: intent.story }
        const jobs = song.sections.map((_, index) => ({ name: sectionName(song, index), job: sectionJob(next, index) })).filter((item) => item.job)
        return { text: `🧭 Story set: ${storyLine(intent.story)}. Each section's job now:`, list: jobs.map((item) => `${item.name}: ${item.job}`), change: { song: next, note: 'story map' } }
      }
      if (storyIsSet(song.story)) {
        const jobs = song.sections.map((_, index) => ({ name: sectionName(song, index), job: sectionJob(song, index) })).filter((item) => item.job)
        return { text: `🧭 The story so far: ${storyLine(song.story)}. Change it with "story: who's singing | to whom | what changes".`, list: jobs.map((item) => `${item.name}: ${item.job}`) }
      }
      return { text: '🧭 Tell me the story in one line: who\'s singing, to whom, and what changes by the end. Like: story: I\'m a night-shift nurse singing to my ex, and by the end I stop waiting.', actions: [{ kind: 'ask', label: 'Use that example', text: 'story: I\'m a night-shift nurse singing to my ex, and by the end I stop waiting' }] }
    }
    case 'check': {
      if (!song) return needSong()
      const indexes = intent.section ? [findSection(song, intent.section)].filter((index): index is number => index !== undefined) : song.sections.map((_, index) => index)
      const notes: string[] = []
      for (const index of indexes) {
        const checks = checkSectionLyrics(song, index, dict).filter((check) => check.fit !== 'empty')
        if (!checks.length) continue
        const scheme = checks.map((check) => check.rhyme ?? '·').join('')
        const problems = checks.map((check, line) => (check.issues[0] ? `line ${line + 1}: ${check.issues[0]}` : '')).filter(Boolean)
        notes.push(`${sectionName(song, index)}: ${checks.length} ${checks.length === 1 ? 'line' : 'lines'}, rhymes ${scheme}, ${checks.filter((check) => check.fit === 'ok').length} fit the beat.${problems.length ? ` ${problems.slice(0, 2).join(' ')}` : ''}`)
      }
      if (!notes.length) return { text: intent.section ? `There are no words in ${intent.section} yet.` : 'There are no lyrics on the sheet yet. Ask me to write a verse, or paste yours here.' }
      return { text: '🔎 Here\'s how the words sit on the beat:', list: notes, actions: [{ kind: 'sheet', label: 'Open the sheet' }] }
    }
    case 'rhymes': {
      if (!dict) return { text: 'Loading the rhyme dictionary. Ask again in a second.' }
      const groups = rhymesByType(intent.word, dict, 10).filter((group) => group.words.length)
      if (!groups.length) return { text: `I don't know "${intent.word}" well enough to rhyme it. Try a simpler form of the word.` }
      return { text: `🔤 Rhymes for "${intent.word}", settled first:`, list: groups.map((group) => `${RHYME_TYPES[group.type].label}: ${group.words.slice(0, 10).join(', ')}`) }
    }
    case 'pair': {
      const type = rhymeType(intent.a, intent.b, dict)
      return { text: type ? `"${intent.a}" and "${intent.b}" are a ${RHYME_TYPES[type].label.toLowerCase()}. ${RHYME_TYPES[type].feel}` : `"${intent.a}" and "${intent.b}" don't rhyme by any of the five kinds I check.` }
    }
    case 'rhymeTypes':
      return { text: '🔤 Five kinds of rhyme, from settled to restless:', list: RHYME_ORDER.map((type) => `${RHYME_TYPES[type].label}: ${RHYME_TYPES[type].how} ${RHYME_TYPES[type].feel}`) }
    case 'images': {
      const feeling = intent.feeling ? findFeeling(intent.feeling) : undefined
      const random = seededRandom(seed)
      const prompts = imagePrompts(song?.genreId, seed, 3)
      const lines = feeling ? metaphors(feeling, random, 4) : []
      return { text: feeling ? `🖼️ Images for ${feeling.label.toLowerCase()}, plus prompts that fit ${song ? getGenre(song.genreId).name : 'the genre'}:` : `🖼️ Image prompts from the "${imageBankFor(song?.genreId).label}" bank:`, list: [...lines, ...prompts] }
    }
    case 'coach':
      return {
        text: '✍️ I can write and fix lyrics right here, and keep them on the song\'s lyric sheet. Try:',
        list: ['"write the chorus about leaving town"', '"rhymes for fire"', '"make "the streetlights hum" darker"', '"find my hook"', '"story: I\'m … singing to … and by the end …"', '"check my verse"', 'or paste your lines and I\'ll file them'],
        actions: song ? [{ kind: 'sheet', label: 'Open the lyric sheet' }] : undefined,
      }
  }
}
