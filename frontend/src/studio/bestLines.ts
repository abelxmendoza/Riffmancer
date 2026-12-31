import { activeTake, clipEnd, newId, type Clip, type LineScore, type Pass, type Take, type Track } from './project'
import { db, miss, STEP, type Heard } from './vocalCheck'
import type { VoiceNote } from './voiceNotes'

/**
 * Every take is kept, and the vocal you hear is put together line by line from the best of them.
 * Fret picks by measuring; anyone can overrule him on any line. Pure functions: the Studio does the
 * audio, this decides what plays where.
 */

/** One line's place in the song. */
export interface LineWindow {
  /** The part of the song this line owns, breath included. Windows sit edge to edge. */
  start: number
  end: number
  /** Where its singing starts and ends. */
  from: number
  to: number
}

/** Seconds before a line that belong to it: the breath. */
const BREATH = 0.4
/** Takes join over this long, so there's no click. */
const JOIN = 0.03
/** Leftovers shorter than this are crumbs of a line that was replaced. */
const CRUMB = 0.25
/** A take has to hold this much of a line to count as a take of it. */
const COVERED = 0.6

export function lineWindows(times: readonly number[], notes: readonly VoiceNote[] = [], duration = Infinity): LineWindow[] {
  const spans = times.map((time, index) => {
    const next = times[index + 1] ?? duration
    const own = notes.filter(([from]) => from >= time - 0.25 && from < next - 0.25)
    const from = own.length ? own[0][0] : time
    const to = own.length ? own.reduce((end, note) => Math.max(end, note[1]), 0) : Math.min(next, time + 8)
    return { from, to: Math.max(from + 0.2, Math.min(to, Math.max(next, from + 0.2))) }
  })
  const cuts = spans.map((span, index) => {
    if (!index) return 0
    const gap = span.from - spans[index - 1].to
    return Math.max(0, span.from - (gap <= 0 ? 0 : Math.min(BREATH, gap / 2)))
  })
  return spans.map((span, index) => ({ ...span, start: cuts[index], end: Math.max(cuts[index], cuts[index + 1] ?? duration) }))
}

const audioStart = (clip: Clip) => clip.start - clip.offset

/** Every take on a track, oldest first: the ones kept from sing mode, and any recorded or placed another way. */
export function passesOf(track: Track | undefined): Pass[] {
  if (!track) return []
  const passes = [...(track.passes ?? [])]
  const known = new Set(passes.map((pass) => pass.take.id))
  for (const clip of track.clips) {
    for (const take of clip.takes) {
      if (known.has(take.id)) continue
      known.add(take.id)
      passes.push({ start: audioStart(clip), take })
    }
  }
  return passes.sort((a, b) => a.take.createdAt - b.take.createdAt)
}

/** How much of a line's singing a take was running for, 0-1. */
export function coverage(pass: Pass, window: LineWindow): number {
  return Math.max(0, Math.min(window.to, pass.start + pass.take.duration) - Math.max(window.from, pass.start)) / Math.max(0.01, window.to - window.from)
}

const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Sung before the line's words were changed. */
export function oldWords(pass: Pass, line: number, lines: readonly string[], was: Record<number, string> = {}): boolean {
  const now = plain(lines[line] ?? '')
  // Takes from before words were noted down sang the song's own.
  if (!pass.words) return was[line] !== undefined && plain(was[line]) !== now
  const then = pass.words[line]
  return then !== undefined && plain(then) !== now
}

const keyOf = (pass: Pass, window: LineWindow) => [pass.take.audioId, pass.start, window.from, window.to].map((part) => (typeof part === 'number' ? part.toFixed(2) : part)).join('|')

/** The score already worked out for a line, if nothing moved since. */
export const knownScore = (pass: Pass, line: number, window: LineWindow): LineScore | undefined => (pass.scores?.[line]?.key === keyOf(pass, window) ? pass.scores[line] : undefined)

