import { useEffect } from 'react'
import { stopPilot, usePilot } from '../../assistant/pilot/store'
import { FretBot } from './FretBot'

/** Shows Fret driving: a cursor that glides to each control, an outline on it, and a Stop bar. */
export function PilotOverlay() {
  const pilot = usePilot()

  useEffect(() => {
    if (!pilot.running) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') stopPilot() }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pilot.running])

  if (!pilot.running) return null
  return (
    <div data-pilot-ignore className="pointer-events-none fixed inset-0 z-[90]">
      {/* A thin frame around the screen says "Fret has the wheel". */}
      <div className="absolute inset-0 border-2 border-primary/40 shadow-[inset_0_0_40px_color-mix(in_oklab,var(--color-primary)_18%,transparent)]" aria-hidden="true" />

      <div role="status" aria-live="polite" className="pointer-events-auto absolute left-1/2 top-3 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-primary/50 bg-surface/95 py-1.5 pl-2 pr-1.5 shadow-2xl shadow-black/50 backdrop-blur">
        <FretBot mood="thinking" size={30} />
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Fret is driving · step {pilot.step || 1}</p>
          <p className="truncate text-sm text-foreground/85">{pilot.status}</p>
        </div>
        <button type="button" onClick={stopPilot} className="btn-primary btn-sm shrink-0">Stop (Esc)</button>
      </div>

      {pilot.target && (
        <div
          aria-hidden="true"
          className="absolute rounded-lg border-2 border-primary transition-all duration-300"
          style={{ left: pilot.target.left - 4, top: pilot.target.top - 4, width: pilot.target.width + 8, height: pilot.target.height + 8, boxShadow: '0 0 0 4px color-mix(in oklab, var(--color-primary) 20%, transparent)' }}
        />
      )}

      {pilot.cursor && (
        <div aria-hidden="true" className="absolute transition-[left,top] duration-[450ms] ease-out motion-reduce:transition-none" style={{ left: pilot.cursor.x, top: pilot.cursor.y }}>
          {pilot.clicking && <span className="absolute -left-4 -top-4 h-8 w-8 animate-ping rounded-full bg-primary/50" />}
          <svg width="26" height="26" viewBox="0 0 24 24" className="relative drop-shadow-[0_2px_6px_rgba(0,0,0,.6)]">
            <path d="M3 2l7.5 19 2.6-7.6L21 11z" fill="var(--color-primary)" stroke="var(--color-background)" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span className="absolute left-5 top-5"><FretBot mood="rocking" size={26} still /></span>
        </div>
      )}
    </div>
  )
}
