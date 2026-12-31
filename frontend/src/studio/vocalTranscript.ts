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

/** Split long ASR segments into readable lines. Interior starts are estimates within the segment. */
export function splitTranscriptSegments(segments: readonly SpeechChunk[], duration: number): SpeechChunk[] {
  const lines: SpeechChunk[] = []
  for (const [index, segment] of segments.entries()) {
    const start = segment.timestamp[0]
    const end = segment.timestamp[1] ?? segments[index + 1]?.timestamp[0] ?? duration
    if (start === null || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    const words = segment.text.trim().split(/\s+/).filter(Boolean)
    if (!words.length) continue
    const sizes = words.map(word => word.length + 1)
    const total = sizes.reduce((a, b) => a + b, 0)
    let consumed = 0
    for (let at = 0; at < words.length;) {
      let stop = at
      while (stop < words.length && stop - at < 8) {
        stop++
        if (stop - at >= 3 && /[.!?][”"']?$/.test(words[stop - 1])) break
      }
      const from = start + (end - start) * consumed / total
      consumed += sizes.slice(at, stop).reduce((a, b) => a + b, 0)
      const to = start + (end - start) * consumed / total
      lines.push({ text: words.slice(at, stop).join(' '), timestamp: [from, to] })
      at = stop
    }
  }
  return lines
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
  const sameText = lines.length === oldLines.length && lines.every((line, i) => line.text.trim() === oldLines[i])
  const text = sameText ? lyrics.text : lines.map(line => line.text.trim()).join('\n')
  const backup: LyricBackup = {
    lyrics, timesEstimated: sing.timesEstimated, words: sing.words, was: sing.was,
    selections: project.tracks.map(({ id, picks, lineShortlist }) => ({ id, picks, lineShortlist })),
  }
  return {
    ...project, updatedAt: Date.now(),
    lyrics: { ...lyrics, text, times: lines.map(line => line.start) },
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

/** Match the existing lyric sequence against recognized words, keeping repeated sections in order.
 * The timestamps between matched words are estimates and must be reviewed.
 */
export function matchExistingLyrics(text: string, heard: readonly TranscriptLine[], duration: number):
  { lines: TranscriptLine[]; coverage: number } | undefined {
  const original = allLines(parseLyrics(text)).map(line => line.text)
  const normalize = (word: string) => word.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]/gu, '')
  const wanted = original.flatMap((line, index) => line.split(/\s+/).map(word => ({ word: normalize(word), line: index })).filter(item => item.word))
  const observed = heard.flatMap((line, index) => {
    const words = line.text.split(/\s+/).map(normalize).filter(Boolean)
    const end = Math.min(heard[index + 1]?.start ?? duration, line.start + 8)
    return words.map((word, i) => ({ word, at: line.start + Math.max(0, end - line.start) * i / words.length }))
  })
  const width = observed.length + 1
  if (!wanted.length || !observed.length || (wanted.length + 1) * width > 2_000_000) return undefined
  const scores = new Uint16Array((wanted.length + 1) * width)
  for (let i = 1; i <= wanted.length; i++) for (let j = 1; j <= observed.length; j++) {
    const pos = i * width + j
    scores[pos] = wanted[i - 1].word === observed[j - 1].word
      ? scores[pos - width - 1] + 1 : Math.max(scores[pos - width], scores[pos - 1])
  }
  const count = scores[wanted.length * width + observed.length]
  const coverage = count / wanted.length
  if (coverage < 0.55) return undefined
  const anchors = new Map<number, number[]>()
  let i = wanted.length, j = observed.length
  while (i && j) {
    const pos = i * width + j
    if (wanted[i - 1].word === observed[j - 1].word) {
      const line = wanted[i - 1].line
      anchors.set(line, [...(anchors.get(line) ?? []), observed[j - 1].at])
      i--; j--
    } else if (scores[pos - width] >= scores[pos - 1]) i--
    else j--
  }
  if (anchors.size < Math.ceil(original.length / 2)) return undefined
  const starts = original.map((line, index) => {
    const hits = anchors.get(index)
    if (!hits?.length) return undefined
    const first = Math.min(...hits)
    const firstWord = wanted.findIndex(item => item.line === index)
    const atWord = observed.findIndex(item => item.at === first)
    const skipped = firstWord < 0 || atWord < 0 ? 0 : Math.max(0, wanted.slice(firstWord).findIndex(item => item.word === observed[atWord].word))
    return Math.max(0, first - Math.min(skipped * 0.25, 1))
  })
  // Interpolate lines the recognizer missed between the matched anchors.
  let previous = -1
  for (let index = 0; index <= starts.length; index++) {
    if (index < starts.length && starts[index] === undefined) continue
    const left = previous < 0 ? 0 : starts[previous]!
    const right = index === starts.length ? duration : starts[index]!
    for (let fill = previous + 1; fill < index; fill++) {
      starts[fill] = left + (right - left) * (fill - previous) / (index - previous)
    }
    previous = index
  }
  const lines = original.map((text, index) => ({ text, start: Math.round(starts[index]! * 100) / 100 }))
  return validTranscript(lines, duration) ? { lines, coverage } : undefined
}
