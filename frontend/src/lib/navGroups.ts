import type { Route } from './route'

/** The four things you do in Riffmancer, and the pages under each. The first page is where the tab goes. */
export interface NavGroup {
  id: 'sing' | 'learn' | 'make' | 'listen'
  label: string
  pages: { route: Route; label: string; about: string }[]
}

export const NAV_GROUPS: NavGroup[] = [
  { id: 'sing', label: 'Sing', pages: [
    { route: 'studio', label: 'Studio', about: 'Sing a Suno song yourself, or record vocals over any beat' },
  ] },
  { id: 'learn', label: 'Learn', pages: [
    { route: 'learn', label: 'Your part', about: 'Tab, notes and drums for a Suno song, with the real track' },
    { route: 'riff', label: 'Riff Lab', about: 'Record a riff, get notes and tabs, jam with Fret' },
    { route: 'practice', label: 'Practice', about: 'Loop a part of a song, slow it down, tune up, sing over it (needs Riffmancer on your computer)' },
    { route: 'live', label: 'Live', about: 'Setlists of your own songs (needs Riffmancer on your computer)' },
  ] },
  { id: 'make', label: 'Make', pages: [
    { route: 'create', label: 'Song', about: 'Fret writes and changes your song' },
    { route: 'lyrics', label: 'Lyrics', about: 'The lyric sheet Fret writes into: edit, finalize, download' },
    { route: 'instruments', label: 'Instruments', about: 'Keys, guitar, bass, drums and synth: pick the sound, play it, use it' },
  ] },
  { id: 'listen', label: 'Listen', pages: [
    { route: 'player', label: 'Player', about: 'Play songs with visuals, split them into parts' },
    { route: 'library', label: 'Library', about: 'Your saved songs, recordings and sounds' },
  ] },
]

export function groupOf(route: Route): NavGroup | undefined {
  return NAV_GROUPS.find((group) => group.pages.some((page) => page.route === route))
}
