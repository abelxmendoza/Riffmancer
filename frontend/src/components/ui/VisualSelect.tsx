import { Children, isValidElement, useEffect, useId, useMemo, useRef, useState, type ReactNode, type SelectHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { OptionArt, type ArtKind } from './OptionArt'

type Props = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'multiple' | 'size' | 'children'> & { children: ReactNode; art?: ArtKind }
type Item = { value: string; label: ReactNode; text: string; group?: string; disabled: boolean }

function plain(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(plain).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return plain(node.props.children)
  return ''
}
function options(children: ReactNode, group?: string, disabled = false): Item[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{ value?: string | number; label?: string; disabled?: boolean; children?: ReactNode }>(child)) return []
    if (child.type === 'optgroup') return options(child.props.children, child.props.label, disabled || Boolean(child.props.disabled))
    if (child.type !== 'option') return []
    const text = plain(child.props.children) || String(child.props.value ?? '')
    return [{ value: String(child.props.value ?? text), label: child.props.children, text, group, disabled: disabled || Boolean(child.props.disabled) }]
  })
}

/** Illustrated single-choice picker. Options retain their original values and grouping. */
export function VisualSelect({ children, art = 'general', value, defaultValue, onChange, onFocus, className = '', disabled, id, name, 'aria-label': ariaLabel, ...rest }: Props) {
  const items = useMemo(() => options(children), [children])
  const [own, setOwn] = useState(String(defaultValue ?? items[0]?.value ?? ''))
  const selectedValue = value === undefined ? own : String(value)
  const selected = items.find(item => item.value === selectedValue)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [position, setPosition] = useState({ left: 0, top: 0, width: 280, maxHeight: 320 })
  const trigger = useRef<HTMLSelectElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const search = useRef({ text: '', time: 0 })
  const listId = useId()
  const compact = Boolean(ariaLabel?.startsWith('Bar ') && ariaLabel.includes(' chord'))
  const locate = () => {
    const rect = trigger.current?.getBoundingClientRect()
    if (!rect) return
    const width = Math.min(Math.max(rect.width, 265), window.innerWidth - 16)
    const below = window.innerHeight - rect.bottom - 12, above = rect.top - 12
    const up = below < 210 && above > below
    const maxHeight = Math.max(80, Math.min(360, up ? above : below))
    setPosition({ left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), top: up ? Math.max(8, rect.top - maxHeight - 4) : rect.bottom + 4, width, maxHeight })
  }
  const show = () => {
    if (disabled || !items.length) return
    locate()
    setActive(Math.max(0, items.findIndex(item => item.value === selectedValue && !item.disabled)))
    setOpen(true)
  }
  const close = () => { setOpen(false); search.current = { text: '', time: 0 } }
  const choose = (index: number) => {
    const item = items[index]
    if (!item || item.disabled) return
    const element = trigger.current
    if (element && item.value !== selectedValue) {
      element.value = item.value
      element.dispatchEvent(new Event('change', { bubbles: true }))
    }
    close()
    trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!trigger.current?.contains(e.target as Node) && !popup.current?.contains(e.target as Node)) close() }
    const reposition = () => locate()
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true) }
  }, [open])
  useEffect(() => {
    if (open) popup.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, active])
  const step = (dir: number) => {
    let next = active
    for (let n = 0; n < items.length; n++) {
      next = (next + dir + items.length) % items.length
      if (!items[next].disabled) { setActive(next); return }
    }
  }
  return <>
    <span className={`relative inline-flex max-w-full items-center text-left focus-within:outline focus-within:outline-2 focus-within:outline-primary ${compact ? 'min-h-8 flex-col gap-0.5' : 'min-h-9 gap-2'} ${className}`}>
      <select {...rest} ref={trigger} id={id} name={name} value={selectedValue} disabled={disabled} aria-label={ariaLabel}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} aria-activedescendant={open ? `${listId}-${active}` : undefined}
        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        onFocus={onFocus}
        onChange={(event) => { if (value === undefined) setOwn(event.target.value); onChange?.(event) }}
        onPointerDown={(event) => { event.preventDefault(); trigger.current?.focus(); if (open) close(); else show() }}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); if (event.detail === 0) { if (open) close(); else show() } }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) { event.preventDefault(); event.stopPropagation(); close(); return }
        if (event.key === 'Tab') { close(); return }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); if (!open) show(); else step(event.key === 'ArrowDown' ? 1 : -1); return }
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (open) choose(active); else show(); return }
        if (open && (event.key === 'Home' || event.key === 'End')) {
          event.preventDefault()
          const index = event.key === 'Home' ? items.findIndex(item => !item.disabled) : items.length - 1 - [...items].reverse().findIndex(item => !item.disabled)
          if (index >= 0) setActive(index)
          return
        }
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          const now = Date.now(), query = (now - search.current.time < 700 ? search.current.text : '') + event.key.toLowerCase()
          search.current = { text: query, time: now }
          const index = items.findIndex(item => !item.disabled && item.text.toLowerCase().startsWith(query))
          if (index >= 0) { event.preventDefault(); if (!open) show(); setActive(index) }
        }
      }}
      >{children}</select>
      <OptionArt kind={art} name={selected?.text ?? 'Choose'} small={compact} />
      <span aria-hidden="true" className="min-w-0 flex-1 truncate">{selected?.label ?? 'Choose…'}</span>
      <svg aria-hidden="true" viewBox="0 0 16 16" className={compact ? "hidden" : "h-4 w-4 shrink-0 opacity-70"} fill="none" stroke="currentColor" strokeWidth="1.7"><path d={open ? 'm3 10 5-5 5 5' : 'm3 6 5 5 5-5'} /></svg>
    </span>
    {open && createPortal(<div ref={popup} id={listId} role="listbox" aria-label={ariaLabel ?? 'Choices'} style={{ position: 'fixed', ...position }} className="z-[100] overflow-y-auto rounded-2xl border border-foreground/20 bg-surface p-1.5 text-foreground shadow-2xl shadow-black/50">
      {items.map((item, index) => <div key={`${item.value}-${index}`}>
        {item.group && item.group !== items[index - 1]?.group && <div className="px-2 pb-1 pt-2 text-[10px] font-black uppercase tracking-wider text-foreground/55">{item.group}</div>}
        <div id={`${listId}-${index}`} data-index={index} role="option" aria-selected={item.value === selectedValue} aria-disabled={item.disabled}
          onMouseEnter={() => { if (!item.disabled) setActive(index) }}
          onMouseDown={event => event.preventDefault()}
          onClick={event => { event.preventDefault(); event.stopPropagation(); choose(index) }}
          className={`flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-sm ${active === index ? 'bg-primary/15' : ''} ${item.disabled ? 'cursor-not-allowed opacity-40' : ''}`}>
          <OptionArt kind={art} name={item.text} /><span className="min-w-0 flex-1 break-words">{item.label}</span>{item.value === selectedValue && <span aria-hidden className="text-primary">✓</span>}
        </div>
      </div>)}
    </div>, document.body)}
  </>
}
