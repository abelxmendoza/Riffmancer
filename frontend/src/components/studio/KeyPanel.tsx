import { useEffect, useRef, useState } from 'react'
import { noteName } from '../../beatmaker/theory'
import type { Voice } from '../../lyrics/guide'
import type { StudioProject } from '../../studio/project'
import { hasSung, KEY_LIMIT, keyWords, suggestKey, sungRange } from '../../studio/songKey'

const VOICES: [Voice, string][] = [['low', 'Low'], ['mid', 'Middle'], ['high', 'High']]
const small = 'min-h-11 rounded-full border border-foreground/20 px-4 py-2 text-sm font-bold text-foreground/80 hover:border-foreground/50 hover:text-foreground disabled:opacity-40'

interface KeyPanelProps { project: StudioProject; busy: boolean; onKey: (semitones: number) => void; onFreshCopy: () => void }

/** Moves the song higher or lower to suit a voice, at the same speed. */
export function KeyPanel({ project, busy, onKey, onFreshCopy }: KeyPanelProps) {
  const now = project.sing?.key ?? 0
  const [wanted, setWanted] = useState(now)
  const [voice, setVoice] = useState<Voice>()
  useEffect(() => { if (!busy) setWanted(now) }, [now, busy])
  // A few presses in a row are one change, so the song is only remade once.
  const go = useRef(onKey)
  go.current = onKey
  useEffect(() => {
    if (wanted === now || busy) return
    const timer = window.setTimeout(() => go.current(wanted), 900)
    return () => window.clearTimeout(timer)
  }, [wanted, now, busy])

  if (hasSung(project)) return (
    <div className="pt-4">
      <p className="text-sm leading-6 text-foreground/75">You’ve recorded in this key ({keyWords(now).toLowerCase()}), and your takes would clash with another one. A copy starts with no takes, and this song stays as it is.</p>
      <button type="button" onClick={onFreshCopy} disabled={busy} className={`${small} mt-3`}>Make a copy for another key</button>
    </div>
  )

  // Notes in the project are already in the key you hear. While you're choosing, they move with your choice.
  const range = sungRange(project.sing?.notes)
  const original = range && { low: range.low - now, high: range.high - now }
  const idea = voice && original && suggestKey(original, voice)
  return (
    <div className="grid gap-x-10 gap-y-5 pt-4 md:grid-cols-2">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={small} disabled={busy || wanted <= -KEY_LIMIT} onClick={() => setWanted((key) => key - 1)}>Lower</button>
          <output aria-live="polite" className="min-w-28 text-center text-lg font-black text-foreground">{keyWords(wanted)}</output>
          <button type="button" className={small} disabled={busy || wanted >= KEY_LIMIT} onClick={() => setWanted((key) => key + 1)}>Higher</button>
          {wanted !== 0 && <button type="button" className="min-h-11 px-2 text-sm font-bold text-foreground/70 underline underline-offset-4 hover:text-foreground disabled:opacity-40" disabled={busy} onClick={() => setWanted(0)}>Back to the original</button>}
        </div>
        <p className="mt-3 text-sm leading-6 text-foreground/65">{original ? `The singer goes from ${noteName(original.low + wanted)} up to ${noteName(original.high + wanted)}. ` : ''}The speed stays the same. Pick a key before you record.</p>
      </div>
      {original && (
        <div>
          <div role="group" aria-label="My voice" className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm font-bold text-foreground/80">My voice</span>
            {VOICES.map(([id, label]) => <button key={id} type="button" aria-pressed={voice === id} onClick={() => setVoice(id)} className={`min-h-11 rounded-full px-4 text-sm font-bold ${voice === id ? 'bg-foreground text-background' : 'text-foreground/70 hover:bg-foreground/10 hover:text-foreground'}`}>{label}</button>)}
          </div>
          {idea ? (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <p className="text-sm leading-6 text-foreground/75">{idea.semitones ? `Try ${keyWords(idea.semitones)}` : 'The original key should suit you'}{idea.octave ? `, singing an octave ${idea.octave < 0 ? 'below' : 'above'} the singer` : ''}. It’s a starting point, so trust your throat.</p>
              {idea.semitones !== wanted && <button type="button" className={small} disabled={busy} onClick={() => setWanted(idea.semitones)}>{idea.semitones ? 'Try it' : 'Go back to it'}</button>}
            </div>
          ) : <p className="mt-3 text-sm leading-6 text-foreground/65">Pick yours for a suggestion. Not sure? Most men start with Low, most women with Middle.</p>}
        </div>
      )}
    </div>
  )
}
