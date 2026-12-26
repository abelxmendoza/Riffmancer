import { analyzeLyrics } from '../lyrics/analyze'
import { readTimedLyrics } from '../studio/lyrics'
import { loadDict } from '../lyrics/words'
import { linesToTime, timeLinesToVoice } from '../practice/voiceTiming'
import { stemKind } from '../studio/sunoSong'
import { decodeMono, listStems, RATE } from './stems'
import { loadRehearsal, saveRehearsal, type RehearsalSong } from './store'

/** The words of a song being learned, timed to its singer. Without a vocal stem there is nothing to time them to. */
export async function giveWords(song: RehearsalSong, words: { text: string; title?: string }): Promise<RehearsalSong> {
  // Saving replaces the song being learned, so never do it for one that has since been swapped out.
  const check = async () => { const now = await loadRehearsal(); if (now && now.id !== song.id) throw new Error('You’ve opened another song since.') }
  await check()
  if (readTimedLyrics(words.text)) return rehearse(song.files, words.text, words.title ?? song.title, { bpm: song.bpm, root: song.root, scale: song.scale, key: song.key })
  const lead = (await listStems(song.files)).find((stem) => stemKind(stem.file) === 'lead')
  if (!lead) throw new Error('There’s no vocal stem to line the words up with. Add the stems zip.')
  const dict = await loadDict().catch(() => undefined)
  const times = timeLinesToVoice(linesToTime(words.text, dict), await decodeMono(await lead.read()), RATE)
  await check()
  const next = await rehearse(song.files, words.text, words.title ?? song.title, { bpm: song.bpm, root: song.root, scale: song.scale, key: song.key, times })
  if (!next.lines.length) throw new Error('Those words couldn’t be lined up with the singer. Check that they match this song.')
  return next
}

/** Sets a song up to learn, from its stems and (when there are some) words with times. */
export async function rehearse(files: File[], words: string, title?: string, known: { bpm?: number; root?: number; scale?: string; key?: number; times?: number[] } = {}): Promise<RehearsalSong> {
  const timed = readTimedLyrics(words)
  const text = timed?.text ?? words
  const lines = text.trim() ? analyzeLyrics(text, { bpm: known.bpm ?? 120 }).lines.map(({ text: line, section }) => ({ text: line, section })) : []
  const times = (known.times ?? timed?.times ?? []).map((time) => time ?? NaN)
  const name = title || files.find((file) => /\.zip$/i.test(file.name))?.name.replace(/\.zip$/i, '').replace(/[\s_-]*stems?\b.*$/i, '') || 'My Suno song'
  // Only times for every line are any use: a gap would put the wrong words under the notes.
  const whole = times.length === lines.length && times.every(Number.isFinite)
  return saveRehearsal({ title: name.trim(), bpm: known.bpm, root: known.root, scale: known.scale, ...(known.key && { key: known.key }), lines: whole ? lines : [], times: whole ? times : [], files })
}
