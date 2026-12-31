import { activeTake, clipEnd, clipLength, newId, projectDuration, type Clip, type StudioProject, type Track } from './project'
import { passesOf } from './bestLines'
import { secondsPerBar } from './timing'
import { autoValueAt, type AutoPoint } from './automation'

export interface ClipRef { trackId: string; clipId: string }
export type ArrangementEdit =
  | { type: 'moveClips'; clips: ClipRef[]; delta: number }
  | { type: 'deleteClips'; clips: ClipRef[] }
  | { type: 'moveBars'; from: number; to: number; target: number }
  | { type: 'deleteBars'; from: number; to: number }

export const clipKey = ({ trackId, clipId }: ClipRef) => `${trackId}/${clipId}`
const EPS = 0.0001
const overlaps = (a: number, b: number, c: number, d: number) => a < d - EPS && c < b - EPS

/** Split without changing the underlying take or its position in the source audio. */
function segments(clip: Clip, cuts: number[], shift: (at: number) => number | undefined): Clip[] {
  const start = clip.start, end = clipEnd(clip)
  if (end <= start + EPS) return [clip]
  const points = [start, ...cuts.filter((at) => at > start + EPS && at < end - EPS), end].sort((a, b) => a - b)
  const unique = points.filter((at, index) => !index || at - points[index - 1] > EPS)
  const out: Clip[] = []
  for (let i = 0; i < unique.length - 1; i++) {
    const from = unique[i], to = unique[i + 1], delta = shift((from + to) / 2)
    if (delta === undefined) continue
    const whole = unique.length === 2
    out.push(whole ? { ...clip, start: from + delta } : {
      ...clip, id: i === 0 ? clip.id : newId('clip'), start: from + delta,
      offset: clip.offset + from - start, length: to - from,
      fadeIn: i === 0 ? clip.fadeIn : undefined,
      fadeOut: i === unique.length - 2 ? clip.fadeOut : undefined,
    })
  }
  return out
}

function withClips(track: Track, clips: Clip[]): Track {
  // Keep original recordings in the take library when arranged clips are removed.
  return { ...track, passes: passesOf(track), clips: clips.sort((a, b) => a.start - b.start) }
}

/** Follow the reordered bars with the track's volume envelope, including values at each cut. */
function remapAutomation(points: AutoPoint[], cuts: number[], shift: (at: number) => number | undefined, end: number): AutoPoint[] {
  const edges = [0, ...cuts.filter((at) => at > EPS && at < end - EPS), end].sort((a, b) => a - b)
  const out: AutoPoint[] = []
  for (let i = 0; i < edges.length - 1; i++) {
    const from = edges[i], to = edges[i + 1], delta = shift((from + to) / 2)
    if (delta === undefined || to - from < EPS) continue
    const last = Math.max(from, to - 0.001)
    out.push({ time: from + delta, db: autoValueAt(points, from) })
    for (const point of points) if (point.time > from && point.time < last) out.push({ ...point, time: point.time + delta })
    out.push({ time: last + delta, db: autoValueAt(points, last) })
  }
  out.push(...points.filter((point) => point.time >= end))
  return out.sort((a, b) => a.time - b.time)
}

export function editArrangement(project: StudioProject, edit: ArrangementEdit): { project: StudioProject; error?: string } {
  const bar = secondsPerBar(project.bpm, project.beatsPerBar)
  if (edit.type === 'moveClips' || edit.type === 'deleteClips') {
    const keys = new Set(edit.clips.map(clipKey))
    const selected = project.tracks.flatMap((track) => track.clips.filter((clip) => keys.has(clipKey({ trackId: track.id, clipId: clip.id }))).map((clip) => ({ track, clip })))
    if (!selected.length) return { project }
    const delta = edit.type === 'moveClips' ? edit.delta : 0
    if (!Number.isFinite(delta)) return { project, error: 'Choose a valid move distance.' }
    if (edit.type === 'moveClips' && Math.abs(delta) < EPS) return { project }
    if (selected.some(({ clip }) => clip.start + delta < -EPS)) return { project, error: 'The selection cannot move before bar 1.' }
    if (edit.type === 'moveClips') {
      for (const { track, clip } of selected) {
        if (track.clips.some((other) => !keys.has(clipKey({ trackId: track.id, clipId: other.id })) && overlaps(clip.start + delta, clipEnd(clip) + delta, other.start, clipEnd(other)))) {
          return { project, error: 'That move overlaps an unselected clip. Choose an empty spot or select the whole bar range to reorder it.' }
        }
      }
    }
    const touched = new Set(selected.map(({ track }) => track.id))
    const tracks = project.tracks.map((track) => !touched.has(track.id) ? track : withClips(track, track.clips.flatMap((clip) => {
      if (!keys.has(clipKey({ trackId: track.id, clipId: clip.id }))) return [clip]
      return edit.type === 'deleteClips' ? [] : [{ ...clip, start: Math.max(0, clip.start + delta) }]
    })))
    return { project: { ...project, tracks } }
  }
  const { from, to } = edit
  const count = Math.ceil(projectDuration(project) / bar)
  if (![from, to].every(Number.isInteger) || from < 0 || to <= from || to > count) return { project, error: 'Select a valid range of bars.' }
  const a = from * bar, b = to * bar, span = b - a
  let cuts = [a, b]
  let shift: (at: number) => number | undefined = (at) => at >= a && at < b ? undefined : 0
  if (edit.type === 'moveBars') {
    if (!Number.isInteger(edit.target) || edit.target < 0 || edit.target + to - from > count) return { project, error: 'Choose a destination within the song’s bars.' }
    if (edit.target === from) return { project }
    const d = edit.target * bar
    cuts = d < a ? [d, a, b] : [a, b, d + span]
    shift = (at) => {
      if (at >= a && at < b) return d - a
      if (d < a && at >= d && at < a) return span
      if (d > a && at >= b && at < d + span) return -span
      return 0
    }
  }
  let changed = false
  const tracks = project.tracks.map((track) => {
    const moveEnvelope = edit.type === 'moveBars' && Boolean(track.automation?.length)
    if (!moveEnvelope && !track.clips.some((clip) => {
      if (edit.type === 'deleteBars') return overlaps(clip.start, clipEnd(clip), a, b)
      const d = edit.target * bar
      return overlaps(clip.start, clipEnd(clip), Math.min(a, d), Math.max(b, d + span))
    })) return track
    changed = true
    const next = withClips(track, track.clips.flatMap((clip) => segments(clip, cuts, shift)))
    return moveEnvelope ? { ...next, automation: remapAutomation(track.automation!, cuts, shift, count * bar) } : next
  })
  return { project: changed ? { ...project, tracks } : project }
}

/** A compact guard against undo overwriting later arrangement edits. */
export function arrangementKey(project: StudioProject): string {
  return JSON.stringify(project.tracks.map((track) => [track.id, track.automation, track.clips.map((clip) => [
    clip.id, clip.start, clip.offset, clip.length, clip.fadeIn, clip.fadeOut, clip.activeTakeId,
    clip.takes.map((take) => take.id), activeTake(clip).id, clipLength(clip),
  ])]))
}
