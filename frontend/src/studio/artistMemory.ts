import type { SongAssessment } from './analysis/songDissection'

/**
 * Artist Memory / World + catalog importers (Spotify / BandLab / DistroKid).
 *
 * The artist's own catalog — songs, lyrics they paste, artwork palette, themes,
 * eras, motifs — distilled into a style profile Fret can use to suggest the next
 * song/lyrics/arrangement/artwork direction: consistent with their world, but
 * evolving, and warned when it repeats itself. Album concept + sequencing gaps.
 *
 * Privacy: own uploads/exports only, stored locally by the caller, export/delete
 * are first-class. This is memory, not model training — nothing here trains
 * anything, and copy must never claim it does. Importers parse guided exports /
 * legal API responses the artist provides; no credentials are handled here and
 * no lyrics are scraped. Imports land as a preview the artist approves.
 */

export interface CatalogSong {
  id: string
  title: string
  source: 'spotify' | 'bandlab' | 'distrokid' | 'upload' | 'manual'
  isrc?: string
  durationSeconds?: number
  releaseDate?: string
  artworkUrl?: string
  /** Dominant artwork colours as hex, when extracted from the artist's own art. */
  palette?: string[]
  lyrics?: string
  themes?: string[]
  era?: string
  bpm?: number
  keyLabel?: string
  energy?: number
  assessmentCard?: string
}

export interface ArtistMemory {
  format: 'riffmancer-artist-memory'
  version: 1
  artistName: string
  songs: CatalogSong[]
  updatedAt: string
}

export const emptyMemory = (artistName = ''): ArtistMemory => ({
  format: 'riffmancer-artist-memory', version: 1, artistName, songs: [], updatedAt: new Date(0).toISOString(),
})

const normalizeTitle = (title: string) => title.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9áéíóúñ]+/g, ' ').trim()

/** Same song across platforms: ISRC wins, else normalized title + close duration. */
export function dedupeCatalog(songs: CatalogSong[]): { songs: CatalogSong[]; merged: number } {
  const kept: CatalogSong[] = []
  let merged = 0
  for (const song of songs) {
    const twin = kept.find((k) =>
      (song.isrc && k.isrc && song.isrc === k.isrc) ||
      (normalizeTitle(song.title) === normalizeTitle(k.title) &&
        (song.durationSeconds === undefined || k.durationSeconds === undefined ||
          Math.abs(song.durationSeconds - k.durationSeconds) <= 4)))
    if (!twin) { kept.push({ ...song }); continue }
    merged++
    twin.isrc = twin.isrc ?? song.isrc
    twin.durationSeconds = twin.durationSeconds ?? song.durationSeconds
    twin.releaseDate = twin.releaseDate ?? song.releaseDate
    twin.artworkUrl = twin.artworkUrl ?? song.artworkUrl
    twin.palette = twin.palette ?? song.palette
    twin.lyrics = twin.lyrics ?? song.lyrics
    twin.themes = [...new Set([...(twin.themes ?? []), ...(song.themes ?? [])])]
    twin.era = twin.era ?? song.era
    twin.bpm = twin.bpm ?? song.bpm
    twin.keyLabel = twin.keyLabel ?? song.keyLabel
  }
  return { songs: kept, merged }
}

export interface ImportPreview { songs: CatalogSong[]; duplicatesMerged: number; source: CatalogSong['source']; note: string }

const preview = (songs: CatalogSong[], source: CatalogSong['source'], note: string): ImportPreview => {
  const { songs: deduped, merged } = dedupeCatalog(songs)
  return { songs: deduped, duplicatesMerged: merged, source, note }
}

