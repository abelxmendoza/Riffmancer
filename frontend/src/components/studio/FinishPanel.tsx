import { useEffect, useRef, useState } from 'react'
import { FINISH, type FinishAmount } from '../../studio/finish/finish'
import { finishFits, type Track } from '../../studio/project'
import type { VocalChain } from '../../studio/presets'

export type Compare = 'before' | 'finished' | 'ai'

const AMOUNTS = Object.keys(FINISH) as FinishAmount[]
const choice = (on: boolean) => `rounded-full px-5 py-2.5 text-sm font-bold transition-colors disabled:opacity-40 ${on ? 'bg-foreground text-background' : 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'}`

/** One button to turn your picked lines into a finished vocal, and a fair way to judge it. */
export function FinishPanel({ voice, busy, recording, hasGuide, onFinish, onPolish, onSound, onCompare }: { voice: Track; busy?: string; recording: boolean; hasGuide: boolean; onFinish: (amount: FinishAmount) => void; onPolish: () => void; onSound: (changes: Partial<VocalChain>) => void; onCompare: (which: Compare) => void }) {
  const { finish } = voice
  const [amount, setAmount] = useState<FinishAmount>(finish?.amount ?? 'medium')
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
        <div role="radiogroup" aria-label="How much" className="mt-4 inline-flex rounded-full bg-foreground/[0.06] p-1">
          {AMOUNTS.map((id) => <button key={id} type="button" role="radio" aria-checked={amount === id} disabled={locked} onClick={() => setAmount(id)} className={choice(amount === id)}>{FINISH[id].label}</button>)}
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
      </div>
    </section>
  )
}
