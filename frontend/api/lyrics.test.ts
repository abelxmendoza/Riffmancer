// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { GET, POST } from './lyrics'

describe('/api/lyrics', () => {
  const key = process.env.ANTHROPIC_API_KEY
  afterEach(() => { if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key })

  it('reports offline without an API key so the offline lyric tools carry on', async () => {
    delete process.env.ANTHROPIC_API_KEY
    expect(await GET().json()).toEqual({ live: false })
    expect((await POST(new Request('http://x/api/lyrics', { method: 'POST', body: '{}' }))).status).toBe(503)
  })

  it('needs a question', async () => {
    process.env.ANTHROPIC_API_KEY = 'test'
    expect((await POST(new Request('http://x/api/lyrics', { method: 'POST', body: JSON.stringify({ lyrics: 'hi' }) }))).status).toBe(400)
  })
})