/** Spotify Web API artist-albums/tracks JSON (legal API, metadata + artwork only). */
export function parseSpotifyCatalog(json: string): ImportPreview {
  const data = JSON.parse(json) as { items?: unknown[]; tracks?: { items?: unknown[] } }
  const items = (data.items ?? data.tracks?.items ?? []) as Record<string, unknown>[]
  const songs: CatalogSong[] = []
  for (const item of items) {
    const album = (item.album ?? item) as Record<string, unknown>
    const images = (album.images ?? []) as { url?: string }[]
    const external = (item.external_ids ?? {}) as { isrc?: string }
    if (typeof item.name !== 'string') continue
    songs.push({
      id: `spotify-${String(item.id ?? normalizeTitle(item.name))}`,
      title: item.name, source: 'spotify', isrc: external.isrc,
      durationSeconds: typeof item.duration_ms === 'number' ? Math.round(item.duration_ms / 1000) : undefined,
      releaseDate: typeof album.release_date === 'string' ? album.release_date : undefined,
      artworkUrl: images[0]?.url,
    })
  }
  return preview(songs, 'spotify', 'Spotify metadata + artwork only. No lyrics are fetched or scraped; paste your own lyrics per song if you want lyric memory.')
}

function parseCsv(text: string): Record<string, string>[] {
  const rows = text.trim().split(/\r?\n/).filter(Boolean)
  if (rows.length < 2) return []
  const split = (row: string) => row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.trim().replace(/^"|"$/g, ''))
  const headers = split(rows[0]).map((h) => h.toLowerCase())
  return rows.slice(1).map((row) => Object.fromEntries(split(row).map((cell, i) => [headers[i] ?? `col${i}`, cell])))
}

const pick = (row: Record<string, string>, keys: string[]) => keys.map((k) => row[k]).find(Boolean)

/** DistroKid release export CSV: title, ISRC, release date, artwork link. */
export function parseDistroKidCatalog(csv: string): ImportPreview {
  const songs = parseCsv(csv).flatMap((row): CatalogSong[] => {
    const title = pick(row, ['title', 'song title', 'track title', 'release title'])
    if (!title) return []
    return [{
      id: `distrokid-${pick(row, ['isrc']) ?? normalizeTitle(title)}`,
      title, source: 'distrokid', isrc: pick(row, ['isrc']),
      releaseDate: pick(row, ['release date', 'date', 'released']),
      artworkUrl: pick(row, ['artwork', 'artwork url', 'cover', 'cover art']),
      durationSeconds: Number(pick(row, ['duration', 'length'])) || undefined,
    }]
  })
  return preview(songs, 'distrokid', 'DistroKid release metadata + ISRCs. Guided export — no DistroKid credentials are asked for or stored.')
}

/** BandLab project export (JSON list or CSV): projects/stems the artist exported. */
export function parseBandLabCatalog(text: string): ImportPreview {
  let songs: CatalogSong[] = []
  try {
    const data = JSON.parse(text) as { projects?: Record<string, unknown>[] } | Record<string, unknown>[]
    const items = Array.isArray(data) ? data : data.projects ?? []
    songs = items.flatMap((item): CatalogSong[] => typeof item.name === 'string' || typeof item.title === 'string'
      ? [{
          id: `bandlab-${String(item.id ?? normalizeTitle(String(item.name ?? item.title)))}`,
          title: String(item.name ?? item.title), source: 'bandlab',
          durationSeconds: typeof item.duration === 'number' ? item.duration : undefined,
          artworkUrl: typeof item.artwork === 'string' ? item.artwork : undefined,
          bpm: typeof item.bpm === 'number' ? item.bpm : undefined,
          keyLabel: typeof item.key === 'string' ? item.key : undefined,
        }]
      : [])
  } catch {
    songs = parseCsv(text).flatMap((row): CatalogSong[] => {
      const title = pick(row, ['name', 'title', 'project'])
      return title ? [{ id: `bandlab-${normalizeTitle(title)}`, title, source: 'bandlab', bpm: Number(pick(row, ['bpm', 'tempo'])) || undefined }] : []
    })
  }
  return preview(songs, 'bandlab', 'BandLab projects/stems from your own export. Upload the audio itself in Studio to dissect a song.')
}

