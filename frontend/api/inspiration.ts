import { extractLyrics, songTitle, studySongs, type InspirationAsk } from '../src/lyrics/inspiration.js'
import { parseDict, type Dict } from '../src/lyrics/words.js'

/**
 * Lyric inspiration for Fret, deployed as a Vercel function at /api/inspiration.
 * Finds songs (by artist, album, or titles) with Firecrawl search, reads the lyrics on the server,
 * and returns only a study of them (themes, images, point of view, rhyme and shape). The lyrics
 * themselves never leave this function. Album track lists come from MusicBrainz (free, no key).
 * The Firecrawl key (FIRECRAWL_API_KEY) stays on the server.
 *
 *   GET  /api/inspiration                                   -> { configured }
 *   POST /api/inspiration { artists, album?, songs? }        -> InspirationStudy
 */

export const maxDuration = 60

const FIRECRAWL = 'https://api.firecrawl.dev/v2/search'
const MUSICBRAINZ = 'https://musicbrainz.org/ws/2/'
const AGENT = 'Riffmancer/1.0 ( https://riffmancer.vercel.app )'
/** Pages that never hold lyrics as text. */
const SKIP = /youtube\.|youtu\.be|spotify\.|music\.apple|deezer\.|soundcloud\.|tiktok\.|instagram\.|facebook\.|twitter\.|x\.com|amazon\.|wikipedia\.|reddit\.|discogs\.|bandcamp\.|last\.fm|pinterest\./
const MAX_SONGS = 12
const PER_ARTIST = 5

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

interface Page { url: string; title: string; markdown: string }

async function search(key: string, query: string, limit: number): Promise<Page[]> {
  const response = await fetch(FIRECRAWL, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, limit, sources: ['web'], scrapeOptions: { formats: ['markdown'], onlyMainContent: true } }),
  })
  if (response.status === 401 || response.status === 403) throw new Error('Firecrawl refused the key.')
  if (response.status === 402) throw new Error('Firecrawl is out of credits.')
  if (response.status === 429) throw new Error('Firecrawl says slow down. Try again in a minute.')
  if (!response.ok) throw new Error(`Firecrawl search failed (${response.status}).`)
  const body = (await response.json()) as { data?: unknown }
  const list = (Array.isArray(body.data) ? body.data : (body.data as { web?: unknown[] } | undefined)?.web ?? []) as { url?: string; title?: string; markdown?: string; metadata?: { title?: string; sourceURL?: string } }[]
  return list
    .map((item) => ({ url: item.url ?? item.metadata?.sourceURL ?? '', title: item.title ?? item.metadata?.title ?? '', markdown: item.markdown ?? '' }))
    .filter((page) => page.url && !SKIP.test(page.url))
}

/** The track titles of an album, from MusicBrainz. */
export async function albumTracks(artist: string, album: string): Promise<string[]> {
  const quote = (text: string) => `"${text.replace(/"/g, '')}"`
  const groupUrl = `${MUSICBRAINZ}release-group/?fmt=json&limit=1&query=${encodeURIComponent(`releasegroup:${quote(album)} AND artist:${quote(artist)}`)}`
  const groups = (await (await fetch(groupUrl, { headers: { 'user-agent': AGENT, accept: 'application/json' } })).json()) as { 'release-groups'?: { id: string }[] }
  const id = groups['release-groups']?.[0]?.id
  if (!id) return []
  const releases = (await (await fetch(`${MUSICBRAINZ}release?fmt=json&limit=1&inc=recordings&release-group=${id}`, { headers: { 'user-agent': AGENT, accept: 'application/json' } })).json()) as { releases?: { media?: { tracks?: { title: string }[] }[] }[] }
  const titles = (releases.releases?.[0]?.media ?? []).flatMap((medium) => (medium.tracks ?? []).map((track) => track.title))
  return [...new Set(titles)]
}

let dict: Promise<Dict | undefined> | undefined
const loadDict = (origin: string) => {
  dict ??= fetch(new URL('/lyrics/words.txt', origin)).then((response) => (response.ok ? response.text().then(parseDict) : undefined)).catch(() => undefined)
  return dict
}

const mentions = (page: Page, name: string) => {
  const hay = `${page.title} ${page.url}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ')
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((word) => word.length > 2).some((word) => hay.includes(word))
}

/** Runs tasks a few at a time (Firecrawl rate limits). */
async function pool<T, R>(items: T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  for (let start = 0; start < items.length; start += size) results.push(...(await Promise.all(items.slice(start, start + size).map(run))))
  return results
}

export async function POST(request: Request) {
  const key = process.env.FIRECRAWL_API_KEY
  if (!key) return json({ error: 'not_configured' }, 503)
  const input = (await request.json().catch(() => ({}))) as Partial<InspirationAsk>
  const clean = (list: unknown) => (Array.isArray(list) ? list : []).filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 80)).filter(Boolean)
  const ask: InspirationAsk = { artists: clean(input.artists).slice(0, 5), album: typeof input.album === 'string' ? input.album.trim().slice(0, 80) || undefined : undefined, songs: clean(input.songs).slice(0, MAX_SONGS) }
  if (!ask.artists.length && !ask.songs.length) return json({ error: 'Name an artist, an album or some songs.' }, 400)

  try {
    const found: { artist: string; title: string; url: string; lyrics: string }[] = []
    const missing: string[] = []
    const artist = ask.artists[0] ?? ''
    let titles = ask.songs
    if (ask.album && artist) {
      titles = (await albumTracks(artist, ask.album).catch(() => [])).slice(0, MAX_SONGS)
      if (!titles.length) {
        // Not on MusicBrainz: search the album's lyrics pages directly.
        for (const page of await search(key, `${artist} ${ask.album} album song lyrics`, 8)) {
          const lyrics = extractLyrics(page.markdown)
          if (lyrics && mentions(page, artist)) found.push({ artist, title: songTitle(page.title, artist), url: page.url, lyrics })
        }
      }
    }
    if (titles.length) {
      const results = await pool(titles, 4, async (title) => {
        const pages = await search(key, `${artist} "${title}" lyrics`.trim(), 2)
        for (const page of pages) {
          const lyrics = extractLyrics(page.markdown)
          if (lyrics) return { artist, title, url: page.url, lyrics }
        }
        return undefined
      })
      results.forEach((result, index) => (result ? found.push(result) : missing.push(titles[index])))
    } else if (!ask.album) {
      // Artists only: a handful of their songs each.
      const perArtist = Math.max(2, Math.min(PER_ARTIST, Math.floor(MAX_SONGS / ask.artists.length)))
      const results = await pool(ask.artists, 3, async (name) => {
        const pages = await search(key, `${name} song lyrics`, perArtist + 2)
        const songs = pages.filter((page) => mentions(page, name)).map((page) => ({ artist: name, title: songTitle(page.title, name), url: page.url, lyrics: extractLyrics(page.markdown) })).filter((song) => song.lyrics)
        return { name, songs: songs.slice(0, perArtist) }
      })
      for (const result of results) { if (!result.songs.length) missing.push(result.name); found.push(...result.songs) }
    }
    const seen = new Set<string>()
    const unique = found.filter((song) => { const id = `${song.artist}|${song.title}`.toLowerCase(); if (seen.has(id)) return false; seen.add(id); return true })
    return json(studySongs(unique, { ask, missing, dict: await loadDict(new URL(request.url).origin) }))
  } catch (reason) {
    return json({ error: reason instanceof Error ? reason.message : 'Looking up lyrics failed.' }, 502)
  }
}

export function GET() {
  return json({ configured: Boolean(process.env.FIRECRAWL_API_KEY) })
}
