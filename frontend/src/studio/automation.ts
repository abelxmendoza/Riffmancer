import { projectDuration, type StudioProject, type Track } from './project'

/**
 * Volume automation: points in time that ride a track's level up and down on top of its fader
 * (a fade at the end, the beat ducking under a spoken part, the vocal pushed up in a chorus).
 * Values are dB offsets; between points the level moves in a straight line (in dB).
 */

export interface AutoPoint {
  /** Seconds on the timeline. */
  time: number
  /** dB added to the fader. 0 = unchanged. */
  db: number
}

export const AUTO_MIN_DB = -60
export const AUTO_MAX_DB = 6

const clampDb = (db: number) => Math.max(AUTO_MIN_DB, Math.min(AUTO_MAX_DB, Math.round(db * 10) / 10))

/** The dB offset at a time. No points means no change. */
export function autoValueAt(points: AutoPoint[] | undefined, time: number): number {
  if (!points?.length) return 0
  if (time <= points[0].time) return points[0].db
  const last = points[points.length - 1]
  if (time >= last.time) return last.db
  for (let index = 1; index < points.length; index++) {
    const b = points[index]
    if (time > b.time) continue
    const a = points[index - 1]
    const span = b.time - a.time
    return span <= 0 ? b.db : a.db + ((b.db - a.db) * (time - a.time)) / span
  }
  return last.db
}

const sorted = (points: AutoPoint[]) => [...points].sort((a, b) => a.time - b.time)

/** Adds a point (or moves the one already within 50 ms of it). */
export function setAutoPoint(points: AutoPoint[] | undefined, point: AutoPoint): AutoPoint[] {
  const next = { time: Math.max(0, point.time), db: clampDb(point.db) }
  return sorted([...(points ?? []).filter((existing) => Math.abs(existing.time - next.time) > 0.05), next])
}

export function moveAutoPoint(points: AutoPoint[], index: number, point: AutoPoint): AutoPoint[] {
  const others = points.filter((_, at) => at !== index)
  return setAutoPoint(others, point)
}

export function removeAutoPoint(points: AutoPoint[], index: number): AutoPoint[] {
  return points.filter((_, at) => at !== index)
}

/**
 * Ramps the level from `from` to `to` seconds, reaching `db` and holding it until `hold` (if
 * given), then returning to where it was. The level outside the range is kept as it was.
 */
export function rampAutomation(points: AutoPoint[] | undefined, range: { from: number; to: number; db: number; hold?: number; back?: number }): AutoPoint[] {
  const { from, to, db } = range
  const before = autoValueAt(points, from)
  const end = range.hold ?? to
  const after = autoValueAt(points, (range.back ?? end) + 0.001)
  let next = (points ?? []).filter((point) => point.time < from - 0.001 || point.time > (range.back ?? end) + 0.001)
  next = setAutoPoint(next, { time: from, db: before })
  next = setAutoPoint(next, { time: to, db })
  if (range.hold !== undefined) next = setAutoPoint(next, { time: range.hold, db })
  if (range.back !== undefined) next = setAutoPoint(next, { time: range.back, db: after })
  return next
}

/** Value steps for an offline render, one per `step` seconds (the engine ramps between them). */
export function autoSteps(points: AutoPoint[] | undefined, duration: number, step = 0.02): { time: number; gain: number }[] {
  if (!points?.length) return []
  const out: { time: number; gain: number }[] = []
  for (let time = 0; time <= duration + step; time += step) out.push({ time, gain: dbToGain(autoValueAt(points, time)) })
  return out
}

export const dbToGain = (db: number) => (db <= AUTO_MIN_DB ? 0 : 10 ** (db / 20))

// ---- Words ----

/** "1:20" → 80, "45s" → 45, "90 seconds" → 90. */
export function parseClock(text: string): number | undefined {
  const clock = text.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])
  const seconds = text.match(/^(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?)?$/)
  return seconds ? Number(seconds[1]) : undefined
}

export interface AutomationAsk {
  /** Words naming the track ("vocal", "beat", "instrumental", "everything"). */
  track: string
  kind: 'fadeOut' | 'fadeIn' | 'ride' | 'clear'
  from?: number
  to?: number
  db?: number
  seconds?: number
}

const TIME = String.raw`(\d+:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:s|sec|secs|seconds?)\b)`

/**
 * "fade out the beat at the end over 8 seconds", "fade the song out", "turn the vocal up 3 dB
 * from 1:00 to 1:30", "duck the instrumental 6 dB from 0:40 to 0:55", "clear the automation".
 */
