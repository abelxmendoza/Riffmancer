import { useEffect, useState } from 'react'
import { askDoctor, probeCoach } from '../../lyrics/coach'
import { imageBankFor, imagePrompts } from '../../lyrics/images'
import { DOCTOR_MODES, doctorLine, parseLiveRewrites, type Rewrite } from '../../lyrics/lineDoctor'
import type { Dict } from '../../lyrics/words'

let liveProbe: Promise<boolean> | undefined
const isLive = () => (liveProbe ??= probeCoach())

type State = { state: 'closed' } | { state: 'thinking' } | { state: 'open'; rewrites: Rewrite[]; note?: string }

/**
 * The line doctor: three takes on the line you're on (darker, plainer, stranger) that keep the
 * rhyme word, plus picture prompts from your genre. Uses the live coach when it's on.
 */
export function LineDoctor({ line, lyrics, genreId, bpm, dict, story, onUse }: {
  line: string
  /** The story map in one line, so live rewrites stay on story. */
  story?: string
  lyrics: string
  genreId: string
  bpm: number
  dict?: Dict
  onUse: (text: string) => void
}) {
  const [doctor, setDoctor] = useState<State>({ state: 'closed' })
  const [seed, setSeed] = useState(0)
  const [live, setLive] = useState(false)
  useEffect(() => { void isLive().then(setLive) }, [])
  // A different line closes the old answers.
  useEffect(() => { setDoctor({ state: 'closed' }) }, [line])
  if (!line.trim()) return null
  const bank = imageBankFor(genreId)

  const run = async (nextSeed: number) => {
    setSeed(nextSeed)
    const offline = doctorLine(line, { dict, genreId, seed: nextSeed })
    if (!live) { setDoctor({ state: 'open', rewrites: offline }); return }
    setDoctor({ state: 'thinking' })
    try {
      const rewrites = parseLiveRewrites(await askDoctor({ line, lyrics, genre: genreId, bpm, feeling: story || undefined }), line, dict)
      setDoctor(rewrites.length ? { state: 'open', rewrites } : { state: 'open', rewrites: offline, note: 'The live coach gave no usable answer, so these are offline swaps.' })
    } catch {
      setDoctor({ state: 'open', rewrites: offline, note: 'The live coach is unreachable, so these are offline swaps.' })
    }
  }

  return (
    <div className="mt-3" data-testid="line-doctor">
      {doctor.state === 'closed' ? (
        <button type="button" onClick={() => void run(seed)} className="rounded-full border border-primary/40 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10">🩺 Line doctor</button>
      ) : doctor.state === 'thinking' ? (
        <p className="text-xs text-foreground/50" role="status">🩺 Rewriting this line…</p>
      ) : (
        <div className="rounded-2xl border border-primary/25 bg-background/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-primary">🩺 Line doctor</h3>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => void run(seed + 1)} className="rounded-full border border-foreground/15 px-2.5 py-1 text-[11px] font-bold text-foreground/70 hover:text-foreground">↻ Again</button>
              <button type="button" onClick={() => setDoctor({ state: 'closed' })} aria-label="Close line doctor" className="rounded-full border border-foreground/15 px-2.5 py-1 text-[11px] font-bold text-foreground/70 hover:text-foreground">✕</button>
            </div>
          </div>
          <ul className="mt-2 space-y-2">
            {DOCTOR_MODES.map(({ mode, label, hint }) => {
              const rewrite = doctor.rewrites.find((entry) => entry.mode === mode)
              if (!rewrite) return null
              const gap = rewrite.syllables - rewrite.original
              return (
                <li key={mode} className="flex flex-wrap items-center gap-2">
                  <span title={hint} className="w-16 shrink-0 text-[10px] font-black uppercase tracking-wider text-foreground/45">{label}</span>
                  {rewrite.unchanged ? (
                    <span className="flex-1 text-xs text-foreground/45">{mode === 'plainer' ? 'Already plain. Nothing to cut.' : 'No word to swap this way. Try ↻ Again or reword it.'}</span>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 font-mono text-sm text-foreground">{rewrite.text}</span>
                      <span className={`rounded px-1.5 font-mono text-[11px] ${gap === 0 ? 'bg-primary/15 text-primary' : 'bg-amber-400/15 text-amber-300'}`} title="Syllables, against the line you wrote">
                        {rewrite.syllables}{gap ? ` (${gap > 0 ? '+' : ''}${gap})` : ''}
                      </span>
                      {!rewrite.keepsRhyme && <span className="text-[11px] text-amber-300" title="The last word changed">rhyme moved</span>}
                      <button type="button" onClick={() => onUse(rewrite.text)} className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-black text-background hover:bg-secondary">Use</button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-[11px] text-foreground/45">
            {doctor.note ?? (doctor.rewrites[0]?.source === 'live' ? 'Rewritten by the live coach, checked for syllables and rhyme.' : 'Offline word swaps that keep your last word. Turn on the live AI for real rewrites.')}
          </p>
          <div className="mt-2 border-t border-foreground/10 pt-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-foreground/45">{bank.label} pictures · {bank.world}</p>
            <ul className="mt-1 space-y-0.5 text-xs text-foreground/65">
              {imagePrompts(genreId, seed).map((prompt) => <li key={prompt}>{prompt}</li>)}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
