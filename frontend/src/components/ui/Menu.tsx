import { OptionArt, type ArtKind } from './OptionArt'
import { useEffect, useRef, type ReactNode } from 'react'

export interface MenuItem {
  label: ReactNode
  /** One line under the label. */
  hint?: string
  onClick?: () => void
  href?: string
  disabled?: boolean
}

/** A small dropdown: a button that opens a list of actions. Closes on pick, Escape or a click outside. */
export function Menu({ label, items, align = 'right', className = '' }: { label: ReactNode; items: MenuItem[]; align?: 'left' | 'right'; className?: string }) {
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
  const done = () => { if (ref.current) ref.current.open = false }
  const itemClass = 'block w-full rounded-xl px-3 py-2 text-left text-sm font-bold text-foreground/85 hover:bg-foreground/5 hover:text-foreground disabled:opacity-40'
  return (
    <details ref={ref} className={`relative ${className}`}>
      <summary className="cursor-pointer list-none rounded-full border border-primary/50 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary hover:text-background [&::-webkit-details-marker]:hidden">{label} ▾</summary>
      <div role="menu" className={`absolute z-40 mt-2 w-64 rounded-2xl border border-foreground/15 bg-surface p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.55)] ${align === 'right' ? 'right-0' : 'left-0'}`}>
        {items.map((item, index) => {
          const title = typeof item.label === 'string' ? item.label : item.hint ?? 'Action'
          const kind: ArtKind = /vocal|sing|voice/i.test(title) ? 'vocal' : /bass|guitar|learn/i.test(title) ? 'instrument' : /mix|export|daw/i.test(title) ? 'mix' : 'general'
          const body = <span className="flex items-center gap-2"><OptionArt kind={kind} name={title} /><span>{item.label}{item.hint && <span className="mt-0.5 block text-[11px] font-normal leading-4 text-foreground/50">{item.hint}</span>}</span></span>
          return item.href
            ? <a key={index} role="menuitem" href={item.href} onClick={done} className={itemClass}>{body}</a>
            : <button key={index} role="menuitem" type="button" disabled={item.disabled} onClick={() => { done(); item.onClick?.() }} className={itemClass}>{body}</button>
        })}
      </div>
    </details>
  )
}
