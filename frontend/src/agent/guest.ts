import { useSyncExternalStore } from 'react'
import { loadSession } from './session'

/**
 * While the person's own AI works the page, it shows up as Fret: he goes to the control he's using and
 * says what he's doing, with a Stop that really stops it. Only on Riffmancer's own pages; in Suno or a DAW
 * there's no way to draw him.
 */
export interface Guest {
  on: boolean
  /** Whose AI it is: "Claude". */
  name: string
  doing: string
  working: boolean
  /** Stopped by the person. Every tool refuses until they let it carry on. */
  stopped: boolean
  at?: { x: number; y: number }
  /** Goes up with each click, so the ripple plays again. */
  taps: number
}

const NAMES = { claude: 'Claude', chatgpt: 'ChatGPT', muse: 'Muse' } as const
/** What each tool looks like from the outside, and the control it stands for. */
const ACTS: Record<string, { say: string; find?: RegExp }> = {
  get_status: { say: 'Seeing where we are' },
  remember_setup: { say: 'Noting what works for next time' },
  read_guide: { say: 'Reading how this works' },
  open_page: { say: 'Opening a page' },
  set_up_song: { say: 'Putting your song in', find: /^(title|song title|next: .*|make it in suno)/i },
  get_suno_steps: { say: 'Getting it ready for Suno', find: /suno/i },
  get_lyrics: { say: 'Reading the words', find: /^my lines$/i },
  change_line: { say: 'Changing a line', find: /^my lines$/i },
  pick_best_takes: { say: 'Picking your best takes', find: /^my lines$/i },
  finish_vocal: { say: 'Finishing your vocal', find: /^finish$/i },
  playback: { say: 'Working the player', find: /^(play|stop|pause)$/i },
  ask_fret: { say: 'Changing your sound', find: /^my sound$/i },
  check_mix: { say: 'Checking your mix', find: /^export/i },
  export_audio: { say: 'Saving your audio', find: /^export/i },
}
/** How long he hangs around between jobs, while the AI thinks. */
const LINGER = 60_000
export const STOPPED = 'The person pressed Stop. Don’t do anything else in Riffmancer until they tell you to carry on.'

let state: Guest = { on: false, name: 'Your AI', doing: '', working: false, stopped: false, taps: 0 }
let leaving: ReturnType<typeof setTimeout> | undefined
let jobs = 0
const listeners = new Set<() => void>()
const set = (changes: Partial<Guest>) => { state = { ...state, ...changes }; listeners.forEach((tell) => tell()) }

export const getGuest = () => state
export const onGuest = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell) } }
export const useGuest = () => useSyncExternalStore(onGuest, getGuest, getGuest)

/** The middle of the button this job stands for, if it's on screen. */
function spot(find: RegExp | undefined): Guest['at'] {
  if (!find || typeof document === 'undefined') return undefined
  for (const element of document.querySelectorAll<HTMLElement>('button, summary, input, a')) {
    const label = (element.getAttribute('aria-label') ?? element.innerText ?? '').replace('▾', '').trim()
    if (!find.test(label) || element.closest('[data-pilot-ignore]')) continue
    const box = element.getBoundingClientRect()
    if (box.width && box.top >= 0 && box.bottom <= window.innerHeight) return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }
  return undefined
}

/** Fret steps in for one job. Returns what to call when it's done. */
export function guestWorks(tool: string): () => void {
  const act = ACTS[tool] ?? { say: 'Working on it' }
  const memory = loadSession()
  clearTimeout(leaving)
  jobs++
  const go = () => { const at = spot(act.find); if (at) set({ at, taps: state.taps + 1 }) }
  set({ on: true, name: memory.opened.length ? NAMES[memory.ai] : 'Your AI', doing: act.say, working: true })
  go()
  // The page a job opens takes a moment to appear.
  const later = act.find && setTimeout(go, 700)
  return () => {
    clearTimeout(later)
    jobs = Math.max(0, jobs - 1)
    if (jobs) return
    set({ working: false })
    leaving = setTimeout(() => set({ on: false, at: undefined }), LINGER)
  }
}

/** Follows clicks the AI makes with a browser, not only the page's tools. */
export function guestTaps(x: number, y: number) {
  if (!state.on || state.stopped) return
  set({ at: { x, y }, taps: state.taps + 1 })
}

/** How long Fret stays at the button after pressing it. */
const FRET_STAYS = 2500
/** Set when the person stops an outside AI. Only "Let it carry on" lifts it, not Fret's own work. */
let guestLatch: string | undefined

/** Whether outside AIs must stop: the person pressed Stop on one and hasn't let it carry on. */
export const guestStopped = () => guestLatch !== undefined || (state.stopped && state.name !== 'Fret')

/**
 * Fret himself, working the app for the person: he goes to the button and says what he's doing.
 * Resolves once he's there, so the press happens where they can see it. Pressing Stop ends it.
 */
export function fretGoes(say: string, find?: RegExp): Promise<void> {
  clearTimeout(leaving)
  if (state.stopped && state.name !== 'Fret') guestLatch = state.name
  set({ on: true, name: 'Fret', doing: say, working: true, stopped: false })
  const at = spot(find)
  if (at) set({ at, taps: state.taps + 1 })
  leaving = setTimeout(() => {
    set({ working: false })
    leaving = setTimeout(() => {
      if (state.name !== 'Fret' || jobs) return
      // An outside AI the person stopped stays stopped, with its banner back.
      if (guestLatch !== undefined) set({ on: true, name: guestLatch, stopped: true, working: false, at: undefined })
      else set({ on: false, at: undefined })
    }, FRET_STAYS)
  }, FRET_STAYS)
  return new Promise((done) => setTimeout(done, at ? 450 : 0))
}

export function stopGuest() { clearTimeout(leaving); if (state.name !== 'Fret') guestLatch = state.name; set({ stopped: true, on: true }) }
/** The person saw Fret was stopped. An outside AI they stopped earlier stays stopped. */
export function fretDone() {
  clearTimeout(leaving)
  if (guestLatch !== undefined) set({ on: true, name: guestLatch, stopped: true, working: false, at: undefined })
  else set({ stopped: false, on: false, at: undefined })
}
export function resumeGuest() { clearTimeout(leaving); guestLatch = undefined; set({ stopped: false, on: false, at: undefined }) }
