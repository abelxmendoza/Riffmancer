import { addBot } from '../fretChat'
import { perform } from './act'
import { planOffline, type RecipeStep } from './recipes'
import { findByLabel, takeSnapshot, type Snapshot } from './snapshot'
import { beginPilot, endPilot, getPilot, stopWasRequested, updatePilot } from './store'
import { pilotActionFromToolCall, type PilotAction, type PilotStep } from './tools'

/**
 * Fret driving the app. With the live brain on, Claude looks at the page as text, picks one action,
 * sees the result and the new page, and repeats until the job is done (like computer use, but
 * reading the page instead of screenshots). Without it, Fret runs its built-in routines.
 */

const ENDPOINT = '/api/pilot'
export const MAX_STEPS = 25
const SETTLE_MS = 700
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export async function probePilotLive(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher(ENDPOINT, { method: 'GET', headers: { accept: 'application/json' } })
    if (!response.ok) return false
    return ((await response.json()) as { live?: boolean }).live === true
  } catch {
    return false
  }
}

interface NextStep { thought: string; action?: PilotAction; error?: string }

export async function askPilot(goal: string, steps: PilotStep[], page: string, fetcher: typeof fetch = fetch): Promise<NextStep> {
  const response = await fetcher(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ goal, steps, page }) })
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string }
    return { thought: '', error: body.error ?? `Live AI answered ${response.status}` }
  }
  const body = (await response.json()) as { thought?: string; action?: { name?: string; input?: unknown } }
  const action = body.action?.name ? pilotActionFromToolCall(body.action.name, body.action.input) : undefined
  return { thought: typeof body.thought === 'string' ? body.thought : '', action }
}

function describe(action: PilotAction, snapshot: Snapshot): string {
  const label = 'id' in action ? snapshot.elements.find((element) => element.id === action.id)?.label ?? '' : ''
  switch (action.name) {
    case 'click': return `Clicking "${label}"`
    case 'type': return `Typing "${action.text.slice(0, 40)}"`
    case 'set_value': return `Setting "${label}" to ${action.value}`
    case 'press_key': return `Pressing ${action.key}`
    case 'go_to': return `Opening ${action.page === 'riff' ? 'the Riff Lab' : action.page}`
    case 'wait': return 'Waiting for it to finish'
    case 'done': return 'Done'
  }
}

async function runLive(goal: string, pace: number) {
  const steps: PilotStep[] = []
  for (let index = 0; index < MAX_STEPS; index += 1) {
    if (stopWasRequested()) { addBot('🕹️ Okay, hands off. You have the wheel.'); return }
    await sleep(index ? SETTLE_MS : 0)
    const snapshot = takeSnapshot()
    updatePilot({ status: 'Looking at the screen…', step: index + 1 })
    let next: NextStep
    try {
      next = await askPilot(goal, steps, snapshot.text)
    } catch {
      next = { thought: '', error: 'I lost the connection to my live brain.' }
    }
    if (stopWasRequested()) { addBot('🕹️ Okay, hands off. You have the wheel.'); return }
    if (next.error || !next.action) { addBot(`🕹️ I had to stop: ${next.error ?? 'I wasn\'t sure what to do next.'}`); return }
    const { action } = next
    if (action.name === 'done') { addBot(`🕹️ ${action.message || 'Done.'}`); return }
    updatePilot({ status: next.thought || describe(action, snapshot) })
    const result = await perform(action, snapshot, { pace, goal })
    steps.push({ action, result })
  }
  addBot(`🕹️ I took ${MAX_STEPS} steps and stopped there so I don't run away with your session. Tell me what's left and I'll keep going.`)
}

async function waitForControl(pattern: RegExp, timeoutMs: number, kinds?: string[]) {
  const until = Date.now() + timeoutMs
  for (;;) {
    const snapshot = takeSnapshot()
    const found = findByLabel(snapshot, pattern, kinds)
    if (found || Date.now() > until || stopWasRequested()) return { snapshot, found }
    await sleep(250)
  }
}

