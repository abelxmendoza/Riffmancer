import { partOf } from '../rehearse/parts'
import type { PackEntry } from './pack'
import { stemKind } from './sunoSong'
import type { StudioProject, Track } from './project'

/** Files that are one instrument each. Already-mixed instrumentals and the singers stay out. */
export function bandStems(entries: readonly PackEntry[]): PackEntry[] {
  return entries.filter((entry) => stemKind(entry.name) === 'band' && !/\b(instrumental|no vocals?|karaoke|backing track)\b/i.test(entry.name.replace(/[_-]+/g, ' ')))
}

/** A short track name: "Drums" rather than "Song Title (Drums).wav". */
export function stemName(file: string): string {
  const part = partOf(file)?.name
  if (part) return part
  const base = file.split('/').pop()!.replace(/\.[^.]+$/, '')
  return base.match(/\(([^)]+)\)\s*$/)?.[1] ?? base.split(/\s[–-]\s/).pop() ?? base
}

/** The Sing setup's single band track: everything that isn't a vocal track or one of the AI singers. */
export function mixedBand(project: StudioProject): Track | undefined {
  const band = project.tracks.filter((track) => track.kind !== 'vocal' && track.id !== project.sing?.guideId && track.id !== project.sing?.backingId)
  return band.length === 1 && band[0].clips.length === 1 ? band[0] : undefined
}

/**
 * Puts the stem tracks where the mixed band was, at its level, and takes the mixed band out,
 * so the song sounds the same but each instrument has its own track.
 */
export function swapInStems(project: StudioProject, bandId: string, stemIds: readonly string[]): StudioProject {
  const band = project.tracks.find((track) => track.id === bandId)
  if (!band) return project
  const stems = stemIds.map((id) => project.tracks.find((track) => track.id === id)).filter((track): track is Track => Boolean(track))
    .map((track) => ({ ...track, volume: band.volume, mute: band.mute, pan: band.pan }))
  const rest = project.tracks.filter((track) => !stemIds.includes(track.id))
  return { ...project, tracks: rest.flatMap((track) => (track.id === bandId ? stems : [track])), updatedAt: Date.now() }
}