/** How well a take sang one line: on the melody, on time, all there, and clean. */
export function scoreLine(heard: Heard, pass: Pass, window: LineWindow, notes: readonly VoiceNote[] = []): LineScore {
  const { level, midi } = heard
  const frame = (seconds: number) => Math.round((seconds - pass.start) / STEP)
  const first = Math.max(0, frame(window.from))
  const last = Math.min(level.length, frame(window.to))
  const key = keyOf(pass, window)
  if (last <= first) return { key, points: 0, sung: 0 }
  // Loud enough to be this singer, wherever in the take they were loudest.
  const sorted = [...level].sort((a, b) => a - b)
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 0
  const quiet = sorted[Math.floor(sorted.length * 0.1)] || 0
  const present = Math.max(loud * 0.1, 0.0015)
  const clipped = heard.clipAt.some((at) => at + pass.start >= window.from && at + pass.start <= window.to)
  const clearance = db(loud) - db(quiet)
  const own = notes.filter(([from, to]) => to > window.from && from < window.to)
  const want = new Float32Array(last - first).fill(NaN)
  for (const [from, to, note] of own) for (let f = Math.max(first, frame(from)); f < Math.min(last, frame(to)); f++) want[f - first] = note
  const expected = want.filter((note) => !Number.isNaN(note)).length
  const total = Math.max(1, frame(window.to) - frame(window.from))
  if (!expected) {
    let there = 0
    for (let f = first; f < last; f++) if (level[f] > present) there++
    const sung = Math.min(1, there / total / 0.5)
    return { key, sung, clipped: clipped || undefined, noisy: clearance < 24 || undefined, points: Math.round(Math.max(0, 60 * sung + 20 * Math.min(1, Math.max(0, clearance - 12) / 28) - (clipped ? 25 : 0))) }
  }
  const at = (index: number, lag: number) => midi[first + index + lag]
  const fit = (lag: number) => {
    let sum = 0
    for (let i = 0; i < want.length; i++) {
      const heardNote = at(i, lag)
      const voiced = heardNote !== undefined && !Number.isNaN(heardNote)
      if (Number.isNaN(want[i])) { if (voiced) sum -= 0.5 } else if (voiced) sum += Math.abs(miss(heardNote, want[i])) < 0.7 ? 1 : 0.25
    }
    return sum
  }
  const reach = Math.round(0.3 / STEP)
  const here = fit(0)
  let lag = 0
  let top = here
  for (let step = -reach; step <= reach; step++) { const value = fit(step); if (value > top) { top = value; lag = step } }
  const sure = expected * STEP >= 0.6 && Math.abs(lag) < reach && top > expected * 0.35 && (lag === 0 || top - here > expected * 0.04)
  if (!sure) lag = 0
  let there = 0
  let judged = 0
  let near = 0
  let good = 0
  for (let i = 0; i < want.length; i++) {
    if (Number.isNaN(want[i])) continue
    if ((level[first + i + lag] ?? 0) > present) there++
    const heardNote = at(i, lag)
    if (heardNote === undefined || Number.isNaN(heardNote)) continue
    const off = Math.abs(miss(heardNote, want[i]))
    judged++
    if (off < 1.5) near++
    if (off < 0.6) good++
  }
  // Notes the take wasn't running for were missed too.
  const wanted = own.reduce((sum, [from, to]) => sum + Math.min(to, window.to) - Math.max(from, window.from), 0) / STEP
  const sung = Math.min(1, there / Math.max(1, wanted, expected))
  const inTune = judged * STEP >= 0.3 && near > judged * 0.45 ? good / judged : undefined
  const late = sure ? Math.round(lag * STEP * 100) / 100 : undefined
  // A pitch or timing nobody could follow (a scream, a harmony) counts as neither good nor bad.
  const onTime = late === undefined ? 0.7 : 1 - Math.min(1, Math.max(0, Math.abs(late) - 0.04) / 0.2)
  const clean = Math.min(1, Math.max(0, clearance - 12) / 28)
  const points = (45 * (inTune ?? 0.6) + 25 * onTime + 20 * sung + 10 * clean) * (sung < 0.35 ? 0.3 : 1) - (clipped ? 25 : 0)
  return { key, points: Math.round(Math.max(0, points)), sung, inTune, late, clipped: clipped || undefined, noisy: clearance < 24 || undefined }
}