/** Waits until Fret's chat stops thinking (the composer is enabled again). */
async function waitForChat(timeoutMs: number) {
  const until = Date.now() + timeoutMs
  await sleep(400)
  while (Date.now() < until && !stopWasRequested()) {
    const box = findByLabel(takeSnapshot(), /message fret|tell fret|ask fret/i, ['textbox'])
    if (box && !(box.el as HTMLTextAreaElement).disabled && !document.querySelector('[data-fret-busy="true"]')) return
    await sleep(300)
  }
}

async function runStep(step: RecipeStep, goal: string, pace: number): Promise<string | undefined> {
  const empty: Snapshot = { text: '', elements: [] }
  if (step.kind === 'go') { updatePilot({ status: `Opening ${step.page === 'riff' ? 'the Riff Lab' : step.page}` }); await perform({ name: 'go_to', page: step.page }, empty, { pace }); await sleep(SETTLE_MS); return }
  if (step.kind === 'wait') { await sleep(step.seconds * 1000); return }
  if (step.kind === 'waitWhile') {
    const until = Date.now() + step.seconds * 1000
    await sleep(600)
    while (Date.now() < until && !stopWasRequested() && findByLabel(takeSnapshot(), step.label)) {
      updatePilot({ status: `${step.what}… (it plays through once)`, target: undefined })
      await sleep(1000)
    }
    return
  }
  if (step.kind === 'chat') {
    const { snapshot, found } = await waitForControl(/message fret|tell fret|ask fret/i, 4000, ['textbox'])
    if (!found) return 'I couldn\'t find my chat box on this page.'
    updatePilot({ status: `Typing "${step.text.slice(0, 40)}"` })
    const typed = await perform({ name: 'type', id: found.id, text: step.text, submit: true }, snapshot, { pace, goal })
    if (typed.startsWith('Error')) return typed.replace(/^Error: /, '')
    await waitForChat(45000)
    return
  }
  if (step.doneIf && findByLabel(takeSnapshot(), step.doneIf)) return
  const { snapshot, found } = await waitForControl(step.label, 5000)
  if (!found) return step.optional ? undefined : `I couldn't find "${step.what}" on this page.`
  updatePilot({ status: `Clicking "${step.what}"` })
  const result = await perform({ name: 'click', id: found.id }, snapshot, { pace, goal })
  return result.startsWith('Error') ? result.replace(/^Error: /, '') : undefined
}

async function runOffline(goal: string, pace: number) {
  const plan = planOffline(goal)
  if (!plan.steps.length) {
    addBot('🕹️ I can drive the app, but without my live brain I only know a few routines: make a song in any genre, change it, next version, play it, sing over it, mute a song\'s vocals, pick presets, export, record a riff, or play a demo in the Player. Try "take the wheel: make a metal song, then sing over it".')
    return
  }
  for (const [index, step] of plan.steps.entries()) {
    if (stopWasRequested()) { addBot('🕹️ Okay, hands off. You have the wheel.'); return }
    updatePilot({ step: index + 1 })
    const problem = await runStep(step, goal, pace)
    if (problem) { addBot(`🕹️ I stopped: ${problem}`); return }
  }
  const skipped = plan.skipped.length ? ` I skipped "${plan.skipped.join('", "')}": that needs my live brain (ANTHROPIC_API_KEY on the server).` : ''
  addBot(`🕹️ Done: ${plan.understood.join(', then ')}.${skipped}`)
}

/** Starts Fret driving. Returns false if it's already driving. */
export async function runPilot(goal: string, options: { pace?: number; live?: boolean } = {}): Promise<boolean> {
  if (getPilot().running) return false
  beginPilot(goal)
  const pace = options.pace ?? (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 120 : 450)
  try {
    const live = options.live ?? (await probePilotLive())
    if (live) await runLive(goal, pace)
    else await runOffline(goal, pace)
  } catch (error) {
    addBot(`🕹️ Something went wrong while I was driving (${error instanceof Error ? error.message : 'unknown'}). You have the wheel.`)
  } finally {
    endPilot()
  }
  return true
}
