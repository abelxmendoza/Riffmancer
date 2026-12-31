import { partOf } from '../rehearse/parts'
import type { PackEntry } from './pack'
import { namesAnInstrument, stemKind } from './sunoSong'
import type { StudioProject, Track } from './project'

/** Files that are one instrument each. Already-mixed instrumentals and the singers stay out. */
export function bandStems(entries: readonly PackEntry[]): PackEntry[] {
  return entries.filter((entry) => stemKind(entry.name) === 'band' && !/\b(instrumental|no vocals?|karaoke|backing track)\b/i.test(entry.name.replace(/[_-]+/g, ' ')))
}

/**
 * The files to split from. A loose file that doesn't name an instrument is a finished song (setup leaves it
 * out of the band too), so it's skipped whenever a zip of stems came with it or it says nothing of an instrument.
 */
export function stemFiles(files: readonly File[]): File[] {
  return files.filter((file) => /\.zip$/i.test(file.name) || namesAnInstrument(file.name))
}

/** dB that brings the stems' sum to the mixed band's level, which setup may have turned down to keep it from clipping. */
export function matchLevel(band: Float32Array, stems: readonly Float32Array[]): number {
  let own = 0, sum = 0
  for (let i = 0; i < band.length; i += 8) {
    let total = 0
    for (const stem of stems) total += stem[i] ?? 0
    own += band[i] * band[i]
    sum += total * total
  }
  if (!own || !sum) return 0
  return Math.max(-12, Math.min(6, Math.round(10 * Math.log10(own / sum) * 2) / 2))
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
export function swapInStems(project: StudioProject, bandId: string, stemIds: readonly string[], trimDb = 0): StudioProject {
  const band = project.tracks.find((track) => track.id === bandId)
  if (!band) return project
  const stems = stemIds.map((id) => project.tracks.find((track) => track.id === id)).filter((track): track is Track => Boolean(track))
    .map((track) => ({ ...track, volume: band.volume + trimDb, mute: band.mute, pan: band.pan, group: band.name || 'Band' }))
  const rest = project.tracks.filter((track) => !stemIds.includes(track.id))
  return { ...project, tracks: rest.flatMap((track) => (track.id === bandId ? stems : [track])), updatedAt: Date.now() }
}
