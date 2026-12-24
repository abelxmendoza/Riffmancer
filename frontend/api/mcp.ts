import { createMcpHandler, fromJsonSchema, McpServer } from '@modelcontextprotocol/server'
import { AGENT_GUIDE } from '../src/agent/guide.js'
import { cleanSong, songLink } from '../src/agent/songLink.js'
import { assistantPrompt, SUNO_LIMITS } from '../src/studio/songDraft.js'

/**
 * Riffmancer's MCP server, deployed as a Vercel function at /api/mcp. No sign-in, and nothing is stored:
 * it knows how Riffmancer works, and packs a song into a link that opens it in the person's own browser.
 * It can't see or touch anyone's session, which only exists in their browser. Working the page itself is
 * the job of the page's own tools (src/agent/pageTools.ts).
 */
export const maxDuration = 15

interface SongInput { title: string; style: string; lyrics: string; exclude?: string; genre?: string }

const songInput = fromJsonSchema<SongInput>({
  type: 'object',
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 200 },
    style: { type: 'string', maxLength: SUNO_LIMITS.style, description: 'One line for Suno: genre, mood, instruments, voice, tempo, key. No artist names.' },
    lyrics: { type: 'string', minLength: 1, maxLength: SUNO_LIMITS.lyrics, description: 'One sung line per line, with every part marked in square brackets, like [Verse 1] and [Chorus].' },
    exclude: { type: 'string', maxLength: 1000, description: 'Styles to avoid.' },
    genre: { type: 'string', maxLength: 40, description: 'Sets the vocal effects, for example post-punk, metal, punk or darkwave.' },
  },
  required: ['title', 'style', 'lyrics'],
  additionalProperties: false,
})

function server() {
  const mcp = new McpServer(
    { name: 'riffmancer', title: 'Riffmancer', version: '1.0.0', websiteUrl: 'https://riffmancer.vercel.app' },
    { instructions: 'Riffmancer is a free sing-along studio for songs made with AI. Read the guide with how_riffmancer_works before helping someone sing a Suno song. Agree on the words, then call prepare_song and give the person the link. If you can use their browser, open the link there and use the page’s own tools.' },
  )
  mcp.registerTool('how_riffmancer_works', {
    title: 'How Riffmancer works',
    description: 'The steps from an idea to a finished song with Suno and Riffmancer, how to control the page, and the rules to follow. Read this first.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => ({ content: [{ type: 'text', text: AGENT_GUIDE }] }))

  mcp.registerTool('prepare_song', {
    title: 'Prepare a song',
    description: 'Turns a title, style and lyrics into a link that opens Riffmancer with the song filled in, ready to be made in Suno and sung. Agree on the words with the person first. Makes nothing public, spends nothing and stores nothing.',
    inputSchema: songInput,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (input) => {
    const song = cleanSong(input)
    if (!song) return { isError: true, content: [{ type: 'text', text: 'The song needs lyrics.' }] }
    const steps = assistantPrompt({ idea: '', genre: '', title: song.title ?? '', style: song.style ?? '', exclude: song.exclude ?? '', lyrics: song.lyrics })
    return { content: [
      { type: 'text', text: `Give the person this whole link. Anyone who has it can read the lyrics in it:\n${songLink(song)}` },
      { type: 'text', text: `If you can use their browser, these are the Suno steps:\n\n${steps}` },
    ] }
  })
  return mcp
}

const handler = createMcpHandler(server, { responseMode: 'json', maxRequestBodySize: 64 * 1024, maxSubscriptions: 1 })

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id', 'access-control-expose-headers': 'mcp-protocol-version' }

export async function POST(request: Request) {
  // No cookies or accounts behind this, so any site may call it.
  const response = await handler.fetch(request)
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(CORS)) headers.set(key, value)
  headers.set('cache-control', 'no-store')
  return new Response(response.body, { status: response.status, headers })
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}

/** Someone opened the address in a browser: say what it is. MCP apps expect 405 here. */
export function GET() {
  return new Response('This is the Riffmancer MCP server. Add this address to your AI app as a custom connector. Setup: https://riffmancer.vercel.app\n', { status: 405, headers: { ...CORS, allow: 'POST, OPTIONS', 'content-type': 'text/plain; charset=utf-8' } })
}
