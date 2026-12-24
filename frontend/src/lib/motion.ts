import { useEffect, useState, type PointerEvent } from 'react'

export const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

/** The same, kept up to date if they change the setting while the page is open. */
export function useReducedMotion(): boolean {
  const [still, setStill] = useState(reducedMotion)
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const change = () => setStill(query.matches)
    query?.addEventListener?.('change', change)
    return () => query?.removeEventListener?.('change', change)
  }, [])
  return still
}

/** Leans a `.tilt` card toward the mouse. Touch leaves it flat: there is nothing to follow. */
export const tilt = {
  onPointerMove: (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return
    const card = event.currentTarget, box = card.getBoundingClientRect()
    card.style.setProperty('--lean-y', `${((event.clientX - box.left) / box.width - 0.5) * 14}deg`)
    card.style.setProperty('--lean-x', `${(0.5 - (event.clientY - box.top) / box.height) * 10}deg`)
  },
  onPointerLeave: (event: PointerEvent<HTMLElement>) => {
    event.currentTarget.style.removeProperty('--lean-x')
    event.currentTarget.style.removeProperty('--lean-y')
  },
}
