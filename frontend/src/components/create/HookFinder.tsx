import { useState } from 'react'
import { findHooks, withHookFirst, type HookCandidate } from '../../lyrics/hookFinder'
import type { Dict } from '../../lyrics/words'
import { sectionName, type SongSpec } from '../../song/spec'

/** Reads all the song's lyrics and offers the strongest phrases as the chorus hook. */
export function HookFinder({ song, dict, onPlace }: { song: SongSpec; dict?: Dict; onPlace: (changes: { index: number; text: string }[]) => void }) {
  const [hooks, setHooks] = useState<HookCandidate[]>()
  const [placed, setPlaced] = useState<string>()
  const written = song.sections.filter((section) => section.lyrics?.trim()).length
  if (!written) return null
  const choruses = song.sections.map((section, index) => ({ section, index })).filter(({ section }) => section.kind === 'chorus')
  const named = song.sections.map((section, index) => ({ name: sectionName(song, index), lyrics: section.lyrics }))

  const place = (hook: string) => {
    onPlace(choruses.map(({ section, index }) => ({ index, text: withHookFirst(section.lyrics, hook) })))
    setPlaced(hook)
  }

  return (
    <div className="mt-3" data-testid="hook-finder">
      {!hooks ? (
        <button type="button" onClick={() => { setHooks(findHooks(named, dict)); setPlaced(undefined) }} className="rounded-full border border-primary/40 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10">🎣 Find the hook</button>
      ) : (
        <div className="rounded-2xl border border-primary/25 bg-background/50 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-black uppercase tracking-wider text-primary">🎣 Hook finder</h3>
            <button type="button" onClick={() => setHooks(undefined)} aria-label="Close hook finder" className="rounded-full border border-foreground/15 px-2.5 py-1 text-[11px] font-bold text-foreground/70 hover:text-foreground">✕</button>
          </div>
          {hooks.length ? (
            <ul className="mt-2 space-y-2">
              {hooks.map((hook) => (
                <li key={hook.phrase} className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm text-foreground">“{hook.phrase}”</span>
                  <span className="text-[11px] text-foreground/45">from {hook.from} · {hook.why.join(', ')}</span>
                  {choruses.length > 0 && (
                    <button type="button" onClick={() => place(hook.phrase)} className="ml-auto rounded-full bg-primary px-2.5 py-1 text-[11px] font-black text-background hover:bg-secondary">
                      {placed === hook.phrase ? '✓ In the chorus' : 'Open the chorus with it'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-xs text-foreground/55">No phrase stands out yet. Write a few more lines, or repeat the one you like best.</p>
          )}
          <p className="mt-2 text-[11px] text-foreground/45">Scored on what you can picture, a strong last syllable, being short, and already repeating.</p>
        </div>
      )}
    </div>
  )
}
