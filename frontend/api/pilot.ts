import Anthropic from '@anthropic-ai/sdk'
import { ASSISTANT_NAME } from '../src/assistant/persona.js'
import { PILOT_TOOLS, pilotActionFromToolCall, type PilotStep } from '../src/assistant/pilot/tools.js'

/**
 * Fret driving the app, deployed as a Vercel function at /api/pilot. The browser sends the
 * player's goal, the steps taken so far and the current page as text; Claude answers with the next
 * single action. Only works when ANTHROPIC_API_KEY is set; without it Fret uses built-in routines.
 */

const MAX_STEPS = 30
const MAX_PAGE_CHARS = 14000
const MAX_GOAL_CHARS = 800

const SYSTEM_PROMPT = `You are ${ASSISTANT_NAME}, the skull-bot producer inside Riffmancer, a browser music app. The player asked you to take the wheel: you operate the app's own controls to do what they asked, one action at a time, while they watch your cursor.

The app's pages:
- create: Fret's chat plus one song card. The fastest way to make or change a song is to type a plain request into Fret's chat box ("Tell Fret what to make…") with submit true, e.g. "make a dark post punk song at 140", "heavier drums in the chorus", "add a fuzzy lead guitar". The song card has Play, Next (a totally different version in the same genre), sections, versions, and "Sing over it" (sends the instrumental to the Studio). "Under the hood" has detailed controls.
- riff: the Riff Lab. Records or takes an uploaded riff and gives notes, tabs, clean-up, variations and next-part ideas.
- studio: vocal recording and mixing. Genre menu, transport (Play, Record, BPM, click, count-in, loop), tracks (arm, mute, solo, volume), the Karaoke bar ("Mute the song's vocals", "Fret, pick my presets"), lyrics panel, per-track vocal chain (preset menu and effect sliders), master bus and exports.
- player: plays songs with visuals; Play a demo, visual styles and colour themes.

How to work:
- Each turn you get the page as a numbered list of controls. Refer to controls only by those numbers, and only from the latest list (numbers change after every action).
- Take exactly one action per turn. After clicks that start something slow (writing a song, splitting stems, loading sounds), use wait.
- Prefer typing into Fret's chat box for musical changes on create; use the Studio's own controls for vocals and mixing.
- You can't pick files or sing. If the job needs the player's audio or voice, set things up (arm the track, open Add audio) and finish with done, telling them exactly what to do next.
- Never press buttons that delete or reset work unless the goal asks for it. Don't export unless asked.
- If an action fails, read the error and try another way. If something is impossible, call done and say why.
- Call done when the goal is reached, with one or two short, friendly sentences about what you did. Plain words, no production jargon.`

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export function GET() {
  return json({ live: Boolean(process.env.ANTHROPIC_API_KEY) })
}

function isStep(value: unknown): value is PilotStep {
  if (!value || typeof value !== 'object') return false
  const step = value as { action?: { name?: unknown }; result?: unknown }
  return typeof step.result === 'string' && typeof step.action?.name === 'string'
}

/** Rebuilds the conversation: the goal, then each action as a tool call and its result. The latest page rides on the last message. */
export function buildMessages(goal: string, steps: PilotStep[], page: string): Anthropic.Beta.BetaMessageParam[] {
  const pageText = `The page now:\n${page.slice(0, MAX_PAGE_CHARS)}`
  if (!steps.length) return [{ role: 'user', content: [{ type: 'text', text: `The player's goal: ${goal}` }, { type: 'text', text: pageText }] }]
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: `The player's goal: ${goal}` }]
  steps.forEach((step, index) => {
    const id = `step_${index + 1}`
    const { name, ...input } = step.action
    messages.push({ role: 'assistant', content: [{ type: 'tool_use', id, name, input }] })
    const last = index === steps.length - 1
    messages.push({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: id, content: last ? `${step.result.slice(0, 400)}\n\n${pageText}` : step.result.slice(0, 400), is_error: step.result.startsWith('Error') }],
    })
  })
  return messages
}

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: 'Live AI is not configured.' }, 503)
  let body: { goal?: unknown; steps?: unknown; page?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Send JSON.' }, 400)
  }
  const goal = typeof body.goal === 'string' ? body.goal.trim().slice(0, MAX_GOAL_CHARS) : ''
  const page = typeof body.page === 'string' ? body.page : ''
  if (!goal || !page) return json({ error: 'Send a goal and the page.' }, 400)
  const raw = Array.isArray(body.steps) ? body.steps : []
  if (raw.length > MAX_STEPS) return json({ error: 'That was a lot of steps, so I stopped.' }, 400)
  // Only well-formed actions go back to the model.
  const steps = raw.filter(isStep).flatMap((step) => {
    const { name, ...input } = step.action
    const action = pilotActionFromToolCall(name, input)
    return action ? [{ action, result: step.result }] : []
  })

  const client = new Anthropic()
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      tools: PILOT_TOOLS as unknown as Anthropic.Beta.BetaTool[],
      tool_choice: { type: 'any', disable_parallel_tool_use: true },
      messages: buildMessages(goal, steps, page),
    })
    if (response.stop_reason === 'refusal') return json({ thought: '', action: { name: 'done', input: { message: "I can't help with that one, but I can drive the app to make music." } } })
    const thought = response.content.filter((block) => block.type === 'text').map((block) => block.text).join(' ').trim().slice(0, 200)
    const call = response.content.find((block) => block.type === 'tool_use')
    if (!call || call.type !== 'tool_use') return json({ error: 'I wasn\'t sure what to do next.' }, 502)
    const action = pilotActionFromToolCall(call.name, call.input)
    if (!action) return json({ error: 'I picked an action that doesn\'t exist.' }, 502)
    const { name, ...input } = action
    return json({ thought, action: { name, input } })
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return json({ error: 'Live AI is busy. Try again in a moment.' }, 429)
    if (error instanceof Anthropic.APIError) return json({ error: `Live AI error ${error.status ?? ''}`.trim() }, 502)
    return json({ error: 'Live AI is unreachable.' }, 502)
  }
}
