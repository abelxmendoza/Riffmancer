// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { buildMessages, GET, POST } from './pilot'

describe('/api/pilot', () => {
  const key = process.env.ANTHROPIC_API_KEY
  afterEach(() => { if (key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = key })

  it('reports offline without an API key so Fret uses its built-in routines', async () => {
    delete process.env.ANTHROPIC_API_KEY
    expect(await GET().json()).toEqual({ live: false })
    expect((await POST(new Request('http://x/api/pilot', { method: 'POST', body: '{}' }))).status).toBe(503)
  })

  it('needs a goal and a page', async () => {
    process.env.ANTHROPIC_API_KEY = 'test'
    expect((await POST(new Request('http://x/api/pilot', { method: 'POST', body: JSON.stringify({ goal: 'x' }) }))).status).toBe(400)
  })

  it('replays earlier steps as tool calls and puts the latest page on the last result', () => {
    expect(buildMessages('make a song', [], '[1] button "Play"')).toHaveLength(1)
    const messages = buildMessages('make a song', [
      { action: { name: 'go_to', page: 'create' }, result: 'Opened the create page.' },
      { action: { name: 'click', id: 4 }, result: 'Error: control [4] isn\'t on the page any more.' },
    ], '[1] textbox "Tell Fret what to make…"')
    expect(messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user'])
    expect(messages[1].content).toEqual([{ type: 'tool_use', id: 'step_1', name: 'go_to', input: { page: 'create' } }])
    const last = (messages[4].content as { type: string; content: string; is_error: boolean }[])[0]
    expect(last.is_error).toBe(true)
    expect(last.content).toContain('Tell Fret what to make')
    expect(JSON.stringify(messages[2].content)).not.toContain('The page now')
  })
})
