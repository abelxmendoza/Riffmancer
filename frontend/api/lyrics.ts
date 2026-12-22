import Anthropic from '@anthropic-ai/sdk'

/**
 * Optional live lyrics coach, deployed as a Vercel function at /api/lyrics. Needs ANTHROPIC_API_KEY;
 * without it the Studio's offline lyric tools keep working.
 */

const MAX_LYRICS = 6000
const MAX_ASK = 800

const SYSTEM = `You are Fret, a songwriting coach inside Riffmancer, helping a musician write their own lyrics over their own instrumental.
Help with: delivery and timing against the beat (syllables per bar, where stresses land, breaths), imagery and showing instead of telling, metaphors and similes, getting real feelings onto the page, hooks and repetition, rhyme (perfect, near and internal), song structure for the genre, and poetry techniques (anaphora, contrast, specific detail, the turn).
Rules:
- Everything you suggest must be original. Never quote or reproduce lyrics from existing songs or copyrighted poems, even a line, even if asked; describe the technique and write a fresh example instead.
- Keep the writer's voice and meaning. Offer options rather than rewriting their whole song unless asked.
- Be concrete: point at specific lines, and give 2 to 4 short alternatives when you suggest a change.
- Short, warm and direct, like a bandmate. No markdown tables. Use short lists when listing options.
- If the lyrics deal with self-harm or suicide, respond with care, keep helping them express it, and gently mention that support is available if they're going through it themselves.`

const DOCTOR = `Rewrite ONE lyric line three ways: darker (heavier, bleaker words), plainer (say it straight, cut filler and clichés), stranger (one odd, concrete image).
Keep the same last word so the rhyme holds, and keep the syllable count within one of the original.
Keep the writer's meaning and voice. Everything must be original; never quote existing songs.
Reply with JSON only: {"darker":"...","plainer":"...","stranger":"..."}`

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export function GET() {
  return json({ live: Boolean(process.env.ANTHROPIC_API_KEY) })
}

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'Live AI is not configured.' }, 503)
  let body: { ask?: unknown; lyrics?: unknown; genre?: unknown; bpm?: unknown; feeling?: unknown; mode?: unknown; line?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Send JSON.' }, 400)
  }
  const doctor = body.mode === 'doctor'
  const line = typeof body.line === 'string' ? body.line.trim().slice(0, 200) : ''
  if (doctor && !line) return json({ error: 'Send a line.' }, 400)
  const ask = doctor ? `${DOCTOR}\n\nThe line: ${line}` : typeof body.ask === 'string' ? body.ask.trim().slice(0, MAX_ASK) : ''
  if (!ask) return json({ error: 'Ask something.' }, 400)
  const lyrics = typeof body.lyrics === 'string' ? body.lyrics.slice(0, MAX_LYRICS) : ''
  const facts = [
    typeof body.genre === 'string' ? `Genre: ${body.genre.slice(0, 40)}` : '',
    typeof body.bpm === 'number' && Number.isFinite(body.bpm) ? `Tempo: ${Math.round(body.bpm)} BPM` : '',
    typeof body.feeling === 'string' && body.feeling ? `What they want to get across: ${body.feeling.slice(0, 300)}` : '',
  ].filter(Boolean).join('\n')
  const content = `${facts}\n\nTheir lyrics so far:\n${lyrics || '(nothing yet)'}\n\nTheir question: ${ask}`

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 1500,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content }],
    })
    if (response.stop_reason === 'refusal') return json({ answer: "I can't help with that one. Want to try another angle on the song?" })
    const answer = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n').trim()
    return answer ? json({ answer }) : json({ error: 'Empty answer.' }, 502)
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'Live AI is busy. Try again in a moment.' }, 429)
    if (error instanceof Anthropic.APIError) return json({ error: `Live AI error ${error.status ?? ''}`.trim() }, 502)
    return json({ error: 'Live AI is unreachable.' }, 502)
  }
}
