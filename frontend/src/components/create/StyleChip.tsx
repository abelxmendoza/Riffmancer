import { OptionArt } from '../ui/OptionArt'
import { useEffect, useRef } from 'react'
import { genreButtons, metalKindButtons, rockKindButtons } from '../../assistant/songBrain'

interface StyleOption { id: string; label: string; detail?: string; prompt: string }

/** The style groups, main genres first. Metal and rock kinds live here instead of filling the screen. */
export function styleGroups(): { name: string; options: StyleOption[] }[] {
  return [
    { name: 'Genres', options: genreButtons() },
    { name: 'Metal', options: metalKindButtons() },
    { name: 'Rock', options: rockKindButtons() },
  ]
}

/** One chip with the song's style. Opens every style; picking one writes a new song in it. */
export function StyleChip({ current, genreId, onPick }: { current: string; genreId: string; onPick: (prompt: string) => void }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: Event) => {
      const details = ref.current
      if (!details?.open) return
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !details.contains(event.target as Node)) details.open = false
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [])
  const pick = (prompt: string) => { if (ref.current) ref.current.open = false; onPick(prompt) }
  return (
    <details ref={ref} className="relative">
      <summary aria-label={`Style: ${current}. Change the style`} title="Change the style" className="cursor-pointer list-none truncate rounded-full border border-foreground/15 px-2.5 py-1 text-xs font-black text-foreground/80 hover:border-primary hover:text-foreground [&::-webkit-details-marker]:hidden">
        {current} ▾
      </summary>
      <div role="dialog" aria-label="Pick a style" className="absolute left-0 z-50 mt-2 max-h-[60vh] w-[min(22rem,85vw)] overflow-y-auto rounded-2xl border border-foreground/15 bg-surface p-3 shadow-[0_18px_48px_rgba(0,0,0,0.55)]">
        <p className="text-[11px] leading-4 text-foreground/55">Picking a style writes a new song in it. To keep this one and just lean it a way, tell Fret, like "make it more punk".</p>
        {styleGroups().map((group) => (
          <div key={group.name} className="mt-3">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground/45">{group.name}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {group.options.map((option) => (
                <button key={option.id} type="button" title={option.detail || undefined} aria-pressed={option.id === genreId} onClick={() => pick(option.prompt)}
                  className={option.id === genreId
                    ? 'rounded-full border border-primary bg-primary px-2.5 py-1 text-xs font-black text-background'
                    : 'rounded-full border border-foreground/15 px-2.5 py-1 text-xs font-bold text-foreground/80 hover:border-primary hover:text-foreground'}>
                  <span className="inline-flex items-center gap-1.5"><OptionArt kind="genre" name={option.label} small />{option.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  )
}