/** Dominant colours from the artist's own artwork pixels (RGBA array). */
export function paletteFromPixels(rgba: Uint8ClampedArray, count = 5): string[] {
  const buckets = new Map<string, number>()
  for (let i = 0; i + 3 < rgba.length; i += 16) {
    const [r, g, b, a] = [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]]
    if (a < 128) continue
    const key = [r, g, b].map((v) => Math.round(v / 32) * 32).join(',')
    buckets.set(key, (buckets.get(key) ?? 0) + 1)
  }
  return [...buckets.entries()].sort((a, b) => b[1] - a[1]).slice(0, count)
    .map(([key]) => '#' + key.split(',').map((v) => Math.min(255, Number(v)).toString(16).padStart(2, '0')).join(''))
}

export interface StyleProfile {
  songCount: number
  eras: string[]
  topThemes: { theme: string; songs: number }[]
  motifs: string[]
  palette: string[]
  tempoRange?: string
  keys: string[]
  summary: string
}

export function styleProfile(memory: ArtistMemory): StyleProfile {
  const songs = memory.songs
  const themeCounts = new Map<string, number>()
  for (const song of songs) for (const theme of song.themes ?? []) themeCounts.set(theme, (themeCounts.get(theme) ?? 0) + 1)
  const words = new Map<string, number>()
  for (const song of songs) {
    for (const word of `${song.title} ${song.lyrics ?? ''}`.toLowerCase().replace(/[^a-záéíóúñ\s]/g, '').split(/\s+/)) {
      if (word.length >= 5) words.set(word, (words.get(word) ?? 0) + 1)
    }
  }
  const bpms = songs.map((s) => s.bpm).filter((b): b is number => !!b)
  const palette = [...new Set(songs.flatMap((s) => s.palette ?? []))].slice(0, 8)
  const topThemes = [...themeCounts.entries()].map(([theme, n]) => ({ theme, songs: n })).sort((a, b) => b.songs - a.songs)
  return {
    songCount: songs.length,
    eras: [...new Set(songs.map((s) => s.era).filter((e): e is string => !!e))],
    topThemes,
    motifs: [...words.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w),
    palette,
    tempoRange: bpms.length ? `${Math.min(...bpms)}–${Math.max(...bpms)} BPM` : undefined,
    keys: [...new Set(songs.map((s) => s.keyLabel).filter((k): k is string => !!k))],
    summary: songs.length
      ? `${songs.length} songs${topThemes.length ? `, themes: ${topThemes.slice(0, 3).map((t) => t.theme).join('/')}` : ''}${bpms.length ? `, ${Math.min(...bpms)}–${Math.max(...bpms)} BPM` : ''}${palette.length ? `, palette ${palette.slice(0, 3).join(' ')}` : ''}. Memory only — nothing is trained on this.`
      : 'No catalog yet — import Spotify/BandLab/DistroKid or add songs by hand.',
  }
}

/** Repetition guard: does a new idea just re-make an old song? */
export function repetitionCheck(memory: ArtistMemory, idea: { title?: string; themes?: string[]; bpm?: number }): string[] {
  const warnings: string[] = []
  if (idea.title && memory.songs.some((s) => normalizeTitle(s.title) === normalizeTitle(idea.title!))) {
    warnings.push(`Title "${idea.title}" already exists in your catalog — rename or make it a deliberate sequel.`)
  }
  const themeSongs = memory.songs.filter((s) => (idea.themes ?? []).some((t) => s.themes?.includes(t)))
  if (idea.themes?.length && themeSongs.length >= Math.max(3, memory.songs.length * 0.6)) {
    warnings.push(`Themes ${idea.themes.join('/')} already cover ${themeSongs.length} of ${memory.songs.length} songs — twist one element so it evolves instead of repeating.`)
  }
  if (idea.bpm && memory.songs.filter((s) => s.bpm && Math.abs(s.bpm - idea.bpm!) <= 3).length >= 3) {
    warnings.push(`Three+ songs already sit at ~${idea.bpm} BPM — move 6–10 BPM or change the groove.`)
  }
  return warnings
}

