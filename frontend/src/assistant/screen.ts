import type { Route } from '../lib/route'
import { clock } from '../studio/timing'
import { readScreenNote, readStudioView, type ScreenNote, type StudioView } from './bus'

/**
 * What Fret can see on the screen right now, so "this line" or "here" means what the person is
 * looking at, and a chat stays with the song it's about.
 */
export interface Screen {
  /** Messages are kept per chat: one for each song, and one for when no song is open. */
  scope: string
  /** The chat's name: the song's, or "No song yet". */
  chat: string
  /** Short, for the line above the chat: "Sing · Night Drive · Finish". */
  label: string
  /** The details, for an AI model. */
  context: Record<string, unknown>
}

/** The one chat for everything before a song is open, on any page. */
export const NO_SONG = 'no-song'

const PAGE_NAMES: Partial<Record<Route, string>> = {
  home: 'Home', create: 'Make', riff: 'Riff Lab', studio: 'Studio', player: 'Player', live: 'Live', workstation: 'Keys',
  library: 'Library', status: 'What’s not done', learn: 'Learn', lyrics: 'Lyrics', instruments: 'Instruments', practice: 'Practice', account: 'Account',
}

export function describeScreen(route: Route, view: StudioView | undefined = readStudioView(), note: ScreenNote = readScreenNote()): Screen {
  const page = PAGE_NAMES[route] ?? route
  if (route !== 'studio' || !view?.song || view.settingUp) {
    return { scope: NO_SONG, chat: 'No song yet', label: route === 'studio' ? 'Studio · no song open' : page, context: { page, song: 'none open yet' } }
  }
  const mode = view.mode === 'full' ? 'Full Studio' : 'Sing'
  const at = view.position ?? 0
  const sung = view.mode !== 'full' && note.card ? note.card : undefined
  const label = [mode, view.song, ...(sung ? [`“${sung.line}”`] : note.panel && view.mode !== 'full' ? [note.panel] : [])].join(' · ')
  const groups = new Map<string, string[]>()
  for (const track of view.tracks ?? []) if (track.group) groups.set(track.group, [...(groups.get(track.group) ?? []), track.name])
  const context: Record<string, unknown> = {
    page: mode,
    song: view.song,
    playhead: clock(at),
    ...(view.duration && { length: clock(view.duration) }),
    playing: view.playing,
    recording: view.recording,
    takes: view.takes,
    finished_vocal: view.finish ?? 'no',
    ...(view.mode !== 'full' && note.showing && { lyric_on_screen: note.showing }),
    ...(view.mode !== 'full' && note.panel && { open_panel: note.panel }),
    ...(sung && { line_card_open: { line: sung.line, at: clock(sung.at), ...(sung.part && { part: sung.part }) } }),
    ...(view.tracks?.length && { tracks: view.tracks.filter((track) => !track.group).map((track) => `${track.name}${track.muted ? ' (muted)' : ''}`) }),
    ...(groups.size && { track_groups: Object.fromEntries(groups) }),
    ...(view.busy && { working_on: view.busy }),
  }
  return { scope: `song:${view.projectId ?? view.song}`, chat: view.song, label, context }
}
