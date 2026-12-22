import { addBot, markDone, resolveMessage, type MessageAction } from '../assistant/fretChat'
import { getGenre } from '../beatmaker/genres'
import { hrefFor } from '../lib/route'
import { sectionName } from '../song/spec'
import { storyLine } from '../song/story'
import { askCoach, askDoctor, probeCoach } from './coach'
import { doctorReply, linesFrom, lyricReply, parseLyricIntent, writePrompt, type LyricReply } from './fretLyrics'
import { withHookFirst } from './hookFinder'
import { parseLiveRewrites } from './lineDoctor'
import { editSheetSong, findSection, nextEmptySection, replaceLine, saveToSection, sheetSong, sheetText } from './sheet'
import { loadDict, type Dict } from './words'

/**
 * Runs lyric asks in Fret's chat: the reply, the live coach when it's on, changes to the lyric
 * sheet, and the buttons under each reply.
 */

let dictPromise: Promise<Dict | undefined> | undefined
const dict = () => (dictPromise ??= loadDict().catch(() => undefined))
let coachPromise: Promise<boolean> | undefined
const coachLive = () => (coachPromise ??= probeCoach())
let seed = Math.floor(Math.random() * 1000)

function post(reply: LyricReply, pendingId?: number, live = false) {
  if (reply.change) editSheetSong(reply.change.song, reply.change.note)
  const extra = { list: reply.list, lyrics: reply.lyrics, actions: reply.actions, live: live || undefined }
  if (pendingId !== undefined) resolveMessage(pendingId, reply.text, extra)
  else addBot(reply.text, extra)
  if (reply.open) window.location.hash = hrefFor('lyrics')
}

/** Handles a lyric ask in the chat. False when it belongs to the Studio (karaoke, studying an artist). */
export async function handleLyricChat(text: string): Promise<boolean> {
  const intent = parseLyricIntent(text)
  if (intent.kind === 'studio') return false
  seed += 1
  const [words, live] = await Promise.all([dict(), intent.kind === 'write' || intent.kind === 'doctor' || intent.kind === 'coach' ? coachLive() : Promise.resolve(false)])
  const song = sheetSong()
  const offline = lyricReply(intent, song, words, seed)
  if (!live || (intent.kind === 'doctor' && intent.whole)) { post(offline); return true }

  const context = { lyrics: song ? sheetText(song) : '', genre: song ? getGenre(song.genreId).name : undefined, bpm: song?.bpm, feeling: song ? storyLine(song.story) || undefined : undefined }
  const pendingId = addBot('Thinking…', { pending: true })
  try {
    if (intent.kind === 'write' && song) {
      const index = (intent.section ? findSection(song, intent.section) : undefined) ?? nextEmptySection(song, intent.section ? undefined : 'verse')
      const lines = linesFrom(await askCoach({ ask: writePrompt(song, index, intent.topic), ...context }))
      if (!lines.length) throw new Error('empty')
      const name = sectionName(song, index)
      const actions: MessageAction[] = [{ kind: 'save', label: song.sections[index]?.lyrics?.trim() ? `Add to ${name}` : `Save to ${name}`, section: name, text: lines.join('\n') }, { kind: 'ask', label: 'Different lines', text }]
      post({ text: `✍️ ${name}:`, lyrics: lines, actions }, pendingId, true)
    } else if (intent.kind === 'doctor' && offline.lyrics) {
      const line = offline.text.match(/^🩺 "(.*)",/)?.[1] ?? intent.line ?? ''
      const rewrites = parseLiveRewrites(await askDoctor({ line, ...context }), line, words)
      post(rewrites.length ? doctorReply(song, line, rewrites, intent.modes) : offline, pendingId, rewrites.length > 0)
    } else if (intent.kind === 'coach') {
      post({ text: await askCoach({ ask: intent.question, ...context }), actions: song ? [{ kind: 'sheet', label: 'Open the lyric sheet' }] : undefined }, pendingId, true)
    } else {
      post(offline, pendingId)
    }
  } catch {
    post(offline, pendingId)
  }
  return true
}

/** A button under a reply was pressed. `ask` sends text to Fret as if typed. */
export function runLyricAction(messageId: number, action: MessageAction, ask: (text: string) => void) {
  if (action.kind === 'ask') { ask(action.text); return }
  if (action.kind === 'sheet') { window.location.hash = hrefFor('lyrics'); return }
  const song = sheetSong()
  if (!song) { markDone(messageId, 'Make a song first, then try again.'); return }
  if (action.kind === 'save') {
    const index = findSection(song, action.section) ?? nextEmptySection(song)
    editSheetSong(saveToSection(song, index, action.text, action.replace), `lyrics for ${sectionName(song, index)}`)
    markDone(messageId, `${action.replace ? 'Replaced' : 'Saved to'} ${sectionName(song, index)} on the lyric sheet.`)
  } else if (action.kind === 'replaceLine') {
    const next = replaceLine(song, action.from, action.to)
    if (next) { editSheetSong(next, 'line rewrite'); markDone(messageId, `Swapped in "${action.to}".`) }
    else markDone(messageId, 'That line has changed on the sheet, so I left it alone.')
  } else if (action.kind === 'hook') {
    const choruses = song.sections.map((section, index) => ({ section, index })).filter(({ section }) => section.kind === 'chorus')
    if (!choruses.length) { markDone(messageId, 'This song has no chorus to put it in.'); return }
    let next = song
    for (const { index } of choruses) next = saveToSection(next, index, withHookFirst(next.sections[index].lyrics, action.phrase), true)
    editSheetSong(next, 'hook in the chorus')
    markDone(messageId, `Every chorus now opens with "${action.phrase}".`)
  } else if (action.kind === 'story') {
    editSheetSong({ ...song, story: action.story }, 'story map')
    markDone(messageId, 'Story saved.')
  }
}
