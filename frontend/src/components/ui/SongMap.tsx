import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

export interface MapSection { name: string; time: number; end: number }
export interface Span { start: number; end: number }

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

interface SongMapProps {
  seconds: number
  duration: number
  sections: MapSection[]
  /** Loudness along the song, 0 to 1, in equal steps. */
  shape: readonly number[]
  loop?: Span
  onSeek: (seconds: number) => void
  /** A part's name was clicked (after it seeks there). */
  onSection?: (index: number) => void
  /** Dragging picks a stretch to loop. Without it, dragging moves you through the song. */
  onLoop?: (span: Span) => void
  /** Where a drag may start and stop, such as bar lines. */
  snap?: (seconds: number) => number
  disabled?: boolean
  /** Drawn along the top, such as your takes. */
  children?: ReactNode
}

/** The whole song at a glance: its parts, how loud each moment is, and where you are. */
export function SongMap({ seconds, duration, sections, shape, loop, onSeek, onSection, onLoop, snap = (time) => time, disabled, children }: SongMapProps) {
  const strip = useRef<HTMLDivElement>(null)
  const from = useRef<{ x: number; time: number }>(undefined)
  const [drag, setDrag] = useState<Span>()
  const percent = (time: number) => `${duration ? Math.min(100, Math.max(0, (time / duration) * 100)) : 0}%`
  const timeAt = (event: PointerEvent) => { const box = strip.current!.getBoundingClientRect(); return Math.min(duration, Math.max(0, ((event.clientX - box.left) / box.width) * duration)) }
  const here = sections.findIndex((section) => seconds >= section.time - 0.05 && seconds < section.end - 0.05)
  // One outline, mirrored, so the song reads as a single body of sound.
  const outline = useMemo(() => {
    if (!shape.length) return ''
    const step = 1000 / shape.length, high = shape.map((value) => 3 + value * 45)
    return `M0,50 ${high.map((value, i) => `L${((i + 0.5) * step).toFixed(1)},${(50 - value).toFixed(1)}`).join(' ')} L1000,50 ${[...high].reverse().map((value, i) => `L${(1000 - (i + 0.5) * step).toFixed(1)},${(50 + value).toFixed(1)}`).join(' ')} Z`
  }, [shape])

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || !duration) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const time = timeAt(event)
    from.current = { x: event.clientX, time }
    if (!onLoop) onSeek(time)
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return
    const time = timeAt(event)
    if (!onLoop) { onSeek(time); return }
    if (Math.abs(event.clientX - from.current.x) < 8) { setDrag(undefined); return }
    setDrag({ start: snap(Math.min(time, from.current.time)), end: snap(Math.max(time, from.current.time)) })
  }
  const up = (event: PointerEvent<HTMLDivElement>) => {
    if (!from.current) return
    if (onLoop) { if (drag && drag.end - drag.start > 0.5) onLoop(drag); else if (Math.abs(event.clientX - from.current.x) < 8) onSeek(from.current.time) }
    from.current = undefined
    setDrag(undefined)
  }
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -2, ArrowRight: 2, PageDown: -15, PageUp: 15 }[event.key]
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? duration : step === undefined ? undefined : seconds + step
    if (to === undefined || disabled) return
    event.preventDefault()
    onSeek(Math.max(0, Math.min(duration, to)))
  }
  const marked = drag ?? loop

  return (
    <div className="select-none">
      {sections.length > 1 && (
        <nav aria-label="Parts of the song" className="relative h-7">
          {sections.map((section, index) => (
            <button key={`${section.name}-${index}`} type="button" disabled={disabled} aria-current={index === here || undefined} onClick={() => { onSeek(section.time); onSection?.(index) }} title={onSection ? `${section.name}: go there and see its takes` : section.name}
              style={{ left: percent(section.time), width: `calc(${percent(section.end - section.time)} - 2px)` }}
              className={`absolute inset-y-0 truncate text-left text-xs font-bold transition-colors sm:text-sm ${index === here ? 'text-primary' : 'text-foreground/60 hover:text-foreground'}`}>{section.name}</button>
          ))}
        </nav>
      )}
      <div ref={strip} role="slider" tabIndex={disabled ? -1 : 0} aria-label="Song position" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(seconds)} aria-valuetext={`${clock(seconds)} of ${clock(duration)}`} aria-disabled={disabled || undefined}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { from.current = undefined; setDrag(undefined) }} onKeyDown={keys}
        className={`relative h-11 touch-none rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary ${disabled ? '' : 'cursor-pointer'}`}>
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 h-full w-full"><path d={outline} className="fill-foreground/25" /></svg>
        <div aria-hidden="true" className="absolute inset-0" style={{ clipPath: `inset(0 calc(100% - ${percent(seconds)}) 0 0)` }}><svg viewBox="0 0 1000 100" preserveAspectRatio="none" className="h-full w-full"><path d={outline} className="fill-primary" /></svg></div>
        {sections.slice(1).map((section, index) => <span key={index} aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-surface" style={{ left: percent(section.time) }} />)}
        {marked && <span aria-hidden="true" className="absolute inset-y-0 rounded-md border-2 border-primary bg-primary/15" style={{ left: percent(marked.start), width: percent(marked.end - marked.start) }} />}
        {children}
        <span aria-hidden="true" className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-foreground" style={{ left: percent(seconds) }} />
      </div>
    </div>
  )
}
