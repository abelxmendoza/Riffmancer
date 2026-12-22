import { commit, currentVersion, loadHistory, saveHistory } from '../song/history'
import { sectionName, type SongSpec } from '../song/spec'
import { lyricLines, withSectionLyrics } from '../song/songLyrics'

/**
 * The lyric sheet: the song's lyrics, one block per section, that Fret's chat writes into and the
 * Lyrics page finalizes. Whichever page owns the song (Create, the Lyrics page) registers itself so
 * an edit from the chat lands in its undo history; anywhere else, the edit goes straight to storage.
 */

export interface SongEditor {
  get: () => SongSpec | undefined
  set: (song: SongSpec, note: string) => void
}

let editor: SongEditor | undefined
const listeners = new Set<() => void>()

export function registerSongEditor(next: SongEditor): () => void {
  editor = next
  return () => { if (editor === next) editor = undefined }
}

export function sheetSong(): SongSpec | undefined {
  return editor ? editor.get() : currentVersion(loadHistory())?.song
}

export function editSheetSong(song: SongSpec, note: string) {
  if (editor) editor.set(song, note)
  else saveHistory(commit(loadHistory(), song, note, true))
  listeners.forEach((listener) => listener())
}

export function onSheetChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The section a request names ("verse 2", "the chorus", "hook", "bridge"), else undefined. */
export function findSection(song: SongSpec, text: string): number | undefined {
  const lower = text.toLowerCase().replace(/\bhook\b/g, 'chorus').replace(/\bpre-?chorus\b/g, 'pre-chorus')
  const names = song.sections.map((_, index) => sectionName(song, index).toLowerCase())
  // Longest names first, so "verse 2" wins over "verse".
  const order = names.map((name, index) => ({ name, index })).sort((a, b) => b.name.length - a.name.length)
  for (const { name, index } of order) if (new RegExp(`\\b${name.replace(/[-]/g, '\\-')}\\b`).test(lower)) return index
  for (const { name, index } of [...order].sort((a, b) => a.index - b.index)) {
    const kind = name.replace(/\s*\d+$/, '')
    if (new RegExp(`\\b${kind}\\b`).test(lower)) return index
  }
  return undefined
}

/** The first section with no words yet, preferring verses, for "save this". */
export function nextEmptySection(song: SongSpec, kind?: string): number {
  const empty = song.sections.map((section, index) => ({ section, index })).filter(({ section }) => !section.lyrics?.trim() && section.kind !== 'intro' && section.kind !== 'outro')
  const match = kind ? empty.find(({ section }) => section.kind === kind) : undefined
  return (match ?? empty[0])?.index ?? song.sections.findIndex((section) => section.kind !== 'intro')
}

/** Adds lines to a section (after what's there), or replaces its words. */
export function saveToSection(song: SongSpec, index: number, text: string, replace = false): SongSpec {
  const before = song.sections[index]?.lyrics?.trim()
  const next = replace || !before ? text.trim() : `${before}\n${text.trim()}`
  return withSectionLyrics(song, index, next)
}

/** Swaps one line wherever it appears on the sheet; false if the line isn't there. */
export function replaceLine(song: SongSpec, from: string, to: string): SongSpec | undefined {
  const target = from.trim().toLowerCase()
  let found = false
  let next = song
  song.sections.forEach((section, index) => {
    const lines = lyricLines(section.lyrics)
    if (!lines.some((line) => line.toLowerCase() === target)) return
    found = true
    next = withSectionLyrics(next, index, lines.map((line) => (line.toLowerCase() === target ? to : line)).join('\n'))
  })
  return found ? next : undefined
}

/** A line by number in a section (1-based), for "fix line 2 of the chorus". */
export function lineAt(song: SongSpec, index: number, number: number): string | undefined {
  return lyricLines(song.sections[index]?.lyrics).filter(Boolean)[number - 1]
}

/** The sheet as plain text: section headings and their lines. */
export function sheetText(song: SongSpec): string {
  return song.sections
    .map((section, index) => (section.lyrics?.trim() ? `[${sectionName(song, index)}]\n${section.lyrics.trim()}` : ''))
    .filter(Boolean)
    .join('\n\n')
}
