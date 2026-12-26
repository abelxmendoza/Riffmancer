import { DAWS } from '../lib/daws'
import { MCP_URL } from './assistants'
import { SITE } from './songLink'

/**
 * An AI session: the person's own AI runs Suno, Riffmancer and a DAW together. This picks the app to
 * open, writes the job, and remembers what worked, so the setup check happens once and never again.
 */
export type SessionAi = 'claude' | 'chatgpt' | 'muse'

/** Things the AI can say it reached. */
export const REACH = { suno: 'Suno', browser: 'the browser', riffmancer: 'Riffmancer’s own tools', daw: 'the DAW' } as const
export type Reach = keyof typeof REACH

export interface SessionMemory {
  ai: SessionAi
  /** A DAW's name, "Suno Studio", or empty for neither. */
  daw: string
  plan: string
  /** Setup steps ticked by hand. */
  ticked: string[]
  /** Which AIs have been opened from here, and which are known to work. */
  opened: SessionAi[]
  works: SessionAi[]
  /** What each AI said it can and can't reach. */
  reach: Partial<Record<SessionAi, Partial<Record<Reach, boolean>>>>
  /** The DAW it was reached with: another one needs its own check. */
  reachDaw?: string
}

const KEY = 'riffmancer.aiSession'
const FRESH: SessionMemory = { ai: 'claude', daw: 'Suno Studio', plan: '', ticked: [], opened: [], works: [], reach: {} }
const AIS: SessionAi[] = ['claude', 'chatgpt', 'muse']

export function loadSession(): SessionMemory {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}') as Partial<SessionMemory> | null
    const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : [])
    return {
      ...FRESH,
      ...(saved && AIS.includes(saved.ai as SessionAi) && { ai: saved.ai }),
      ...(typeof saved?.daw === 'string' && { daw: saved.daw }),
      ...(typeof saved?.plan === 'string' && { plan: saved.plan }),
      ...(typeof saved?.reachDaw === 'string' && { reachDaw: saved.reachDaw }),
      ticked: list(saved?.ticked), opened: list(saved?.opened), works: list(saved?.works),
      reach: saved?.reach && typeof saved.reach === 'object' ? saved.reach : {},
    }
  } catch { return { ...FRESH } }
}

export function saveSession(changes: Partial<SessionMemory>): SessionMemory {
  const next = { ...loadSession(), ...changes }
  try { window.localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode: it asks again next time */ }
  return next
}

const add = <T,>(list: readonly T[], item: T) => (list.includes(item) ? [...list] : [...list, item])

/** An AI used the page's tools, so the one opened from here got through. */
export function aiArrived() {
  const now = loadSession()
  if (now.opened.includes(now.ai) && !now.works.includes(now.ai)) saveSession({ works: add(now.works, now.ai) })
}

/** What the AI found on its first run. A thing that stopped working is checked again next time. */
export function rememberReach(found: Partial<Record<Reach, boolean>>) {
  const now = loadSession()
  saveSession({ works: add(now.works, now.ai), reach: { ...now.reach, [now.ai]: { ...now.reach[now.ai], ...found } }, ...(found.daw !== undefined && { reachDaw: now.daw }) })
}

export interface SetupStep { id: string; text: string; links?: { label: string; href: string }[]; copy?: string }

export const SUNO_MCP = 'https://api.suno.com/mcp'
/** Claude opens its own "add a connector" box with these filled in. Suno publishes its link at suno.com/mcp. */
export const claudeConnector = (name: string, url: string) => `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${name}&connectorUrl=${encodeURIComponent(url)}`

export const onDesktop = (daw: string) => DAWS.some((item) => item.name === daw && !item.runsOn.includes('browser'))

interface SessionApp { id: SessionAi; name: string; where: string; get: string; web: string; setup: (daw: string) => SetupStep[]; launch: (prompt: string) => string | undefined; limit?: (daw: string) => string | undefined }

export const NOT_THE_PROJECT = 'This has nothing to do with the project open in this chat. Don’t read, change or run anything in it.'