export interface LineTake {
  pass: Pass
  score?: LineScore
  /** Sung with words the line no longer has. */
  old: boolean
}

/** The takes that hold a line, oldest first. */
export function takesOfLine(passes: readonly Pass[], line: number, window: LineWindow, lines: readonly string[] = [], was?: Record<number, string>): LineTake[] {
  const holding = passes.filter((pass) => !pass.dropped?.includes(line) && (pass.only === undefined || pass.only === line) && (coverage(pass, window) >= COVERED || (pass.only === line && Math.min(window.to, pass.start + pass.take.duration) - Math.max(window.from, pass.start) >= 0.05)))
  return holding.map((pass) => ({ pass, score: knownScore(pass, line, window), old: oldWords(pass, line, lines, was) }))
}

/** The take to play. Too close to call goes to the newest, since that's the one you just sang. */
export function bestTake(takes: readonly LineTake[]): LineTake | undefined {
  const current = takes.filter((take) => !take.old)
  const pool = current.length ? current : takes
  const top = Math.max(...pool.map((take) => take.score?.points ?? 0))
  return [...pool].reverse().find((take) => (take.score?.points ?? 0) >= top - 4)
}

/** In plain words, for the list and for Fret. */
export function describeScore(score: LineScore | undefined): string {
  if (!score) return ''
  if (score.sung < 0.35) return 'hardly sung'
  const said = [
    score.clipped ? 'distorted' : '',
    score.inTune === undefined ? '' : score.inTune >= 0.8 ? 'in tune' : score.inTune >= 0.55 ? 'mostly in tune' : 'off the melody',
    score.late === undefined ? '' : Math.abs(score.late) < 0.06 ? 'on time' : `${Math.abs(score.late) >= 0.14 ? '' : 'a bit '}${score.late > 0 ? 'late' : 'early'}`,
    score.sung < 0.7 ? 'words missing' : '',
    score.noisy ? 'noisy' : '',
  ].filter(Boolean)
  return said.join(', ') || 'couldn’t judge this one'
}

/** Cuts a stretch out of the clips. */
export function cutClips(clips: readonly Clip[], start: number, end: number, crumb = 0.05): Clip[] {
  return clips.flatMap((clip): Clip[] => {
    const from = clip.start
    const to = clipEnd(clip)
    if (to <= start || from >= end) return [clip]
    const kept: Clip[] = []
    if (start - from > crumb) kept.push({ ...clip, length: start - from, fadeOut: undefined })
    if (to - end > crumb) kept.push({ ...clip, id: newId('clip'), start: end, offset: clip.offset + (end - from), length: to - end, fadeIn: undefined })
    return kept
  })
}

function piece(pass: Pass, start: number, end: number): Clip | undefined {
  const from = Math.max(0, start, pass.start)
  const to = Math.min(end, pass.start + pass.take.duration)
  return to - from < 0.05 ? undefined : { id: newId('clip'), start: from, offset: from - pass.start, length: to - from, takes: [pass.take], activeTakeId: pass.take.id }
}

/** Neighbours from the same recording become one clip again; different ones cross over for a moment. */
function joinClips(clips: Clip[]): Clip[] {
  const out: Clip[] = []
  for (const clip of [...clips].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1)
    const gap = last ? clip.start - clipEnd(last) : Infinity
    if (!last || Math.abs(gap) > JOIN + 0.01) { out.push(clip); continue }
    if (activeTake(last).id === activeTake(clip).id && Math.abs(audioStart(last) - audioStart(clip)) < 0.002) {
      out[out.length - 1] = { ...last, length: clipEnd(clip) - last.start, fadeOut: clip.fadeOut }
      continue
    }
    if (gap < -0.005) { out.push(clip); continue }
    const early = Math.min(JOIN, clip.offset, clip.start)
    out[out.length - 1] = { ...last, fadeOut: JOIN }
    out.push({ ...clip, start: clip.start - early, offset: clip.offset - early, length: clipEnd(clip) - clip.start + early, fadeIn: JOIN })
  }
  return out
}

