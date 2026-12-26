import { useSyncExternalStore } from 'react'

/** Where Fret sits when a page has its own dock. Without one he keeps his bar at the bottom. */
let seat: HTMLElement | null = null
const listeners = new Set<() => void>()
export function giveSeat(place: HTMLElement | null) { seat = place; listeners.forEach((listener) => listener()) }
export const useSeat = () => useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener) }, () => seat, () => null)
