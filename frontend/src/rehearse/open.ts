import { analyzeLyrics } from '../lyrics/analyze'
import { readTimedLyrics } from '../studio/lyrics'
import { saveRehearsal, type RehearsalSong } from './store'

/** Sets a song up to learn, from its stems and (when there are some) words with times. */
export async function rehearse(files: File[], words: string, title?: string, known: { bpm?: number; root?: number; scale?: string; times?: number[] } = {}): Promise<RehearsalSong> {
  const timed = readTimedLyrics(words)
  const text = timed?.text ?? words
  const lines = text.trim() ? analyzeLyrics(text, { bpm: known.bpm ?? 120 }).lines.map(({ text: line, section }) => ({ text: line, section })) : []
  const times = (known.times ?? timed?.times ?? []).map((time) => time ?? NaN)
  const name = title || files.find((file) => /\.zip$/i.test(file.name))?.name.replace(/\.zip$/i, '').replace(/[\s_-]*stems?\b.*$/i, '') || 'My Suno song'
  // Only times for every line are any use: a gap would put the wrong words under the notes.
  const whole = times.length === lines.length && times.every(Number.isFinite)
  return saveRehearsal({ title: name.trim(), bpm: known.bpm, root: known.root, scale: known.scale, lines: whole ? lines : [], times: whole ? times : [], files })
}