/** Fret's next-song direction from the artist's world: consistent, evolving. */
export function nextSongDirection(memory: ArtistMemory, latest?: SongAssessment): string {
  const profile = styleProfile(memory)
  const warnings = repetitionCheck(memory, { themes: profile.topThemes.slice(0, 1).map((t) => t.theme) })
  return [
    `Fret brief — ${memory.artistName || 'your'} world: ${profile.summary}`,
    profile.motifs.length ? `Motifs to echo once (not copy): ${profile.motifs.slice(0, 4).join(', ')}.` : '',
    profile.palette.length ? `Artwork direction: stay in ${profile.palette.slice(0, 3).join(' / ')}, introduce one new accent colour for the new era.` : 'Artwork: pick a palette and reuse it across the era so releases read as one world.',
    latest ? latest.nextSongBrief : 'Dissect your latest song and this brief gets specific (tempo, range, hook, structure).',
    ...warnings.map((w) => `⚠ ${w}`),
    'Consistent but evolving: keep the signature, change one load-bearing element per song (tempo, texture, theme angle, or vocal treatment).',
  ].filter(Boolean).join('\n')
}

export interface AlbumGap { slot: string; why: string }

/** Album concept sequencing: energy arc + missing slots. */
export function albumSequencing(memory: ArtistMemory): { order: CatalogSong[]; gaps: AlbumGap[] } {
  const order = [...memory.songs].sort((a, b) => (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''))
  const energies = order.map((s) => s.energy ?? 50)
  const gaps: AlbumGap[] = []
  if (order.length < 6) gaps.push({ slot: 'album length', why: `${order.length} songs — an album arc usually needs 8–12; treat this as an EP or write ${8 - order.length} more.` })
  if (energies.length && Math.max(...energies) < 75) gaps.push({ slot: 'peak anthem', why: 'No high-energy peak song — the album needs one chorus built for a room.' })
  if (energies.length && Math.min(...energies) > 40) gaps.push({ slot: 'quiet moment', why: 'No low-energy/ballad slot — contrast makes the peaks hit harder.' })
  if (!order.some((s) => (s.themes ?? []).includes('love'))) gaps.push({ slot: 'heart song', why: 'No love/heart theme in the catalog — one vulnerable song widens the world.' })
  const eras = new Set(order.map((s) => s.era).filter(Boolean))
  if (order.length >= 6 && eras.size <= 1) gaps.push({ slot: 'era marker', why: 'Everything reads as one era — sequence a turning-point song or split into two chapters.' })
  return { order, gaps }
}

export const exportMemory = (memory: ArtistMemory): string => JSON.stringify(memory, null, 2)

export function importMemory(json: string): ArtistMemory {
  const parsed = JSON.parse(json) as Partial<ArtistMemory>
  if (parsed.format !== 'riffmancer-artist-memory' || !Array.isArray(parsed.songs)) {
    throw new Error('Not a Riffmancer artist-memory file.')
  }
  const { songs } = dedupeCatalog(parsed.songs as CatalogSong[])
  return { format: 'riffmancer-artist-memory', version: 1, artistName: String(parsed.artistName ?? ''), songs, updatedAt: new Date().toISOString() }
}

/** Approve a preview into memory (dedupe against what's already there). */
export function approveImport(memory: ArtistMemory, previewSongs: CatalogSong[]): { memory: ArtistMemory; added: number; merged: number } {
  const before = memory.songs.length
  const { songs, merged } = dedupeCatalog([...memory.songs, ...previewSongs])
  return {
    memory: { ...memory, songs, updatedAt: new Date().toISOString() },
    added: songs.length - before, merged,
  }
}

export const deleteMemory = (memory: ArtistMemory): ArtistMemory => emptyMemory(memory.artistName)
