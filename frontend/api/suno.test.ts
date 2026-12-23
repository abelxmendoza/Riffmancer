import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from './suno'

const ID = '80426276-a0c4-4e85-9e65-04048d83bd3b'
const ask = (query: string) => GET(new Request(`https://riffmancer.test/api/suno?${query}`))
const page = '<title>Night Bus by someone | Suno</title><h3>Lyrics</h3></div><p>Hello</p>'
afterEach(() => vi.unstubAllGlobals())

describe('/api/suno', () => {
  it('returns the title and lyrics', async () => {
    const fetcher = vi.fn(async () => new Response(page))
    vi.stubGlobal('fetch', fetcher)
    expect(await (await ask(`id=${ID}`)).json()).toEqual({ title: 'Night Bus', lyrics: 'Hello' })
    expect(fetcher).toHaveBeenCalledWith(`https://suno.com/song/${ID}`, expect.anything())
  })
  it('refuses anything that is not a song id or share code', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    expect((await ask('id=../../admin')).status).toBe(400)
    expect((await ask('share=https://evil.example')).status).toBe(400)
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('never follows a share link off Suno', async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }))
    vi.stubGlobal('fetch', fetcher)
    expect((await ask('share=AbC123xyz')).status).toBe(400)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('asks for a paste when Suno says no', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 403 })))
    const response = await ask(`id=${ID}`)
    expect(response.status).toBe(502)
    expect((await response.json()).error).toContain('Paste')
  })
})
