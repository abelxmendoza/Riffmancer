// @vitest-environment node
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { describe, expect, it } from 'vitest'
import { songFromHash } from '../src/agent/songLink'
import { GET, OPTIONS, POST } from './mcp'

const route = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init)
  return request.method === 'POST' ? POST(request) : request.method === 'OPTIONS' ? OPTIONS() : GET()
}) as typeof fetch

async function connect() {
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL('https://riffmancer.test/api/mcp'), { fetch: route }))
  return client
}

const old = (body: unknown) => POST(new Request('https://riffmancer.test/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) }))
const said = (result: unknown) => (result as { content: { text: string }[] }).content.map((part) => part.text).join('\n')

describe('the Riffmancer MCP server', () => {
  it('offers its two tools to a real MCP client', async () => {
    const client = await connect()
    const { tools } = await client.listTools()
    expect(tools.map((tool) => tool.name).sort()).toEqual(['how_riffmancer_works', 'prepare_song'])
    expect(tools.every((tool) => tool.annotations?.readOnlyHint)).toBe(true)
    await client.close()
  })
  it('makes a link that carries the whole song', async () => {
    const client = await connect()
    const song = { title: 'Señal', style: 'dark post-punk', lyrics: '[Verse 1]\nLuces en la niebla\n[Chorus]\nQuédate' }
    const text = said(await client.callTool({ name: 'prepare_song', arguments: song }))
    const hash = text.match(/https:\/\/riffmancer\.vercel\.app\/(#\S+)/)![1]
    expect(songFromHash(hash)).toEqual(song)
    expect(text).toContain('ask me before you press Create')
    await client.close()
  })
  it('refuses a song Suno would cut off', async () => {
    const client = await connect()
    const result = await client.callTool({ name: 'prepare_song', arguments: { title: 'x', style: 'y', lyrics: 'la\n'.repeat(3000) } }).catch((reason: Error) => ({ isError: true, content: [{ text: reason.message }] }))
    expect(result.isError).toBe(true)
    await client.close()
  })
  it('still answers apps on the older protocol', async () => {
    const hello = await old({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'old', version: '1' } } })
    expect(hello.status).toBe(200)
    expect(await hello.text()).toContain('"name":"riffmancer"')
    const list = await old({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    expect(await list.text()).toContain('prepare_song')
  })
  it('turns away huge bodies and plain visits', async () => {
    expect((await old({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { pad: 'x'.repeat(100_000) } })).status).toBe(413)
    expect(GET().status).toBe(405)
  })
})
