import { SITE } from './songLink'

/** The AI apps people already have, and how Riffmancer hands each one a job. Checked December 2026. */
export type AssistantId = 'claude' | 'chatgpt' | 'muse'

export interface Assistant {
  id: AssistantId
  name: string
  /** Its page, with the prompt typed in when that's known to work. */
  open: (prompt: string) => string
  /** Whether `open` can type the prompt in. The prompt is always copied too. */
  prefills: boolean
}

/** Longer addresses get refused by some servers, so a long prompt is only copied. */
const MAX_URL = 6000
const withPrompt = (base: string) => (prompt: string) => { const url = `${base}?q=${encodeURIComponent(prompt)}`; return url.length > MAX_URL ? base : url }

export const ASSISTANTS: Assistant[] = [
  { id: 'claude', name: 'Claude', open: withPrompt('https://claude.ai/new'), prefills: true },
  { id: 'chatgpt', name: 'ChatGPT', open: withPrompt('https://chatgpt.com/'), prefills: true },
  { id: 'muse', name: 'Muse', open: () => 'https://muse.ai/', prefills: false },
]

export const MCP_URL = `${SITE}/api/mcp`
export const START_PROMPT = `Read ${SITE}/llms.txt, then help me make a song in Suno and sing it myself in Riffmancer. Ask me what the song is about first.`
