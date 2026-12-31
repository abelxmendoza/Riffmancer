import type { VocalAsk } from '../studio/vocalCheck'
import type { StudioAction } from './bus'

/**
 * Whether Fret may press buttons in the app for the person. Asked once, the first time he needs to.
 * "yes": he moves his cursor to the button and presses it. "show": he points at it and the person presses.
 */
export type Hands = 'yes' | 'show'

const KEY = 'riffmancer.fret.hands'

export function getHands(): Hands | undefined {
  try { const value = window.localStorage.getItem(KEY); return value === 'yes' || value === 'show' ? value : undefined } catch { return undefined }
}

export function setHands(hands: Hands | undefined) {
  try { if (hands) window.localStorage.setItem(KEY, hands); else window.localStorage.removeItem(KEY) } catch { /* storage blocked */ }
}

/** What Fret says while he's at a button, and which button it is (matched on its label). */
export interface Button { say: string; find?: RegExp }

/** The button on the Sing screen that does what a vocal request asks. */
export function buttonForVocal(ask: VocalAsk): Button {
  switch (ask.kind) {
    case 'finish': case 'produce': case 'fix': return { say: ask.kind === 'finish' && ask.amount === 'singer' ? 'Matching you to the AI singer' : 'Finishing your vocal', find: /finish$/i }
    case 'match': case 'sound': case 'suggest-fx': case 'sections': return { say: 'Changing your sound', find: /settings$/i }
    case 'best': case 'lines': return { say: 'Going through your takes', find: /my takes$/i }
    case 'redo': return { say: 'Getting this line ready to sing again', find: /^sing (this line|it) again$/i }
    case 'words': return { say: 'Changing the words', find: /^change the words$/i }
    case 'undo': return { say: 'Undoing that', find: /^undo/i }
    case 'original': return { say: 'Going back to your original', find: /back to my original$/i }
    case 'clone-chorus': case 'polish-choruses': return { say: 'Working on the choruses', find: /^clone chorus$/i }
    case 'listen': return { say: 'Listening to your take' }
  }
}

/** The button for one of the Studio's actions. */
export function buttonForStudio(action: StudioAction): Button {
  switch (action.type) {
    case 'play': return { say: 'Playing the song', find: /^play$/i }
    case 'playLine': return { say: 'Playing that line', find: /^play$/i }
    case 'stop': return { say: 'Stopping', find: /^(stop|pause|play)$/i }
    case 'export': return { say: 'Saving your audio', find: /^export/i }
    case 'vocal': return buttonForVocal(action.ask)
    default: return { say: 'Working on it' }
  }
}
