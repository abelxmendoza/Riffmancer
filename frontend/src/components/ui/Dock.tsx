import { useEffect, useRef, useState, type ReactNode } from 'react'
import { giveSeat } from './seat'

/** The one bar at the bottom of a song: its map, its controls, and Fret at the end. */
export function Dock({ label, children, sheet }: { label: string; children: ReactNode; /** Opens above the controls and scrolls by itself. */ sheet?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const seat = useRef<HTMLDivElement>(null)
  // The stage stops where the dock begins, and Fret's chat opens above it.
  useEffect(() => {
    const dock = box.current
    if (!dock) return
    const root = document.documentElement
    const measure = () => root.style.setProperty('--dock-h', `${dock.offsetHeight}px`)
    measure()
    const watch = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    watch?.observe(dock)
    giveSeat(seat.current)
    return () => { watch?.disconnect(); root.style.removeProperty('--dock-h'); giveSeat(null) }
  }, [])
  return (
    <div ref={box} role="region" aria-label={label} className="fixed inset-x-0 bottom-0 z-40 border-t border-foreground/10 bg-surface">
      <div className="mx-auto max-w-[1700px] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-6">
        {sheet && <div className="max-h-[min(46dvh,30rem)] overflow-y-auto overscroll-contain border-b border-foreground/10 pb-4 pt-2">{sheet}</div>}
        {children}
      </div>
      <div ref={seat} className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-3 h-12 w-12 sm:right-6" />
    </div>
  )
}

const REST = 2600

/** While a song plays and nobody touches anything, the menus step aside. Any movement brings them back. */
export function useCalm(playing: boolean): boolean {
  const [calm, setCalm] = useState(false)
  useEffect(() => {
    if (!playing) { setCalm(false); return }
    let timer = window.setTimeout(() => setCalm(true), REST)
    const stir = () => { setCalm(false); window.clearTimeout(timer); timer = window.setTimeout(() => setCalm(true), REST) }
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin', 'wheel'] as const
    events.forEach((event) => window.addEventListener(event, stir, { passive: true }))
    return () => { window.clearTimeout(timer); events.forEach((event) => window.removeEventListener(event, stir)) }
  }, [playing])
  useEffect(() => {
    document.documentElement.toggleAttribute('data-calm', calm)
    return () => document.documentElement.removeAttribute('data-calm')
  }, [calm])
  return calm
}
