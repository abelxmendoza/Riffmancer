/**
 * Reading a song made in Suno: which stem is which, the song id Suno writes into its downloads,
 * and the words on the song's page. Plain functions, no audio and no network.
 */

export type StemKind = 'lead' | 'backing' | 'band' | 'full' | 'words' | 'other'

/** What a file is, from its name. Suno names stems "0 Lead Vocals.wav", "2 Drums.wav" and so on. */
export function stemKind(fileName: string): StemKind {
  const name = fileName.split('/').pop()!.toLowerCase()
  if (name.startsWith('.') || fileName.includes('__MACOSX')) return 'other'
  if (/\.(txt|lrc)$/.test(name)) return 'words'
  if (!/\.(wav|mp3|m4a|aac|flac|ogg|opus|aiff?)$/.test(name)) return 'other'
  const words = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
  // What Riffmancer saved is neither Suno's singer nor its band.
  if (/\bmy (vocals?|voice)\b/.test(words)) return 'other'
  if (/\(riffmancer\)( ?\(\d+\)| \d+)?$/.test(words)) return 'full'
  if (/\b(with vocals?|original|full (song|mix)|master)\b/.test(words)) return 'full'
  if (/\b(instrumental|no vocals?|karaoke|backing track)\b/.test(words)) return 'band'
  if (/\b(backing|background|harmon(y|ies)|bgv|choir) ?(vocals?|vox)?\b/.test(words)) return 'backing'
  if (/\b(lead )?(vocals?|vox|acapella|a cappella|singer)\b/.test(words)) return 'lead'
  return 'band'
}

/** True for names that say what instrument they are, so a lone unnamed file can be told from a stem. */
export function namesAnInstrument(fileName: string): boolean {
  return /\b(drums?|bass|guitars?|keyboards?|keys|piano|synths?|strings|brass|woodwinds?|percussion|fx|other|instrumental)\b/i.test(fileName.replace(/[_-]+/g, ' '))
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

/** The song id from a Suno link, or from the note Suno writes in a downloaded song. */
export function sunoIdFrom(text: string): string | undefined {
  const link = text.match(new RegExp(`suno\\.com/(?:song|embed)/(${UUID})`, 'i'))
  const note = text.match(new RegExp(`made with suno[^\\0]{0,120}?id=(${UUID})`, 'i'))
  return (link ?? note)?.[1].toLowerCase()
}

/** A short share link, "suno.com/s/AbC123". The server follows it to the song. */
export function sunoShareCode(text: string): string | undefined {
  return text.match(/suno\.com\/s\/([A-Za-z0-9]{6,40})\b/)?.[1]
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (html: string) => html.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
  if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole
  const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
  return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole
})

export interface SunoSong { title: string; lyrics: string }

/**
 * The page shows only the first verse, behind a "More" button. The whole text is in the page's data
 * stream, as a chunk that gives its own length in bytes ("9f:T782,<text>").
 */
function wholeText(html: string, shown: string): string {
  let data = ''
  for (const [, literal] of html.matchAll(/__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try { data += JSON.parse(literal) as string } catch { /* not text */ }
  }
  const opening = shown.slice(0, 40)
  if (!opening) return shown
  for (const chunk of data.matchAll(/:T([0-9a-f]+),/g)) {
    const from = chunk.index + chunk[0].length
    if (!data.startsWith(opening, from)) continue
    const bytes = new TextEncoder().encode(data.slice(from, from + parseInt(chunk[1], 16)))
    const text = new TextDecoder().decode(bytes.slice(0, parseInt(chunk[1], 16))).trim()
    if (text.length > shown.length) return text
  }
  return shown
}

/** The title and words from a Suno song page. */
export function readSunoPage(html: string): SunoSong | undefined {
  const title = decode(html.match(/<title[^>]*>([^<]*)/i)?.[1] ?? '').replace(/\s*\|\s*Suno\s*$/i, '').replace(/\s+by\s+\S+\s*$/i, '').trim()
  const block = html.match(/>\s*Lyrics\s*<\/h[1-6]>[\s\S]{0,400}?<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1]
  if (block === undefined) return undefined
  const shown = decode(block.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/\r/g, '').trim()
  const lyrics = wholeText(html, shown).replace(/\r/g, '')
  return { title, lyrics: /^\[instrumental\]$/i.test(lyrics) ? '' : lyrics }
}
