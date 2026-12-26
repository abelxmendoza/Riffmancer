/**
 * The honest "still being built" list, shown on the status page (#/status),
 * in the banner, and by Fret when someone asks what isn't done.
 * Keep it short and current: one sentence each, grouped rather than listed feature by feature. When
 * something gets tested or built, change or remove its line, and drop "Just added" items once they're old.
 */

export const STATUS_UPDATED = '2026-12-25'
/** Bump when the list changes in a way people should see, so the banner shows again for those who closed it. */
export const STATUS_VERSION = '2026-12-25a'

/** Optional services the live site can check for itself. */
export type ServiceCheck = 'liveAi' | 'freesound' | 'firecrawl' | 'stemServer'

export interface StatusItem {
  title: string
  detail: string
  /** When set, the status page shows whether this is switched on right now. */
  check?: ServiceCheck
}

export interface StatusSection {
  id: string
  heading: string
  items: StatusItem[]
}

export const STATUS_SECTIONS: StatusSection[] = [
  {
    id: 'new',
    heading: 'Just added',
    items: [
      { title: 'Sing a Suno song', detail: 'Drop in a Suno song, or open the sample, and sing it yourself in a key that suits you, with the words on screen.' },
      { title: 'Run it with your own AI', detail: 'Claude, ChatGPT, Codex or Muse can work Suno, Riffmancer and a DAW for you. New, and not tested with those apps yet.' },
      { title: 'Finish my vocal', detail: 'Blends your best takes and moves them toward the original singer’s timing and melody. Not tried on real singers yet.' },
      { title: 'Check my mix', detail: 'Finds what’s in the way of the voice and writes the message for Suno Studio’s chat. Not tried in Studio itself yet.' },
      { title: 'Learn your part', detail: 'Tab, notes and drums from a Suno song\'s stems, following the real track at any speed.' },
      { title: 'Fret works on your voice', detail: 'He matches the original singer\'s sound, takes out noise, and fixes timing and pitch. He can\'t repair distortion.' },
    ],
  },
  {
    id: 'untested',
    heading: 'Expect rough edges',
    items: [
      { title: 'Real gear', detail: 'MIDI keyboards, instruments and phones have only been tested with simulated input. Real mics have barely been tried.' },
      { title: 'Real songs', detail: 'Three real Suno songs have been through Sing and Learn. Everything else was tested on computer-made audio.' },
      { title: 'Anything Fret works out by ear', detail: 'Tempo, key, notes, tabs, lyric timing, pitch and copied sounds are estimates. Trust your ears over his.' },
      { title: 'How it sounds', detail: 'Instruments, amps, drums and effects haven\'t been balanced by ear yet.' },
      { title: 'Exports', detail: 'Your vocal lines up in Suno Studio, checked with a test file, not a real voice. The DAW pack hasn’t been opened in a real DAW yet.' },
    ],
  },
  {
    id: 'setup',
    heading: 'Needs setup',
    items: [
      { title: 'Splitting songs and Practice', detail: 'Also audio from links. Runs only with the Riffmancer server on your own computer.', check: 'stemServer' },
      { title: 'Fret\'s live AI', detail: 'Without an Anthropic API key, Fret understands a fixed set of requests and his lyric help is basic.', check: 'liveAi' },
      { title: 'Drum sample search', detail: 'Needs a Freesound API key.', check: 'freesound' },
      { title: 'Lyric inspiration from artists', detail: 'Needs a Firecrawl API key.', check: 'firecrawl' },
    ],
  },
  {
    id: 'limits',
    heading: 'Good to know',
    items: [
      { title: 'Your work stays in this browser', detail: 'No accounts and no sync. Clearing site data deletes it, so export what you want to keep.' },
      { title: 'Use Chrome or Edge', detail: 'MIDI and some recording features don\'t work in other browsers.' },
      { title: 'Fret writes notes, not AI audio', detail: 'His songs are played by built-in instruments, so they won\'t sound like a Suno track.' },
    ],
  },
  {
    id: 'missing',
    heading: 'Not built yet',
    items: [
      { title: 'Mastering, effect automation and a timeline', detail: 'There are master presets, and only volume can change over time.' },
      { title: 'Accounts and cloud saves', detail: 'No sign-in, sharing or saving across devices.' },
    ],
  },
]

export const SERVICE_LABELS: Record<ServiceCheck, string> = {
  liveAi: 'Live AI',
  freesound: 'Freesound',
  firecrawl: 'Firecrawl',
  stemServer: 'Local server',
}

/** One short paragraph for Fret when someone asks what isn't finished. */
export function statusSummary(): string {
  const missing = STATUS_SECTIONS.find((section) => section.id === 'missing')?.items.map((item) => item.title.replace(/ \(.*\)$/, '').toLowerCase()) ?? []
  return [
    'Honest answer: Riffmancer is still being built.',
    'Most of it has only been tested with simulated input and computer-made audio, and the sound hasn\'t been balanced by ear yet.',
    'Live AI, sample search and lyric inspiration need API keys on the server, and splitting songs needs the local server.',
    `Not built yet: ${missing.join(', ')}.`,
    'Everything saves only in this browser. The full list is on the "What\'s not done yet" page.',
  ].join(' ')
}

export const STATUS_REQUEST = /\b(what('s| is| isn'?t)( not)? (done|finished|unfinished|missing from (riffmancer|the app|this app)|working yet)|still being built|work in progress|is (this|it|riffmancer|the app) (finished|done|ready|in beta|a beta)|known (issues|bugs|problems)|what (doesn'?t|does not|can'?t|cannot) (it|you|riffmancer|the app) do|(riffmancer|app)('s)? limitations|disclaimer)\b/
