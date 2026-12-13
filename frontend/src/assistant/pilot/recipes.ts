import type { PilotPage } from './tools'

/**
 * Fret's built-in driving routines, used when the live brain (Claude) isn't switched on.
 * A request is split into clauses ("make a metal song, then sing over it") and each clause
 * becomes a few steps that find controls by what they say.
 */

export type RecipeStep =
  | { kind: 'go'; page: PilotPage }
  | { kind: 'click'; label: RegExp; what: string; optional?: boolean; /** Skip the click when this already shows (e.g. a Stop button means it's playing). */ doneIf?: RegExp }
  | { kind: 'chat'; text: string }
  | { kind: 'wait'; seconds: number }
  /** Waits while a control showing this label is on screen (a song recording into the Studio in real time). */
  | { kind: 'waitWhile'; label: RegExp; what: string; seconds: number }

export interface Plan {
  steps: RecipeStep[]
  /** Clauses Fret understood, in plain words, for its reply. */
  understood: string[]
  /** Clauses it couldn't turn into steps. */
  skipped: string[]
}

const GENRE = /\b(post[ -]?punk|metal|punk|drum (?:and|&|n) bass|dnb|reggaeton|boom ?bap|house|doom|shoegaze|trap|techno|synthwave|hip ?hop|lo-?fi)\b/i

/** Splits "make a metal song, then sing over it and pick my presets" into its parts. */
export function splitClauses(goal: string): string[] {
  return goal
    .split(/\s*(?:,|;|\.|\bthen\b|\band then\b|\bafter that\b|\band\b(?=\s+(?:then\s+)?(?:play|sing|mute|pick|export|record|open|go|take|show|make|give|add|start|next|change|switch|turn)))\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 1)
}

function clauseSteps(clause: string): RecipeStep[] | undefined {
  const lower = clause.toLowerCase()
  if (/\b(next|another|different) (one|song|beat|version|take)\b|^next\b/.test(lower)) {
    return [{ kind: 'go', page: 'create' }, { kind: 'click', label: /^next\b/i, what: 'Next' }, { kind: 'wait', seconds: 2 }]
  }
  if (/\b(mute|remove|kill|strip|take out)\b.*\bvocals?\b|\bkaraoke\b/.test(lower)) {
    return [{ kind: 'go', page: 'studio' }, { kind: 'click', label: /mute the song.s vocals/i, what: 'Mute the song\'s vocals' }, { kind: 'wait', seconds: 3 }]
  }
  if (/\bpresets?\b/.test(lower) && /\b(pick|choose|set|find|best|perfect)\b/.test(lower)) {
    return [{ kind: 'go', page: 'studio' }, { kind: 'click', label: /pick my presets/i, what: 'Pick my presets' }, { kind: 'wait', seconds: 1 }]
  }
  if (/\b(sing over|vocals? over|put (my )?vocals|record (my )?vocals|to the studio|into the studio)\b/.test(lower)) {
    return [{ kind: 'click', label: /sing over it/i, what: 'Sing over it', optional: true }, { kind: 'waitWhile', label: /recording.*stop/i, what: 'Recording the song into the Studio', seconds: 360 }, { kind: 'go', page: 'studio' }, { kind: 'wait', seconds: 1 }]
  }
  if (/\bexport|bounce|download\b/.test(lower)) {
    return [{ kind: 'go', page: 'studio' }, { kind: 'click', label: /export mix/i, what: 'Export mix (WAV)' }]
  }
  if (/\b(record|tab)\b.*\b(riff|guitar|bass|playing)\b|\briff lab\b/.test(lower)) {
    return [{ kind: 'go', page: 'riff' }, { kind: 'click', label: /^● record$|^record$/i, what: 'Record' }]
  }
  if (/\b(visuals?|player|demo)\b/.test(lower)) {
    return [{ kind: 'go', page: 'player' }, ...(/\bdemo|play\b/.test(lower) ? [{ kind: 'click' as const, label: /play a demo/i, what: 'Play a demo' }] : [])]
  }
  if (/^(play|listen|hear|blast|press play)\b|\bplay (it|the song|that)\b/.test(lower)) {
    return [{ kind: 'click', label: /^play( the song| the riff)?$/i, what: 'Play', doneIf: /^stop$/i }]
  }
  if (/^stop\b/.test(lower)) return [{ kind: 'click', label: /^stop$/i, what: 'Stop' }]
  if (/^(open|go to|show me) (the )?(create|studio|riff lab|player|home)/.test(lower)) {
    const page = /studio/.test(lower) ? 'studio' : /riff/.test(lower) ? 'riff' : /player/.test(lower) ? 'player' : /home/.test(lower) ? 'home' : 'create'
    return [{ kind: 'go', page }]
  }
  // Anything about the song itself (make one, change it, add instruments) goes through Fret's chat on Create.
  if (GENRE.test(lower) || /\b(make|write|give me|create)\b.*\b(song|beat|track|instrumental|riddim)\b|\b(faster|slower|heavier|darker|louder|bpm|tempo|key of|drums?|bass|guitars?|synths?|chorus|verse|bridge|drop|intro|outro)\b/.test(lower)) {
    return [{ kind: 'go', page: 'create' }, { kind: 'chat', text: clause }, { kind: 'wait', seconds: 2 }]
  }
  return undefined
}

export function planOffline(goal: string): Plan {
  const plan: Plan = { steps: [], understood: [], skipped: [] }
  for (const clause of splitClauses(goal)) {
    const steps = clauseSteps(clause)
    if (steps) { plan.steps.push(...steps); plan.understood.push(clause) } else plan.skipped.push(clause)
  }
  // Drop a page change that repeats the last one.
  let page: PilotPage | undefined
  plan.steps = plan.steps.filter((step) => {
    if (step.kind !== 'go') return true
    const repeat = step.page === page
    page = step.page
    return !repeat
  })
  return plan
}
