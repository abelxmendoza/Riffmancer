import { askFret, dispatchStudio, getStudioStatus, holdMic, readStudioView, type StudioView } from '../assistant/bus'
import { getMessages } from '../assistant/fretChat'
import { describeScreen } from '../assistant/screen'
import { wantsPilot } from '../assistant/pilot/intent'
import { GENRES } from '../beatmaker/genres'
import { hrefFor, routeFromHash, type Route } from '../lib/route'
import { assistantPrompt, loadDraft, receiveDraft, SUNO_LIMITS } from '../studio/songDraft'
import { AGENT_GUIDE } from './guide'
import { getGuest, guestStopped, guestWorks, STOPPED } from './guest'
import { aiArrived, REACH, rememberReach, type Reach } from './session'
import { cleanSong } from './songLink'

/**
 * What an AI assistant can do on this page, as named actions instead of guessed clicks. The same list
 * goes to browsers that support WebMCP (document.modelContext) and to window.riffmancer. Every action
 * goes through the same command bus as Fret and the buttons, so it can't do anything a person can't
 * see and undo. Recording is left out on purpose: only a person turns on their microphone.
 */
export interface PageTool {
  name: string
  description: string
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties: false }
  annotations: { readOnlyHint: boolean; untrustedContentHint?: boolean }
  execute: (input: Record<string, unknown>) => Promise<unknown>
}

const PAGES = { home: 'home', sing: 'studio', learn: 'learn', make: 'create', riff_lab: 'riff', lyrics: 'lyrics', practice: 'practice', live: 'live', instruments: 'instruments', player: 'player', library: 'library' } as const satisfies Record<string, Route>
const EXPORTS = { finished_song: 'mix', my_vocal: 'vocal', my_vocal_no_effects: 'dryVocal', stems: 'stems', vocal_and_suno_stems: 'sunoPack', song_file: 'songFile' } as const

const sleep = (ms: number) => new Promise((done) => window.setTimeout(done, ms))
const none = { type: 'object', properties: {}, additionalProperties: false } as const
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

async function until(ready: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms
  while (Date.now() < end) { if (ready()) return true; await sleep(100) }
  return ready()
}

/** Opens the sing page and waits for its session to load. */
async function studio(): Promise<StudioView> {
  if (routeFromHash(window.location.hash) !== 'studio') window.location.hash = hrefFor('studio')
  await until(() => Boolean(readStudioView()?.loaded), 10_000)
  const view = readStudioView()
  if (!view) throw new Error('The sing page did not open. Reload Riffmancer and try again.')
  return view
}

async function song(): Promise<StudioView> {
  const view = await studio()
  if (!view.song || view.settingUp) throw new Error('No song is open to sing yet. Call get_status to see what to do.')
  return view
}

const MIC = 'That turns on the microphone, so nothing was recorded. Only the person can start it: ask them to press the button.'
const RECORDING = 'You are recording. Ask the person to press Stop first.'

/** Runs something Fret answers in the chat, and returns what he said once the work is over. */
async function fretSays(run: () => void, patience = 45_000): Promise<unknown> {
  const last = getMessages().at(-1)?.id ?? 0
  const said = () => getMessages().filter((message) => message.from === 'bot' && message.id > last)
  const started = Date.now()
  let quiet = 0
  run()
  while (Date.now() - started < patience) {
    await sleep(150)
    const now = said()
    const busy = Boolean(readStudioView()?.busy) || now.some((message) => message.pending)
    quiet = busy ? 0 : quiet + 1
    if (!busy && now.length ? quiet >= 5 : quiet >= 40) break
  }
  const busy = readStudioView()?.busy
  const replies = said().filter((message) => !message.pending).map((message) => [message.text, ...(message.list ?? []).map((item) => `- ${item}`), ...(message.lyrics ?? [])].join('\n'))
  if (busy) return { still_working: busy, said: replies, next: 'Wait a few seconds, then call get_status.' }
  return { said: replies.length ? replies : ['No reply. Call get_status to see where things are.'] }
}

function nextStep(view: StudioView | undefined): string {
  if (!view) return 'Call open_page with page "sing", or set_up_song with the words.'
  if (view.recording) return 'The person is recording. Wait for them to finish.'
  if (view.busy) return 'Riffmancer is working. Wait a few seconds and call get_status again.'
  if (!view.song || view.settingUp) {
    return loadDraft('post-punk').lyrics.trim()
      ? 'The words are ready. Call get_suno_steps, make the song in Suno, then add its two files (the stems zip and the full song as WAV) with "Choose files" on this page. If you can’t attach files, ask the person to drop them in.'
      : 'No song yet. If the person has Suno files, choose "I have a Suno song" and add them. If not, write one together and call set_up_song.'
  }
  if (!view.takes) return 'The song is ready to sing. This part is the person’s: headphones on, "Check my mic", then "Record from the top". You can’t record for them.'
  if (!view.finish) return `They have ${view.takes === 1 ? 'a take' : `${view.takes} takes`}. ${view.takes > 1 ? 'Call pick_best_takes, then ' : 'Call '}finish_vocal.`
  if (view.finish === 'out of date') return 'Their lines changed since the vocal was finished. Call finish_vocal again.'
  return 'The vocal is finished. Ask the person to compare "How you sang it" with "Finished" under Finish. If they like it, call check_mix, then export_audio.'
}

