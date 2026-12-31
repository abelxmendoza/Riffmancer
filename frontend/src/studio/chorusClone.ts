import { parseLyrics } from '../lyrics/analyze'
import { activeTake, clipEnd, newId, type Clip, type Pass, type Track } from './project'
import { cutClips, passesOf } from './bestLines'
import type { VoiceNote } from './voiceNotes'

export interface ChorusLine { index: number; text: string; start: number; end: number }
export interface ChorusRegion { id: number; name: string; start: number; end: number; lines: ChorusLine[] }
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** Use lyric onsets as anchors. Keep a short lead-in for breaths; never quantize the performance. */
export function chorusRegions(text: string, times: readonly number[], duration: number, notes: readonly VoiceNote[] = []): ChorusRegion[] {
  const sections = parseLyrics(text)
  if (!Number.isFinite(duration) || times.length !== sections.reduce((n, s) => n + s.lines.length, 0)
    || times.some((t, i) => !Number.isFinite(t) || t < 0 || t >= duration || (i > 0 && t <= times[i - 1]))) return []
  return sections.flatMap((section, sectionIndex) => {
    if (!/^(?:chorus|hook|refrain|coro)(?:\s*\d+|\s*[-–:].*)?$/i.test(section.name.trim()) || !section.lines.length) return []
    const lines = section.lines
    const intervals = lines.slice(1).map((line, i) => times[line.index] - times[lines[i].index]).sort((a, b) => a - b)
    const typical = Math.max(0.5, Math.min(8, intervals[Math.floor(intervals.length / 2)] ?? 2))
    const first = lines[0].index, last = lines[lines.length - 1].index
    const next = times[last + 1] ?? duration
    const vocalEnd = notes.filter(([a, b]) => b > times[last] && a < next).reduce((end, [, b]) => Math.max(end, b), times[last])
    const end = Math.min(duration, next - 0.15, vocalEnd > times[last] ? vocalEnd + 0.25 : times[last] + typical)
    const result = lines.map((line, i) => ({
      index: line.index, text: line.text, start: Math.max(0, times[line.index] - 0.2),
      end: i < lines.length - 1 ? Math.max(0, times[lines[i + 1].index] - 0.2) : end,
    }))
    if (end <= times[last] || result.some(line => line.end <= line.start)) return []
    return [{ id: sectionIndex, name: section.name, start: Math.max(0, times[first] - 0.2), end, lines: result }]
  })
}

export interface ChorusSource { id: string; label: string; clips: Clip[]; pass?: Pass }

/** Offer the audible comp and any single recorded pass that spans this chorus. */
export function chorusSources(track: Track, region: ChorusRegion): ChorusSource[] {
  const clips = track.clips.filter(c => c.start < region.end && clipEnd(c) > region.start)
  const sources: ChorusSource[] = clips.length ? [{ id: 'comp', label: 'Current picked lines', clips }] : []
  for (const pass of passesOf(track)) {
    if (pass.only !== undefined || pass.start > region.lines[0].start + 0.05 || pass.start + pass.take.duration < region.lines.at(-1)!.start + 0.1) continue
    sources.push({ id: pass.take.id, label: pass.take.name, pass, clips: [{
      id: 'source', start: Math.max(0, pass.start), offset: Math.max(0, -pass.start),
      length: pass.take.duration - Math.max(0, -pass.start), takes: [pass.take], activeTakeId: pass.take.id,
    }] })
  }
  return sources
}

export interface CloneTarget { id: number; name: string; start: number; status: 'ready' | 'occupied' | 'incompatible'; differentWords: boolean; reason?: string; clips: Clip[]; passes: Pass[] }
export interface ChorusPreview { sourceId: number; targets: CloneTarget[] }

/** Align each phrase to the destination's lyric onset, preserving its internal timing and pitch. */
export function previewChorus(track: Track, source: ChorusRegion, chosen: ChorusSource, regions: ChorusRegion[], replace = false, canTrim?: (clip: Clip, from: number, to: number) => boolean): ChorusPreview {
  const targets = regions.filter(r => r.id !== source.id).map((target): CloneTarget => {
    const differentWords = source.lines.some((line, i) => words(chosen.pass?.words?.[line.index] ?? line.text) !== words(target.lines[i]?.text ?? ''))
    const out: CloneTarget = { id: target.id, name: target.name, start: target.start, status: 'ready', differentWords, clips: [], passes: [] }
    const fail = (reason: string): CloneTarget => ({ ...out, status: 'incompatible', reason, clips: [], passes: [] })
    if (source.lines.length !== target.lines.length) return fail('Different number of lines')
    if (!replace && track.clips.some(c => c.start < target.end - 0.001 && clipEnd(c) > target.start + 0.001)) return { ...out, status: 'occupied', reason: 'Already has vocals' }
    for (let i = 0; i < source.lines.length; i++) {
      const from = source.lines[i], to = target.lines[i], delta = to.start - from.start
      for (const clip of chosen.clips) {
        const a = Math.max(from.start, clip.start), b = Math.min(from.end, clipEnd(clip))
        if (b - a < 0.05) continue
        const end = Math.min(b + delta, to.end)
        if (b + delta - to.end > 0.015 && !canTrim?.(clip, Math.max(a, to.end - delta), b))
          return fail('Phrase is longer than the destination timing')
        if (end - (a + delta) < 0.05) continue
        const original = activeTake(clip)
        const take = { ...original, id: newId('take'), name: original.name + ' · chorus copy', createdAt: Date.now() }
        const offset = clip.offset + a - clip.start
        const start = a + delta
        const text = chosen.pass?.words?.[from.index] ?? from.text
        out.clips.push({ id: newId('clip'), start, offset, length: end - start, takes: [take], activeTakeId: take.id,
          fadeIn: a === clip.start ? clip.fadeIn : undefined, fadeOut: b === clipEnd(clip) ? clip.fadeOut : undefined })
        out.passes.push({ start: start - offset, take, only: to.index, words: { [to.index]: text } })
      }
    }
    if (!out.clips.length) return fail('No picked audio in this chorus')
    // Require a recorded fragment for every source phrase.
    if (out.passes.some((_, i) => !Number.isFinite(out.passes[i].start)) ||
      target.lines.some(line => !out.passes.some(p => p.only === line.index))) return fail('Some source lines have no recording')
    return out
  })
  return { sourceId: source.id, targets }
}

/** Keep the previous takes available in the library even when replacing their timeline clips. */
export function applyChorus(track: Track, preview: ChorusPreview, regions: ChorusRegion[], ids: number[], replace: boolean): Track {
  const selected = preview.targets.filter(t => ids.includes(t.id) && t.status === 'ready')
  let clips = [...track.clips]
  const passes = passesOf(track)
  const touched = new Set<number>()
  for (const target of selected) {
    const region = regions.find(r => r.id === target.id)
    if (!region) continue
    if (!replace && clips.some(c => c.start < region.end - 0.001 && clipEnd(c) > region.start + 0.001)) continue
    if (replace) clips = cutClips(clips, region.start, region.end)
    clips.push(...target.clips)
    passes.push(...target.passes)
    region.lines.forEach(line => touched.add(line.index))
  }
  const picks = Object.fromEntries(Object.entries(track.picks ?? {}).filter(([line]) => !touched.has(Number(line))))
  return { ...track, clips: clips.sort((a, b) => a.start - b.start), passes, picks }
}