/** Launch links and settings from each company's own help pages, checked December 2026. */
export const SESSION_APPS: SessionApp[] = [
  {
    id: 'claude', name: 'Claude', where: 'Desktop app', get: 'https://claude.com/download', web: 'https://claude.ai/new',
    launch: (prompt) => `claude://cowork/new?q=${encodeURIComponent(prompt)}`,
    setup: (daw) => [
      { id: 'app', text: 'Get the Claude desktop app and sign in.', links: [{ label: 'Get Claude', href: 'https://claude.com/download' }] },
      { id: 'connect', text: 'Add these two connectors. Suno asks you to sign in.', links: [{ label: 'Add Suno', href: claudeConnector('Suno', SUNO_MCP) }, { label: 'Add Riffmancer', href: claudeConnector('Riffmancer', MCP_URL) }] },
      { id: 'chrome', text: 'Add Claude in Chrome, so it can work Riffmancer in your own browser.', links: [{ label: 'Get the extension', href: 'https://claude.ai/chrome' }] },
      ...(onDesktop(daw) ? [{ id: 'computer', text: `For ${daw}: turn on “Enable computer use” in Claude’s settings. It needs a paid plan, on Mac or Windows.` }] : []),
    ],
  },
  {
    id: 'chatgpt', name: 'ChatGPT and Codex', where: 'One desktop app', get: 'https://chatgpt.com/download', web: 'https://chatgpt.com/',
    // The link can't open a chat without a project: it lands in the last one used, so the prompt says to leave it alone.
    launch: (prompt) => `codex://new?prompt=${encodeURIComponent(`${prompt}\n\n${NOT_THE_PROJECT}`)}`,
    setup: (daw) => [
      { id: 'app', text: 'Get the ChatGPT desktop app and sign in. Codex is inside it.', links: [{ label: 'Get ChatGPT', href: 'https://chatgpt.com/download' }] },
      { id: 'connect', text: 'Add Suno’s plugin and sign in to Suno.', links: [{ label: 'Add Suno', href: 'https://chatgpt.com/plugins/suno?open_in_app=1' }] },
      ...(onDesktop(daw) ? [{ id: 'computer', text: `For ${daw}: open Settings, then Computer use. On a Mac, allow Screen Recording and Accessibility when it asks.` }] : []),
    ],
  },
  {
    id: 'muse', name: 'Muse', where: 'In your browser', get: 'https://muse.ai/', web: 'https://muse.ai/',
    // Muse has no published way to type a prompt in, so it's copied.
    launch: () => undefined,
    setup: () => [
      { id: 'app', text: 'Sign in to Muse.', links: [{ label: 'Open Muse', href: 'https://muse.ai/' }] },
      { id: 'chrome', text: 'Ask Muse for its Chrome extension, so it can work Suno and Riffmancer in your own Chrome.' },
      { id: 'connect', text: 'Paste this to connect both, and approve it.', copy: `Create two custom connectors: Riffmancer at ${MCP_URL} (no sign-in) and Suno at ${SUNO_MCP} (I'll sign in).` },
    ],
    limit: (daw) => (onDesktop(daw) ? `Muse works in the browser, so it can’t run ${daw}. It can do the rest, or choose Claude or ChatGPT.` : undefined),
  },
]
export const sessionApp = (id: SessionAi) => SESSION_APPS.find((app) => app.id === id)!

/** Known to work with these apps, so there's nothing left to set up or check. */
export const isLearned = (memory: SessionMemory) => memory.works.includes(memory.ai) && (!onDesktop(memory.daw) || memory.ai === 'muse' || (memory.reachDaw === memory.daw && memory.reach[memory.ai]?.daw === true))

/** The whole job, for the AI to follow. `home` is the copy of Riffmancer the person has open. */
export function sessionPrompt(memory: SessionMemory, home = SITE): string {
  const { daw, ai } = memory, desktop = onDesktop(daw) && ai !== 'muse', known = memory.reach[ai] ?? {}
  const works = (Object.keys(REACH) as Reach[]).filter((key) => known[key] && (key !== 'daw' || memory.reachDaw === daw)).map((key) => (key === 'daw' ? daw : REACH[key]))
  const missing = (Object.keys(REACH) as Reach[]).filter((key) => known[key] === false && (key !== 'daw' || memory.reachDaw === daw)).map((key) => (key === 'daw' ? daw : REACH[key]))
  const dawHow = daw === 'Suno Studio'
    ? 'Suno Studio (https://suno.com/studio, in the browser) is where it gets mixed. Ask for changes in its chat bar.'
    : desktop ? `${daw} is on my computer. Use its own connector if you have one, or computer use. ${DAWS.find((item) => item.name === daw)!.bringIn} Work in a new project and never overwrite or delete one of mine.`
      : daw && !onDesktop(daw) ? `${daw} runs in the browser. ${DAWS.find((item) => item.name === daw)?.bringIn ?? ''} Work in a new project.` : ''
  return [
    `Run a music session with me in Suno, Riffmancer${daw ? ` and ${daw === 'Suno Studio' ? 'Suno Studio' : daw}` : ''}. You work the apps. I choose, listen and sing.`,
    `Read ${SITE}/llms.txt first. It has the steps and the rules.`,
    `What I want: ${memory.plan.trim() || 'ask me, in one short question.'}`,
    [
      'How to work:',
      '- Start with a short plan: each step, which app, and whether it’s yours or mine. Wait for my OK.',
      `- Riffmancer is home base. Open ${home}/#/studio in my own browser, call get_status there, and come back to it after every step.`,
      '- Use Suno’s own connector or plugin. If you don’t have it, ask me to add it at https://suno.com/mcp. Use the Suno website only if I can’t, and in my own Chrome, because its human check gets stuck in built-in browsers.',
      ...(dawHow ? [`- ${dawHow}`] : []),
      '- You can’t judge sound, so don’t guess. finish_vocal and check_mix in Riffmancer measure it. Then I listen.',
      '- Ask before you spend credits, buy, publish, delete or replace anything. Never start a recording. I press Record.',
    ].join('\n'),
    isLearned(memory)
      ? `Setup already works${works.length ? ` (${works.join(', ')})` : ''}, so don’t check it.${missing.length ? ` Not available: ${missing.join(', ')}.` : ''} If something fails, tell me the one thing to fix and keep going.`
      : `This is our first time, so take a minute to check that you can reach Suno, my browser${desktop ? `, Riffmancer and ${daw}` : ' and Riffmancer'}. If something is missing, tell me the one thing to turn on, and go on with what works. Then call remember_setup on the Riffmancer page, so we skip this next time.`,
  ].join('\n\n')
}

const OPEN = 'riffmancer:ai-session'
export const openAiSession = () => window.dispatchEvent(new Event(OPEN))
export const onOpenAiSession = (open: () => void) => { window.addEventListener(OPEN, open); return () => window.removeEventListener(OPEN, open) }