export const PAGE_TOOLS: PageTool[] = [
  {
    name: 'get_status',
    description: 'What is open in Riffmancer right now, and what to do next. Call this first, and after every step.',
    inputSchema: none,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async () => {
      const route = routeFromHash(window.location.hash)
      if (route === 'studio') await until(() => Boolean(readStudioView()?.loaded), 5000)
      const view = route === 'studio' ? readStudioView() : undefined
      const draft = loadDraft('post-punk')
      return {
        page: Object.entries(PAGES).find(([, target]) => target === route)?.[0] ?? route,
        song: view?.settingUp ? undefined : view?.song,
        ...(view?.song && !view.settingUp && { lines: view.lines.length, takes: view.takes, finished_vocal: view.finish ?? 'no' }),
        playing: view?.playing ?? false,
        recording: view?.recording ?? false,
        working_on: view?.busy,
        problem: view?.error,
        draft_song: draft.lyrics.trim() ? { title: draft.title, style: draft.style } : undefined,
        on_screen: describeScreen(route).context,
        next: nextStep(view),
      }
    },
  },
  {
    name: 'remember_setup',
    description: 'After checking which apps you can reach in the first session, save it here so the check is skipped next time. Also use it when something stops or starts working.',
    inputSchema: { type: 'object', properties: Object.fromEntries((Object.keys(REACH) as Reach[]).map((key) => [key, { type: 'boolean', description: `You can use ${REACH[key]}.` }])), additionalProperties: false },
    annotations: { readOnlyHint: false },
    execute: async (input) => {
      const found = Object.fromEntries((Object.keys(REACH) as Reach[]).filter((key) => typeof input[key] === 'boolean').map((key) => [key, input[key] as boolean]))
      if (!Object.keys(found).length) throw new Error(`Say true or false for at least one of: ${Object.keys(REACH).join(', ')}.`)
      rememberReach(found)
      return 'Saved in this browser. The next session skips the check.'
    },
  },
  {
    name: 'read_guide',
    description: 'How to take someone from an idea to a finished song with Suno and Riffmancer, and the rules to follow.',
    inputSchema: none,
    annotations: { readOnlyHint: true },
    execute: async () => AGENT_GUIDE,
  },
  {
    name: 'open_page',
    description: 'Go to a page of Riffmancer.',
    inputSchema: { type: 'object', properties: { page: { type: 'string', enum: Object.keys(PAGES) } }, required: ['page'], additionalProperties: false },
    annotations: { readOnlyHint: false },
    execute: async ({ page }) => {
      const route = PAGES[page as keyof typeof PAGES]
      if (!route) throw new Error(`Pages: ${Object.keys(PAGES).join(', ')}.`)
      if (getStudioStatus().recording) throw new Error(RECORDING)
      if (page === 'sing') dispatchStudio({ type: 'sing' })
      window.location.hash = hrefFor(route)
      if (route === 'studio') await studio()
      return `Opened ${page}.`
    },
  },
  {
    name: 'set_up_song',
    description: 'Put a new song’s words into Riffmancer, ready to be made in Suno. Agree on the words with the person first. A different draft they had is set aside, not lost.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        style: { type: 'string', description: `For Suno: genre, mood, instruments, voice, tempo. Under ${SUNO_LIMITS.style} characters, no artist names.` },
        exclude: { type: 'string', description: 'Styles to avoid.' },
        lyrics: { type: 'string', description: `One sung line per line, parts marked like [Verse 1] and [Chorus]. Under ${SUNO_LIMITS.lyrics} characters.` },
        genre: { type: 'string', enum: GENRES.map((genre) => genre.id), description: 'Sets the vocal effects.' },
      },
      required: ['title', 'style', 'lyrics'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
    execute: async (input) => {
      const next = cleanSong(input)
      if (!next) throw new Error('The song needs lyrics.')
      if (getStudioStatus().recording) throw new Error(RECORDING)
      const over = (['style', 'lyrics'] as const).filter((key) => (next[key]?.length ?? 0) > SUNO_LIMITS[key])
      if (over.length) throw new Error(`Too long for Suno: ${over.map((key) => `${key} is ${next[key]!.length} characters, the limit is ${SUNO_LIMITS[key]}`).join('; ')}.`)
      const aside = openDraft(next)
      await studio()
      return { ready: true, set_aside: aside ? 'Their earlier draft is kept. "Swap back to my other draft" on the page brings it back.' : undefined, next: 'Call get_suno_steps.' }
    },
  },
  {
    name: 'get_suno_steps',
    description: 'The title, style and lyrics of the draft, with the steps for making it in Suno and getting the right files.',
    inputSchema: none,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async () => {
      const draft = loadDraft('post-punk')
      if (!draft.lyrics.trim()) throw new Error('No draft yet. Call set_up_song first.')
      return assistantPrompt(draft)
    },
  },
  {
    name: 'get_lyrics',
    description: 'The sung lines of the song that is set up, numbered from 1, with estimated start times in seconds.',
    inputSchema: none,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async () => ({ lines: (await song()).lines.map((line, index) => ({ line: index + 1, ...line })) }),
  },
  {
    name: 'change_line',
    description: 'Change the words of one line, everywhere it is sung. The AI singer still sings the old words, so the person has to sing the new ones.',
    inputSchema: { type: 'object', properties: { line: { type: 'integer', minimum: 1 }, words: { type: 'string' } }, required: ['line', 'words'], additionalProperties: false },
    annotations: { readOnlyHint: false },
    execute: async ({ line, words }) => {
      const view = await song()
      const index = Number(line) - 1
      if (!Number.isInteger(index) || !view.lines[index]) throw new Error(`Lines go from 1 to ${view.lines.length}.`)
      if (!text(words)) throw new Error('Give the new words.')
      return fretSays(() => dispatchStudio({ type: 'vocal', ask: { kind: 'words', line: index, to: text(words) } }))
    },
  },
  {
    name: 'pick_best_takes',
    description: 'Choose the best recorded take for every line. The scores are estimates.',
    inputSchema: none,
    annotations: { readOnlyHint: false },
    execute: async () => { await song(); return fretSays(() => dispatchStudio({ type: 'vocal', ask: { kind: 'best' } })) },
  },
  {
    name: 'finish_vocal',
    description: 'Make one finished vocal from the person’s takes: noise out, timing and notes moved toward the AI singer, loudness evened out. The takes are never changed. Can take a minute.',
    inputSchema: { type: 'object', properties: { amount: { type: 'string', enum: ['light', 'medium', 'tight', 'singer', 'original'], description: 'Start with medium. singer: as close to the AI singer as it gets (pitch and timing follow them, breaths quieted, softer S sounds, a double). original: switch the finish off and put back their sound from before the first fix (effects, level, tuning). Edits to the takes themselves, like noise clean-up, stay. Use it when they don’t like a finish.' } }, additionalProperties: false },
    annotations: { readOnlyHint: false },
    execute: async ({ amount }) => {
      const view = await song()
      if (!view.takes) throw new Error('Nothing is recorded yet. Only the person can record.')
      if (amount === 'original') return fretSays(() => dispatchStudio({ type: 'vocal', ask: { kind: 'original' } }))
      const how = amount === 'light' || amount === 'tight' || amount === 'singer' ? amount : 'medium'
      return fretSays(() => dispatchStudio({ type: 'vocal', ask: { kind: 'finish', amount: how } }))
    },
  },
  {
    name: 'playback',
    description: 'Play or stop the song, or play one lyric line (numbered from 1, as get_lyrics lists them) with a short run-up; it stops by itself after the line. If no sound comes out, ask the person to click the page once, because browsers block sound until then.',
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['play', 'stop', 'play_line'] }, line: { type: 'integer', minimum: 1, description: 'For play_line: the line number.' } }, required: ['action'], additionalProperties: false },
    annotations: { readOnlyHint: false },
    execute: async ({ action, line }) => {
      const view = await song()
      if (view.recording) throw new Error(RECORDING)
      if (action === 'play_line') {
        const index = typeof line === 'number' ? Math.round(line) - 1 : -1
        if (index < 0 || index >= view.lines.length) throw new Error(`Say which line, from 1 to ${view.lines.length}.`)
        dispatchStudio({ type: 'playLine', line: index })
        await until(() => Boolean(readStudioView()?.playing), 4000)
        return `Playing line ${index + 1}: “${view.lines[index].words}”. It stops by itself.`
      }
      dispatchStudio({ type: action === 'stop' ? 'stop' : 'play' })
      await until(() => Boolean(readStudioView()?.playing) === (action !== 'stop'), 4000)
      return readStudioView()?.playing ? 'Playing.' : 'Stopped.'
    },
  },
  {
    name: 'ask_fret',
    description: 'Ask Fret, Riffmancer’s built-in helper, in plain words. He follows set rules and is not an AI model, so keep it short: "clean up my vocals", "less reverb", "match the original singer", "fix my timing", "listen to my take", "undo", "make a dark post punk song".',
    inputSchema: { type: 'object', properties: { request: { type: 'string', maxLength: 500 } }, required: ['request'], additionalProperties: false },
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    execute: async ({ request }) => {
      const ask = text(request).slice(0, 500)
      if (!ask) throw new Error('Say what you want Fret to do.')
      if (getStudioStatus().recording) throw new Error(RECORDING)
      // Fret driving the app himself presses real buttons, Record included.
      if (wantsPilot(ask)) throw new Error('Fret can’t take over the app for an AI. Ask for one thing at a time.')
      const release = holdMic()
      let answer: unknown
      try { answer = await fretSays(() => askFret(ask)) } finally { if (release()) answer = undefined }
      if (!answer) throw new Error(MIC)
      return answer
    },
  },
  {
    name: 'check_mix',
    description: 'Measure the open song: is the voice too quiet, covered, uneven or distorted, and is the low end clean? Returns what to fix and a message to paste into the chat in Suno Studio. Changes nothing. The numbers are estimates.',
    inputSchema: none,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: async () => {
      const view = await song()
      if (view.recording) throw new Error(RECORDING)
      const [{ readOpenSong }, { runMixCheck }, { studioMessage }] = await Promise.all([import('../mix/tracks'), import('../mix/run'), import('../mix/mixCheck')])
      const tracks = readOpenSong()?.tracks()
      if (!tracks) throw new Error('This only works on a song set up to sing.')
      const report = await runMixCheck(tracks, () => undefined)
      return {
        voice: view.takes ? 'their recording, compared with the AI singer' : 'the AI singer, because nothing is recorded yet',
        findings: report.findings.map(({ title, why, byHand, level }) => ({ title, why, fix: byHand, optional: level === 'try' })),
        message_for_suno_studio: studioMessage(report.findings) || undefined,
        next: report.findings.length ? 'Tell the person in plain words. For a closer look at each instrument, they can choose "Check my mix" in the Export menu and add the stems.' : 'Nothing stands out. Tell them, and let their ears decide.',
      }
    },
  },
  {
    name: 'export_audio',
    description: 'Save audio to the person’s downloads: the finished song, only their voice (the one file to add in Suno Studio), every part, their voice zipped with the original Suno stems, or a song file that reopens in Riffmancer anywhere.',
    inputSchema: { type: 'object', properties: { what: { type: 'string', enum: Object.keys(EXPORTS) } }, required: ['what'], additionalProperties: false },
    annotations: { readOnlyHint: false },
    execute: async ({ what }) => {
      const view = await song()
      const kind = EXPORTS[what as keyof typeof EXPORTS]
      if (!kind) throw new Error(`Choose one of: ${Object.keys(EXPORTS).join(', ')}.`)
      if (view.recording) throw new Error(RECORDING)
      if (!view.takes && kind !== 'stems' && kind !== 'songFile') throw new Error('Nothing is recorded yet, so there is no voice to export.')
      dispatchStudio({ type: 'export', what: kind })
      await until(() => Boolean(readStudioView()?.busy), 1500)
      await until(() => !readStudioView()?.busy, 60_000)
      const now = readStudioView()
      if (now?.busy) return { still_working: now.busy, next: 'Wait, then call get_status.' }
      if (now?.error) throw new Error(now.error)
      return now?.notice ?? 'Saved to downloads.'
    },
  },
]

