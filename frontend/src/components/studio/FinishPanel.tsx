import { useEffect, useRef, useState } from 'react'
import { FINISH, type FinishAmount } from '../../studio/finish/finish'
import { canGoBack, finishFits, type Track } from '../../studio/project'
import type { FxSuggestion } from '../../studio/analysis/autoFx'
import type { QualityReport } from '../../studio/analysis/sectionQuality'
import type { SectionFx } from '../../studio/analysis/sectionFx'
import type { VocalChain } from '../../studio/presets'

export type Compare = 'before' | 'finished' | 'ai'

const AMOUNTS = Object.keys(FINISH) as FinishAmount[]
const choice = (on: boolean) => `rounded-full px-5 py-2.5 text-sm font-bold transition-colors disabled:opacity-40 ${on ? 'bg-foreground text-background' : 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'}`

/** One button to turn your picked lines into a finished vocal, and a fair way to judge it. */
export function FinishPanel({ voice, busy, recording, hasGuide, onFinish, onPolish, onAnalyzeSections, onCheckSound, onSuggestSound, requestedSuggestion, onSuggestionSeen, onSeek, onSections, onSound, onCompare, onOriginal }: { voice: Track; busy?: string; recording: boolean; hasGuide: boolean; onFinish: (amount: FinishAmount) => void; onPolish: () => void; onAnalyzeSections: () => void; onCheckSound: () => Promise<QualityReport>; onSuggestSound: () => Promise<FxSuggestion>; requestedSuggestion?: FxSuggestion; onSuggestionSeen: () => void; onSeek: (seconds: number) => void; onSections: (plan: SectionFx[] | undefined) => void; onSound: (changes: Partial<VocalChain>) => void; onCompare: (which: Compare) => void; onOriginal: () => void }) {
  const { finish } = voice
  const [amount, setAmount] = useState<FinishAmount>(finish?.amount ?? 'medium')
  const [suggestion, setSuggestion] = useState<FxSuggestion>()
  const [report, setReport] = useState<QualityReport>()
  const [checkError, setCheckError] = useState<string>()
  useEffect(() => { setReport(undefined); setSuggestion(undefined); setCheckError(undefined) }, [voice.clips, voice.chain, voice.sectionFx, voice.tune])
  useEffect(() => {
    if (requestedSuggestion) { setSuggestion(requestedSuggestion); onSuggestionSeen() }
  }, [requestedSuggestion, onSuggestionSeen])
  const checkSound = async () => {
    setCheckError(undefined)
    try { setReport(await onCheckSound()) }
    catch (error) { setCheckError(error instanceof Error ? error.message : 'Could not compare these passages.') }
  }
  const suggestSound = async () => {
    setCheckError(undefined)
    setSuggestion(undefined)
    try { setSuggestion(await onSuggestSound()) }
    catch (error) { setCheckError(error instanceof Error ? error.message : 'Could not test these effects.') }
  }
  const box = useRef<HTMLElement>(null)
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [finish?.audioId])
  const fits = finishFits(voice)
  const locked = Boolean(busy) || recording
  const now: Compare = voice.mute ? 'ai' : fits && finish?.on ? 'finished' : 'before'
  const listen: { id: Compare; label: string }[] = [{ id: 'before', label: 'How you sang it' }, ...(fits ? [{ id: 'finished' as const, label: 'Finished' }] : []), ...(hasGuide ? [{ id: 'ai' as const, label: 'AI singer' }] : [])]
  return (
    <section ref={box} aria-label="Finish my vocal" className="mt-4 grid scroll-mb-32 scroll-mt-24 gap-6 rounded-3xl bg-foreground/[0.04] p-4 sm:p-6 lg:grid-cols-2">
      <div>
        <h2 className="text-xl font-black text-foreground">Finish my vocal</h2>
        <p className="mt-1 max-w-xl text-sm leading-6 text-foreground/70">Takes the noise out, makes your takes sound like one, and moves your timing, pitch and loudness toward the original singer. It’s still your voice, and your takes aren’t changed.</p>
        <div role="radiogroup" aria-label="How much" className="mt-4 inline-flex flex-wrap rounded-3xl bg-foreground/[0.06] p-1">
          {AMOUNTS.filter((id) => hasGuide || id !== 'singer').map((id) => <button key={id} type="button" role="radio" aria-checked={amount === id} disabled={locked} onClick={() => setAmount(id)} className={choice(amount === id)}>{FINISH[id].label}</button>)}
        </div>
        <p className="mt-2 text-sm text-foreground/70">{FINISH[amount].about}</p>
        <button type="button" disabled={locked || !voice.clips.length} onClick={onPolish} className="mt-3 rounded-xl border border-primary/50 bg-primary/10 px-4 py-2 text-sm font-bold text-primary disabled:opacity-40">
          Studio polish
        </button>
        <p className="mt-1 text-xs text-foreground/60">Tighten pitch and timing, smooth levels and add a polished vocal chain. Your takes stay intact.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => onFinish(amount)} disabled={locked} className="btn-primary disabled:opacity-40">{busy ? 'Working…' : fits && finish?.amount === amount ? 'Finish it again' : 'Finish my vocal'}</button>
          {busy ? <p role="status" className="text-sm font-semibold text-primary">{busy}</p> : finish && !fits && <p className="text-sm text-amber-400">Your lines changed since the last finish, so you’re hearing your takes.</p>}
        </div>
      </div>
      <div>
        <div className="mb-4 rounded-2xl border border-foreground/15 p-3">
          <h3 className="text-sm font-bold text-foreground">Match FX by section</h3>
          <p className="mt-1 text-xs leading-5 text-foreground/65">Estimate echo, room, tone, dynamics and possible grit from the AI guide. Changes follow the song during playback and export. Octaves are adjustable by ear.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={locked || !hasGuide} onClick={onAnalyzeSections} className="btn-outline disabled:opacity-40">{voice.sectionFx?.length ? 'Analyze again' : 'Analyze guide'}</button>
            {Boolean(voice.sectionFx?.length) && <button type="button" disabled={locked} onClick={() => onSections(undefined)} className="btn-outline">Remove section FX</button>}
          </div>
          {Boolean(voice.sectionFx?.length) && <p className="mt-2 text-xs text-foreground/60">Section settings override the corresponding global effects.</p>}
          {voice.sectionFx && <ol className="mt-3 max-h-72 space-y-2 overflow-y-auto">
            {voice.sectionFx.map((section, index) => <li key={`${section.start}-${index}`} className="rounded-xl bg-foreground/[0.04] p-2 text-xs">
              <p className="font-bold">{section.label} · {section.start.toFixed(1)}–{section.end.toFixed(1)}s</p>
              <p className="text-foreground/60">{section.notes.join(' · ') || 'Base sound'}</p>
              {(['delayMix', 'reverbMix', 'driveMix', 'octaveDown', 'octaveUp'] as const).map(key => <label key={key} className="mt-1 block text-foreground/70">
                {({ delayMix: 'Echo', reverbMix: 'Room', driveMix: 'Grit', octaveDown: 'Low octave', octaveUp: 'High octave' })[key]} {Math.round((section.changes[key] ?? voice.chain?.[key] ?? 0) * 100)}%
                <input type="range" min={0} max={1} step={0.01} disabled={locked} className="w-full accent-[var(--color-primary)]"
                  value={section.changes[key] ?? voice.chain?.[key] ?? 0}
                  onChange={event => onSections(voice.sectionFx!.map((s, i) => i === index ? { ...s, changes: { ...s.changes, [key]: Number(event.target.value) }, notes: [...s.notes.filter(n => n !== 'Manually adjusted'), 'Manually adjusted'] } : s))} />
              </label>)}
            </li>)}
          </ol>}
        </div>
        <div className="mb-4 rounded-2xl border border-foreground/15 p-3">
          <h3 className="text-sm font-bold text-foreground">Check your vocal sound</h3>
          <p className="mt-1 text-xs leading-5 text-foreground/65">Compare your picked takes with the guide at the same times. This local check estimates tone and dynamics differences. It cannot judge your performance or identify the exact AI effects.</p>
          <button type="button" disabled={locked || !hasGuide || !voice.chain || !voice.clips.length} onClick={() => void checkSound()} className="btn-outline mt-2 disabled:opacity-40">Compare passages</button>
          <button type="button" disabled={locked || !hasGuide || !voice.chain || !voice.clips.length} onClick={() => void suggestSound()} className="btn-outline ml-2 mt-2 disabled:opacity-40">Fret, suggest FX</button>
          {suggestion && <div className="mt-3 rounded-xl border border-primary/30 p-3">
            <p className="text-xs text-foreground/70">Fret tested {suggestion.passages.length} passages. {suggestion.passages.filter(p => p.changed).length} had a closer measured match. Unmeasured sections stay as they are.</p>
            <ul className="mt-2 space-y-1 text-xs">
              {suggestion.passages.filter(p => p.changed).map(p => <li key={p.start} className="flex items-center justify-between gap-2">
                <span>{p.label} · {p.before.toFixed(1)} → {p.after.toFixed(1)}</span>
                <button type="button" disabled={locked} onClick={() => onSeek(p.start)} className="rounded-lg border border-foreground/20 px-2 py-1">Jump here</button>
              </li>)}
            </ul>
            {suggestion.passages.some(p => p.changed) && <button type="button" disabled={locked} onClick={() => { onSections(suggestion.plan); setSuggestion(undefined) }} className="btn-outline mt-2">Apply suggested FX</button>}
            <button type="button" disabled={locked} onClick={() => setSuggestion(undefined)} className="ml-2 text-xs underline">Dismiss</button>
            <p className="mt-1 text-xs text-foreground/60">Apply is undoable. Listen before keeping the changes. Your takes stay untouched.</p>
          </div>}
          {checkError && <p role="alert" className="mt-2 text-xs text-amber-400">{checkError}</p>}
          {report && <div className="mt-3">
            <p className="text-xs text-foreground/65">{report.mode === 'section' ? 'Global vs section FX' : 'Dry vs global FX'} · lower difference is closer to the guide.</p>
            <ul className="mt-2 space-y-2">
              {report.results.map((result, i) => <li key={i} className="rounded-xl bg-foreground/[0.04] p-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{result.label} · {result.start.toFixed(1)}s</span>
                  <button type="button" disabled={locked} onClick={() => onSeek(result.start)} className="rounded-lg border border-foreground/20 px-2 py-1">Jump here</button>
                </div>
                <p className="mt-1 text-foreground/70">Difference {result.before.toFixed(1)} → {result.after.toFixed(1)} · level vs guide {result.levelGap > 0 ? '+' : ''}{result.levelGap.toFixed(1)} dB</p>
              </li>)}
            </ul>
          </div>}
        </div>
        {voice.chain && <div className="mb-4">
          <h3 className="text-sm font-bold text-foreground">Vocal effects</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {([
              ['Echo', Boolean(voice.chain.delayMix), { delayMix: voice.chain.delayMix ? 0 : 0.22, delayTime: '8n', delayFeedback: 0.28 }],
              ['Low octave', Boolean(voice.chain.octaveDown), { octaveDown: voice.chain.octaveDown ? 0 : 0.25 }],
              ['High octave', Boolean(voice.chain.octaveUp), { octaveUp: voice.chain.octaveUp ? 0 : 0.2 }],
            ] as [string, boolean, Partial<VocalChain>][]).map(([label, on, changes]) =>
              <button key={label} type="button" aria-pressed={on} disabled={locked} onClick={() => onSound(changes)} className={choice(on)}>{label}</button>
            )}
          </div>
          <p className="mt-1 text-xs text-foreground/60">Blend effects into your voice. Adjust their strength in vocal chain controls.</p>
        </div>}
        <h3 className="text-sm font-bold text-foreground">Compare</h3>
        <div role="radiogroup" aria-label="Which voice to hear" className="mt-2 inline-flex flex-wrap rounded-3xl bg-foreground/[0.06] p-1">
          {listen.map(({ id, label }) => <button key={id} type="button" role="radio" aria-checked={now === id} disabled={locked} onClick={() => onCompare(id)} className={choice(now === id)}>{label}</button>)}
        </div>
        {fits && finish ? <ul className="mt-3 grid gap-1 text-sm leading-6 text-foreground/80">{finish.said.map((item) => <li key={item}>{item}</li>)}</ul> : <p className="mt-3 text-sm leading-6 text-foreground/70">Press play and switch between them. They stay in the same spot in the song.</p>}
        {fits && <p className="mt-2 text-sm text-foreground/60">These are estimates. Exports use whichever of your two versions is picked here.</p>}
        {canGoBack(voice) && <div className="mt-4 rounded-2xl border border-amber-400/40 bg-amber-400/[0.06] p-3">
          <button type="button" data-testid="back-to-original" disabled={locked} onClick={onOriginal} className="btn-outline disabled:opacity-40">↩ Back to my original</button>
          <p className="mt-1 text-xs leading-5 text-foreground/65">Don’t like a fix? This plays your takes as you sang them, with the sound you had{voice.original ? ` before the first fix (${new Date(voice.original.savedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })})` : ''}. It works after a reload too, and Undo takes it back. Fixes to the takes themselves, like noise clean-up, stay until you undo them.</p>
        </div>}
      </div>
    </section>
  )
}