export function parseAutomationAsk(text: string): AutomationAsk | undefined {
  const lower = text.toLowerCase()
  const trackWord = lower.match(/\b(?:the |my )?(lead vocals?|vocals?|voice|doubles?|harmon(?:y|ies)|ad-?libs?|beat|instrumental|music|backing( track)?|song|mix|everything|whole thing|track \d+)\b/)?.[1] ?? 'everything'
  const range = lower.match(new RegExp(`\\bfrom ${TIME} to ${TIME}`))
  const from = range ? parseClock(range[1].trim()) : undefined
  const to = range ? parseClock(range[2].trim()) : undefined
  const over = lower.match(new RegExp(`\\bover ${TIME}`))
  const seconds = over ? parseClock(over[1].trim()) : undefined
  const db = Number(lower.match(/(\d+(?:\.\d+)?)\s*db\b/)?.[1]) || undefined
  if (/\b(clear|remove|reset|delete|kill)\b.*\bautomation\b/.test(lower)) return { track: trackWord, kind: 'clear' }
  if (/\bfade(s|d)?\b.*\bout\b|\bfade[- ]?out\b/.test(lower) && !/\bclip\b/.test(lower)) return { track: trackWord, kind: 'fadeOut', from, to, seconds }
  if (/\bfade(s|d)?\b.*\bin\b|\bfade[- ]?in\b/.test(lower) && /\b(song|beat|instrumental|music|everything|mix|start|beginning)\b/.test(lower)) return { track: trackWord, kind: 'fadeIn', from, to, seconds }
  const up = /\b(up|louder|boost|push|raise|lift)\b/.test(lower)
  const down = /\b(down|quieter|duck|lower|dip|cut)\b/.test(lower)
  if ((up || down) && range && /\b(turn|bring|ride|duck|push|automate|make|raise|lower|dip|boost|lift)\b/.test(lower)) {
    return { track: trackWord, kind: 'ride', from, to, db: (down ? -1 : 1) * (db ?? (down ? 6 : 3)) }
  }
  return undefined
}

// ---- Applying an ask to a project ----

/** The tracks an ask names: vocals, the beat, one track by number, or everything. */
export function tracksFor(project: StudioProject, words: string): Track[] {
  const number = words.match(/track (\d+)/)?.[1]
  if (number) return project.tracks.slice(Number(number) - 1, Number(number))
  if (/lead/.test(words)) return project.tracks.filter((track) => track.kind === 'vocal' && track.role === 'lead')
  if (/double/.test(words)) return project.tracks.filter((track) => track.role === 'double')
  if (/harmon/.test(words)) return project.tracks.filter((track) => track.role === 'harmony')
  if (/ad-?lib/.test(words)) return project.tracks.filter((track) => track.role === 'ad-lib')
  if (/vocal|voice/.test(words)) return project.tracks.filter((track) => track.kind === 'vocal')
  if (/beat|instrumental|music|backing/.test(words)) return project.tracks.filter((track) => track.kind === 'instrumental')
  return project.tracks
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Applies a spoken automation ask. Returns the new project and what was done, in words. */
export function applyAutomationAsk(project: StudioProject, ask: AutomationAsk): { project: StudioProject; said: string } {
  const targets = tracksFor(project, ask.track).filter((track) => ask.kind === 'clear' || track.clips.length)
  if (!targets.length) return { project, said: ask.kind === 'clear' ? 'There was no automation to clear.' : 'Those tracks have nothing on them yet, so there is nothing to automate.' }
  const end = projectDuration(project)
  const ids = new Set(targets.map((track) => track.id))
  const names = targets.length === project.tracks.length ? 'the whole song' : targets.map((track) => track.name).join(', ')
  let change: (points: AutoPoint[] | undefined) => AutoPoint[] | undefined
  let said: string
  switch (ask.kind) {
    case 'clear':
      change = () => undefined
      said = `Cleared the volume automation on ${names}.`
      break
    case 'fadeOut': {
      const to = ask.to ?? end
      const from = ask.from ?? Math.max(0, to - (ask.seconds ?? 6))
      change = (points) => {
        const kept = (points ?? []).filter((point) => point.time < from - 0.001)
        return setAutoPoint(setAutoPoint(kept, { time: from, db: autoValueAt(points, from) }), { time: to, db: AUTO_MIN_DB })
      }
      said = `Faded out ${names} from ${clock(from)} to ${clock(to)}.`
      break
    }
    case 'fadeIn': {
      const from = ask.from ?? 0
      const to = ask.to ?? from + (ask.seconds ?? 4)
      change = (points) => {
        const kept = (points ?? []).filter((point) => point.time > to + 0.001)
        return setAutoPoint(setAutoPoint(kept, { time: from, db: AUTO_MIN_DB }), { time: to, db: autoValueAt(points, to + 0.001) })
      }
      said = `Faded in ${names} from ${clock(from)} to ${clock(to)}.`
      break
    }
    case 'ride': {
      const from = ask.from ?? 0
      const to = ask.to ?? end
      const db = ask.db ?? 3
      const glide = Math.min(0.4, (to - from) / 4)
      change = (points) => rampAutomation(points, { from: Math.max(0, from - glide), to: from, db, hold: to, back: to + glide })
      said = `${db < 0 ? 'Turned' : 'Pushed'} ${names} ${db < 0 ? 'down' : 'up'} ${Math.abs(db)} dB from ${clock(from)} to ${clock(to)}.`
      break
    }
  }
  return {
    project: { ...project, updatedAt: Date.now(), tracks: project.tracks.map((track) => (ids.has(track.id) ? { ...track, automation: change(track.automation)?.length ? change(track.automation) : undefined } : track)) },
    said,
  }
}
