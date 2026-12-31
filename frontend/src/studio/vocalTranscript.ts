import { allLines, parseLyrics } from '../lyrics/analyze'
import { emptyLyrics, type StudioLyrics, type StudioProject } from './project'
import type { KnownWords } from './voiceNotes'

export interface TranscriptLine { text: string; start: number }
export interface SpeechChunk { text: string; timestamp: [number | null, number | null] }
export interface LyricBackup {
  lyrics: StudioLyrics
  timesEstimated?: boolean
  words?: KnownWords[]
  was?: Record<number, string>
  selections: { id: string; picks?: Record<number, string>; lineShortlist?: Record<number, string[]> }[]
}

/** Group word timestamps into short, readable karaoke lines. Preserve pauses and repeats. */
export function groupTranscriptWords(words: readonly SpeechChunk[]): SpeechChunk[] {
  const groups: SpeechChunk[] = []
  let group: SpeechChunk | undefined
  let count = 0
  const flush = () => { if (group) groups.push(group); group = undefined; count = 0 }
  for (const word of words) {
    const text = word.text.trim()
    const [start, end] = word.timestamp
    if (!text || start === null || !Number.isFinite(start)) continue
    if (group && ((group.timestamp[1] !== null && start - group.timestamp[1] > 0.7) ||
      count >= 8 || start - (group.timestamp[0] ?? start) >= 4.5)) flush()
    if (!group) group = { text, timestamp: [start, end] }
    else {
      group.text += /^[,.;:!?]/.test(text) ? text : ' ' + text
      group.timestamp[1] = end
    }
    count++
    if (/[.!?][”"']?$/.test(text) && count >= 3) flush()
  }
  flush()
  return groups
}

/** Convert recognizer segments to song time. Reject untimed, empty and out-of-range results. */
export function transcriptLines(chunks: readonly SpeechChunk[], origin: number, duration: number): TranscriptLine[] {
  const lines: TranscriptLine[] = []
  for (const chunk of chunks) {
    const text = chunk.text.replace(/\s+/g, ' ').trim()
    const at = chunk.timestamp[0]
    if (!text || at === null || !Number.isFinite(at)) continue
    const start = Math.round((origin + at) * 100) / 100
    if (start < 0 || start >= duration || (lines.length && start <= lines[lines.length - 1].start)) continue
    lines.push({ text, start })
  }
  return lines
}

export function validTranscript(lines: readonly TranscriptLine[], duration: number): boolean {
  return lines.length > 0 && lines.every((line, i) =>
    Boolean(line.text.trim()) && !/[\r\n]/.test(line.text) &&
    Number.isFinite(line.start) && line.start >= 0 && line.start < duration &&
    (!i || line.start > lines[i - 1].start))
}

/** Keep audio and clips untouched. Save the previous guide and selection metadata for restore. */
export function applyVocalTranscript(project: StudioProject, lines: readonly TranscriptLine[], duration: number): StudioProject {
  if (!project.sing || !validTranscript(lines, duration)) return project
  const sing = project.sing
  const lyrics = project.lyrics ?? emptyLyrics()
  const oldLines = allLines(parseLyrics(lyrics.text)).map(line => line.text)
  const oldWords = Object.fromEntries(oldLines.map((text, i) => [i, text]))
  const backup: LyricBackup = {
    lyrics, timesEstimated: sing.timesEstimated, words: sing.words, was: sing.was,
    selections: project.tracks.map(({ id, picks, lineShortlist }) => ({ id, picks, lineShortlist })),
  }
  return {
    ...project, updatedAt: Date.now(),
    lyrics: { ...lyrics, text: lines.map(line => line.text.trim()).join('\n'), times: lines.map(line => line.start) },
    sing: { ...sing, timesEstimated: true, words: undefined, was: oldWords, lyricBackup: backup },
    tracks: project.tracks.map(track => ({
      ...track, picks: undefined, lineShortlist: undefined,
      passes: track.passes?.map(pass => ({ ...pass, words: pass.words ?? oldWords, scores: undefined })),
    })),
  }
}

export function restoreVocalTranscript(project: StudioProject): StudioProject {
  const backup = project.sing?.lyricBackup
  if (!project.sing || !backup) return project
  return {
    ...project, updatedAt: Date.now(), lyrics: backup.lyrics,
    sing: { ...project.sing, timesEstimated: backup.timesEstimated, words: backup.words, was: backup.was, lyricBackup: undefined },
    tracks: project.tracks.map(track => {
      const selection = backup.selections.find(item => item.id === track.id)
      return selection ? { ...track, picks: selection.picks, lineShortlist: selection.lineShortlist } : track
    }),
  }
}
