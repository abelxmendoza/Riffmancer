// @vitest-environment node
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SONG_A, SONG_B } from '../src/lyrics/inspiration.fixtures'
import { GET, POST } from './inspiration'

const words = readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8')
const post = (body: unknown) => POST(new Request('http://x/api/inspiration', { method: 'POST', body: JSON.stringify(body) }))

function fakeWeb() {
  const searches: string[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/lyrics/words.txt')) return new Response(words)
    if (url.includes('musicbrainz.org/ws/2/release-group')) return new Response(JSON.stringify({ 'release-groups': [{ id: 'rg1' }] }))
    if (url.includes('musicbrainz.org/ws/2/release')) return new Response(JSON.stringify({ releases: [{ media: [{ tracks: [{ title: 'Night Drive' }, { title: 'Hotel Room' }, { title: 'Lost Track' }] }] }] }))
    if (url.startsWith('https://api.firecrawl.dev/')) {
      expect((init?.headers as Record<string, string>).authorization).toBe('Bearer secret')
      const query = JSON.parse(String(init?.body)).query as string
      searches.push(query)
      const page = (title: string, lyrics: string) => ({ url: `https://lyrics.example/${encodeURIComponent(title)}`, title: `Some Band – ${title} Lyrics | Lyrics Site`, markdown: `# ${title}\n\n${lyrics}\n\n## About\n\nA long paragraph about the song that goes on for quite a while and is not lyrics at all.` })
      if (query.includes('Lost Track')) return new Response(JSON.stringify({ success: true, data: { web: [] } }))
      if (query.includes('Hotel Room')) return new Response(JSON.stringify({ success: true, data: { web: [page('Hotel Room', SONG_B)] } }))
      if (query.includes('Night Drive')) return new Response(JSON.stringify({ success: true, data: { web: [{ url: 'https://www.youtube.com/watch?v=1', title: 'video', markdown: SONG_A }, page('Night Drive', SONG_A)] } }))
      return new Response(JSON.stringify({ success: true, data: { web: [page('Night Drive', SONG_A), page('Hotel Room', SONG_B), { url: 'https://other.example/x', title: 'Unrelated Person – Thing Lyrics', markdown: SONG_A }] } }))
    }
    return new Response('nope', { status: 404 })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, searches }
}

describe('/api/inspiration', () => {
  const key = process.env.FIRECRAWL_API_KEY
  afterEach(() => { vi.unstubAllGlobals(); if (key === undefined) delete process.env.FIRECRAWL_API_KEY; else process.env.FIRECRAWL_API_KEY = key })

  it('says whether it is configured and refuses without a key', async () => {
    delete process.env.FIRECRAWL_API_KEY
    expect(await GET().json()).toEqual({ configured: false })
    expect((await post({ artists: ['X'] })).status).toBe(503)
    process.env.FIRECRAWL_API_KEY = 'secret'
    expect((await post({})).status).toBe(400)
  })

  it('studies a whole album from its MusicBrainz track list and never returns lyrics', async () => {
    process.env.FIRECRAWL_API_KEY = 'secret'
    const { searches } = fakeWeb()
    const response = await post({ artists: ['Some Band'], album: 'Night Album' })
    const text = await response.text()
    const study = JSON.parse(text)
    expect(searches).toHaveLength(3)
    expect(study.songs.map((song: { title: string }) => song.title)).toEqual(['Night Drive', 'Hotel Room'])
    expect(study.songs[0].url).toContain('lyrics.example')
    expect(study.missing).toEqual(['Lost Track'])
    expect(study.themes.length).toBeGreaterThan(0)
    expect(text).not.toContain('I drive past your window')
    expect(text).not.toContain('The mirror shows a ghost')
  })

  it('studies several artists from a search each, skipping other artists', async () => {
    process.env.FIRECRAWL_API_KEY = 'secret'
    const { searches } = fakeWeb()
    const study = await (await post({ artists: ['Some Band', 'Another Act'] })).json()
    expect(searches).toEqual(['Some Band song lyrics', 'Another Act song lyrics'])
    expect(study.songs.every((song: { artist: string }) => song.artist === 'Some Band')).toBe(true)
    expect(study.missing).toEqual(['Another Act'])
  })

  it('passes on Firecrawl errors in plain words', async () => {
    process.env.FIRECRAWL_API_KEY = 'secret'
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 402 })))
    const response = await post({ artists: ['X'], songs: ['Y'] })
    expect(response.status).toBe(502)
    expect((await response.json()).error).toMatch(/out of credits/)
  })
})