/** Shows a song that arrived from an AI on the "Make it in Suno" step. */
export function openDraft(next: NonNullable<ReturnType<typeof cleanSong>>): boolean {
  const genre = GENRES.some((item) => item.id === next.genre) ? next.genre : undefined
  const aside = receiveDraft({ ...next, genre }, 'post-punk')
  dispatchStudio({ type: 'newSong' })
  if (routeFromHash(window.location.hash) !== 'studio') window.location.hash = hrefFor('studio')
  return aside
}

/** Runs a tool by name with checked input. Errors come back as text an AI can act on. */
export async function callPageTool(name: string, input: unknown = {}): Promise<unknown> {
  const tool = PAGE_TOOLS.find((item) => item.name === name)
  if (!tool) return { error: `No tool called "${name}". Tools: ${PAGE_TOOLS.map((item) => item.name).join(', ')}.` }
  aiArrived()
  // Stop on the screen means stop: nothing runs until the person lets it.
  if (guestStopped()) return { error: STOPPED }
  const done = guestWorks(name)
  try { return await runTool(tool, input) } finally { done() }
}

async function runTool(tool: PageTool, input: unknown): Promise<unknown> {
  let given = input
  if (typeof given === 'string') try { given = JSON.parse(given) } catch { return { error: 'The input must be an object.' } }
  try {
    return await tool.execute(given && typeof given === 'object' ? given as Record<string, unknown> : {})
  } catch (reason) {
    return { error: reason instanceof Error ? reason.message : 'That did not work.' }
  }
}
