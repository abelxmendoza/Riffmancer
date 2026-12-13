/**
 * The few things Fret can do with its hands when it drives the app, shared by the browser (which
 * does them) and the /api/pilot function (which lets Claude choose them).
 */

export const PAGES = ['home', 'create', 'riff', 'studio', 'player'] as const
export type PilotPage = (typeof PAGES)[number]
export const KEYS = ['Enter', 'Escape', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'r', 'n', 'p', 'v', 'f', 't'] as const
export type PilotKey = (typeof KEYS)[number]

export type PilotAction =
  | { name: 'click'; id: number }
  | { name: 'type'; id: number; text: string; submit: boolean }
  | { name: 'set_value'; id: number; value: string }
  | { name: 'press_key'; key: PilotKey }
  | { name: 'go_to'; page: PilotPage }
  | { name: 'wait'; seconds: number }
  | { name: 'done'; message: string }

interface PilotTool {
  name: PilotAction['name']
  description: string
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
}

const id = { type: 'integer', description: 'The control number from the latest page list, e.g. 12 for [12].' }

export const PILOT_TOOLS: PilotTool[] = [
  { name: 'click', description: 'Click a button, link, tab, chip or checkbox.', input_schema: { type: 'object', properties: { id }, required: ['id'] } },
  {
    name: 'type',
    description: 'Type text into a text box (replaces what is there). Set submit to true to press Enter afterwards, e.g. to send a message to Fret\'s chat box, which runs Fret\'s own commands.',
    input_schema: { type: 'object', properties: { id, text: { type: 'string' }, submit: { type: 'boolean' } }, required: ['id', 'text', 'submit'] },
  },
  {
    name: 'set_value',
    description: 'Set a slider or number to a value within its min and max, or pick a menu option by its text.',
    input_schema: { type: 'object', properties: { id, value: { type: 'string', description: 'A number for sliders, or the option text for menus.' } }, required: ['id', 'value'] },
  },
  { name: 'press_key', description: 'Press a keyboard shortcut on the page (Studio: Space plays, r records; Player: Space, n, p, v, f, t).', input_schema: { type: 'object', properties: { key: { type: 'string', enum: [...KEYS] } }, required: ['key'] } },
  { name: 'go_to', description: 'Open one of the app\'s pages.', input_schema: { type: 'object', properties: { page: { type: 'string', enum: [...PAGES] } }, required: ['page'] } },
  { name: 'wait', description: 'Wait for something to finish loading or rendering (1 to 8 seconds).', input_schema: { type: 'object', properties: { seconds: { type: 'number', minimum: 1, maximum: 8 } }, required: ['seconds'] } },
  { name: 'done', description: 'Stop driving and tell the player, in one or two short sentences, what you did and anything they need to do (like singing into the mic).', input_schema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] } },
]

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const intOf = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : undefined)

/** Checks a tool call from the model; anything malformed or unknown becomes undefined. */
export function pilotActionFromToolCall(name: string, input: unknown): PilotAction | undefined {
  if (!isObject(input)) return undefined
  const target = intOf(input.id)
  switch (name) {
    case 'click': return target ? { name, id: target } : undefined
    case 'type': return target && typeof input.text === 'string' ? { name, id: target, text: input.text.slice(0, 600), submit: input.submit === true } : undefined
    case 'set_value': return target && (typeof input.value === 'string' || typeof input.value === 'number') ? { name, id: target, value: String(input.value).slice(0, 80) } : undefined
    case 'press_key': return (KEYS as readonly string[]).includes(String(input.key)) ? { name, key: input.key as PilotKey } : undefined
    case 'go_to': return (PAGES as readonly string[]).includes(String(input.page)) ? { name, page: input.page as PilotPage } : undefined
    case 'wait': return typeof input.seconds === 'number' ? { name, seconds: Math.min(8, Math.max(0.5, input.seconds)) } : undefined
    case 'done': return { name, message: typeof input.message === 'string' ? input.message.slice(0, 600) : '' }
    default: return undefined
  }
}

/** One finished step, sent back to the model so it knows what happened. */
export interface PilotStep {
  action: PilotAction
  result: string
}
