import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'

/**
 * A song packed into a link, so any AI can hand you one that opens Riffmancer with the words filled in.
 * The song sits after the #, which browsers never send to a server. Pure, and shared with /api/mcp.
 */
export interface LinkedSong { title?: string; style?: string; exclude?: string; lyrics: string; genre?: string }

const LIMITS = { title: 200, style: 3000, exclude: 1000, lyrics: 12_000, genre: 40 } as const
const MAX_PACKED = 24_000
const MAX_TEXT = 80_000

export const SITE = 'https://riffmancer.vercel.app'

/** Keeps the known fields, as trimmed text of a sane length. Undefined when there are no words. */
export function cleanSong(raw: unknown): LinkedSong | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const from = raw as Record<string, unknown>
  const field = (key: keyof typeof LIMITS) => (typeof from[key] === 'string' ? (from[key] as string).replace(/\r/g, '').trim().slice(0, LIMITS[key]) : '')
  const lyrics = field('lyrics')
  if (!lyrics) return undefined
  const song: LinkedSong = { lyrics }
  for (const key of ['title', 'style', 'exclude', 'genre'] as const) { const value = field(key); if (value) song[key] = value }
  return song
}

export function songLink(song: LinkedSong, site = SITE): string {
  const bytes = deflateSync(strToU8(JSON.stringify(cleanSong(song))), { level: 9 })
  const packed = btoa(strFromU8(bytes, true)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${site}/#/studio?song=${packed}`
}

/** The song in an address like #/studio?song=…, or undefined for anything else or anything broken. */
export function songFromHash(hash: string): LinkedSong | undefined {
  const packed = hash.match(/^#\/studio\?song=([\w-]+)$/)?.[1]
  if (!packed || packed.length > MAX_PACKED) return undefined
  try {
    // A fixed output size: a link can't unpack into something huge.
    const text = inflateSync(strToU8(atob(packed.replace(/-/g, '+').replace(/_/g, '/')), true), { out: new Uint8Array(MAX_TEXT) })
    return cleanSong(JSON.parse(strFromU8(text)))
  } catch {
    return undefined
  }
}