/** Plays a take on a line, leaving the rest of the track as it is. */
export function placeLine(clips: readonly Clip[], window: LineWindow, pass: Pass): Clip[] {
  const added = piece(pass, window.start, window.end)
  return added ? joinClips([...cutClips(clips, added.start, clipEnd(added), CRUMB), added]) : [...clips]
}

/** The take playing on a line now. */
export function playingTake(clips: readonly Clip[], window: LineWindow): string | undefined {
  const middle = (window.from + window.to) / 2
  const clip = [...clips].reverse().find((candidate) => candidate.start <= middle && clipEnd(candidate) >= middle)
  return clip && activeTake(clip).id
}

export interface Song {
  windows: readonly LineWindow[]
  lines: readonly string[]
  was?: Record<number, string>
}

/** Puts the best take (or the `prefer` take, where it sings the line) on each of `which` lines (all by default). Your own picks stay. */
export function pickLines(track: Track, song: Song, which: readonly number[] = song.windows.map((_, index) => index), prefer?: string): Track {
  const passes = passesOf(track)
  let clips = track.clips
  for (const line of which) {
    const window = song.windows[line]
    const takes = window ? takesOfLine(passes, line, window, song.lines, song.was) : []
    const chosen = takes.find(({ pass }) => pass.take.id === track.picks?.[line]) ?? takes.find(({ pass, old, score }) => !old && pass.take.id === prefer && (score?.sung ?? 0) >= 0.5) ?? bestTake(takes)
    if (chosen && playingTake(clips, window) !== chosen.pass.take.id) clips = placeLine(clips, window, chosen.pass)
  }
  return { ...track, passes, clips }
}

/**
 * Adds a new recording. Lines it covers play the new take; anything sung where nothing was
 * playing yet is heard too. A recording that holds no whole line replaces what it was sung over.
 */
export function addPass(track: Track, pass: Pass, song: Song): Track {
  const passes = [...passesOf(track).filter((other) => other.take.id !== pass.take.id), pass]
  const covered = song.windows.flatMap((window, line) => (takesOfLine([pass], line, window).length ? [line] : []))
  const end = pass.start + pass.take.duration
  if (!covered.length && pass.only !== undefined) {
    // Stopped before the line was sung: whatever plays now stays, run-up and all.
    const window = song.windows[pass.only]
    return { ...track, passes, clips: window && !playingTake(track.clips, window) ? placeLine(track.clips, window, pass) : track.clips }
  }
  if (!covered.length) {
    const added = piece(pass, pass.start, end)
    return { ...track, passes, clips: added ? joinClips([...cutClips(track.clips, pass.start, end, CRUMB), added]) : track.clips }
  }
  // Singing a line again means you want to hear the new one: it plays there (unless you picked a take for that line
  // yourself), and the earlier takes are kept to go back to.
  const picked = pickLines({ ...track, passes }, song, covered, pass.take.id)
  if (pass.only !== undefined) return picked
  // What's left over: ad-libs before the first line, or half a line nobody has sung yet.
  let at = Math.max(0, pass.start)
  let clips = picked.clips
  for (const clip of [...picked.clips, undefined]) {
    const stop = clip ? Math.min(clip.start, end) : end
    const added = stop - at > CRUMB ? piece(pass, at, stop) : undefined
    if (added) clips = [...clips, added]
    if (!clip || clip.start >= end) break
    at = Math.max(at, clipEnd(clip))
  }
  return { ...picked, clips: joinClips(clips) }
}

/** Slides a take in time, wherever its lines ended up. Lines keep their place; the singing moves under them. */
export function moveTake(track: Track, takeId: string, by: number): Track {
  return {
    ...track,
    passes: passesOf(track).map((pass) => (pass.take.id === takeId ? { ...pass, start: pass.start + by } : pass)),
    clips: track.clips.map((clip) => {
      if (activeTake(clip).id !== takeId) return clip
      const start = clip.offset < 0.001 ? Math.max(0, clip.start + by) : clip.start
      const offset = Math.max(0, start - (audioStart(clip) + by))
      return { ...clip, start, offset }
    }),
  }
}

/** Forgets takes neither the comp nor the user's shortlist uses. */
export function dropUnused(track: Track): Track {
  const used = new Set<Take['id']>(track.clips.map((clip) => activeTake(clip).id))
  for (const ids of Object.values(track.lineShortlist ?? {})) for (const id of ids) used.add(id)
  return { ...track, passes: passesOf(track).filter((pass) => used.has(pass.take.id)) }
}

/** The lines `takeId` is playing on now. */
const linesPlaying = (track: Track, song: Song, takeId: string) => song.windows.flatMap((window, line) => (playingTake(track.clips, window) === takeId ? [line] : []))

/** Takes a pick or a shortlist mark of `takeId` off the given lines (all lines when left out). */
function forget(track: Track, takeId: string, lines?: readonly number[]): Pick<Track, 'picks' | 'lineShortlist'> {
  const on = (line: string) => !lines || lines.includes(Number(line))
  const picks = Object.fromEntries(Object.entries(track.picks ?? {}).filter(([line, id]) => !(id === takeId && on(line))))
  const lineShortlist = Object.fromEntries(Object.entries(track.lineShortlist ?? {}).map(([line, ids]) => [line, on(line) ? ids.filter((id) => id !== takeId) : ids] as const).filter(([, ids]) => ids.length))
  return { picks: Object.keys(picks).length ? picks : undefined, lineShortlist: Object.keys(lineShortlist).length ? lineShortlist : undefined }
}

/** Fills the lines that lost their take with the next best one, or leaves them quiet when nothing else sings them. */
function refill(track: Track, song: Song, lines: readonly number[]): Track {
  let clips = track.clips
  for (const line of lines) {
    const window = song.windows[line]
    if (window) clips = cutClips(clips, window.start, window.end)
  }
  return pickLines({ ...track, clips }, song, lines)
}

/** Deletes one take from one line. It stays on the other lines it sings. */
export function dropTakeFromLine(track: Track, line: number, takeId: string, song: Song): Track {
  const playing = linesPlaying(track, song, takeId).includes(line)
  const passes = passesOf(track).map((pass) => (pass.take.id === takeId ? { ...pass, dropped: [...new Set([...(pass.dropped ?? []), line])] } : pass))
  const next = { ...track, ...forget(track, takeId, [line]), passes }
  return playing ? refill(next, song, [line]) : next
}

/** Deletes a take everywhere. Lines it was playing on go to the next best take. */
export function dropTake(track: Track, takeId: string, song: Song): Track {
  const lines = linesPlaying(track, song, takeId)
  const clips = track.clips.flatMap((clip) => {
    const takes = clip.takes.filter((take) => take.id !== takeId)
    if (!takes.length) return []
    return [{ ...clip, takes, activeTakeId: clip.activeTakeId === takeId ? takes[takes.length - 1].id : clip.activeTakeId }]
  })
  const next = { ...track, ...forget(track, takeId), clips, passes: passesOf(track).filter((pass) => pass.take.id !== takeId) }
  return refill(next, song, lines)
}

/** Toggle a line's shortlist without changing the currently playing comp. */
export function toggleLineShortlist(track: Track, line: number, takeId: string): Track {
  const prior = track.lineShortlist?.[line] ?? []
  const next = prior.includes(takeId) ? prior.filter((id) => id !== takeId) : [...prior, takeId]
  const shortlist = { ...track.lineShortlist }
  if (next.length) shortlist[line] = next
  else delete shortlist[line]
  return { ...track, lineShortlist: shortlist }
}

/** Build a comp from shortlisted takes where available, keeping other choices intact. */
export function useLineShortlist(track: Track, song: Song): Track {
  const passes = passesOf(track)
  const picks = { ...track.picks }
  const lines: number[] = []
  song.windows.forEach((window, line) => {
    const ids = track.lineShortlist?.[line] ?? []
    const candidates = takesOfLine(passes, line, window, song.lines, song.was).filter((take) => ids.includes(take.pass.take.id) && !take.old)
    const chosen = bestTake(candidates)
    if (chosen) { picks[line] = chosen.pass.take.id; lines.push(line) }
  })
  return pickLines({ ...track, picks }, song, lines)
}
