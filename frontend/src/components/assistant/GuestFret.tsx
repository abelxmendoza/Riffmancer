import { useEffect } from 'react'
import { fretDone, guestTaps, resumeGuest, stopGuest, useGuest } from '../../agent/guest'
import { FretBot } from './FretBot'

/** A person's mouse travels to a button. An AI's just appears on it. */
const HUMAN_MOVES = 3

/** The person's own AI, in the shape of Fret, wherever it's working on the page. */
export function GuestFret() {
  const guest = useGuest()
  useEffect(() => {
    if (!guest.on) return
    let moves: number[] = []
    const moved = () => { moves.push(performance.now()); if (moves.length > 20) moves = moves.slice(-20) }
    const tapped = (event: PointerEvent) => {
      const recent = moves.filter((time) => time > performance.now() - 500).length
      moves = []
      if (event.pointerType === 'mouse' && recent < HUMAN_MOVES && !(event.target as HTMLElement).closest('[data-pilot-ignore]')) guestTaps(event.clientX, event.clientY)
    }
    window.addEventListener('pointermove', moved, true)
    window.addEventListener('pointerdown', tapped, true)
    return () => { window.removeEventListener('pointermove', moved, true); window.removeEventListener('pointerdown', tapped, true) }
  }, [guest.on])

  if (!guest.on) return null
  const text = guest.stopped ? `${guest.name} is stopped` : guest.working ? guest.doing : 'Thinking about what’s next'
  const at = guest.at ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.42 }
  // Keeps him and his words on the screen, whichever edge the button is near.
  const left = at.x > Math.max(window.innerWidth - 260, window.innerWidth / 2), up = at.y > window.innerHeight - 130
  return (
    <div data-pilot-ignore className="pointer-events-none fixed inset-0 z-[90]">
      {!guest.stopped && <div aria-hidden="true" className="absolute inset-0 border-2 border-primary/50" />}
      {!guest.stopped && (
        <div aria-hidden="true" className="absolute transition-[left,top] duration-500 ease-out motion-reduce:transition-none" style={{ left: at.x, top: at.y }}>
          {guest.taps > 0 && <span key={guest.taps} className="guest-tap absolute -left-6 -top-6 h-12 w-12 rounded-full border-4 border-primary" />}
          <svg width="30" height="30" viewBox="0 0 24 24" className="absolute"><path d="M3 2l7.5 19 2.6-7.6L21 11z" fill="var(--color-primary)" stroke="var(--color-background)" strokeWidth="1.5" strokeLinejoin="round" /></svg>
          <div className={`absolute flex w-max items-center gap-2 ${left ? 'right-1 flex-row-reverse' : 'left-5'} ${up ? 'bottom-3' : 'top-5'}`}>
            <span className={guest.working ? 'guest-bob' : ''}><FretBot mood={guest.working ? 'rocking' : 'thinking'} size={72} /></span>
            <span style={{ maxWidth: Math.max(88, Math.min(176, (left ? at.x : window.innerWidth - at.x) - 112)) }} className="rounded-2xl bg-foreground px-4 py-2 text-sm font-bold leading-5 text-background shadow-xl shadow-black/40">{text}</span>
          </div>
        </div>
      )}
      <div role="status" aria-live="polite" className="pointer-events-auto absolute left-1/2 top-3 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-primary/60 bg-surface py-1.5 pl-3 pr-1.5 shadow-2xl shadow-black/50">
        <FretBot mood={guest.stopped ? 'idle' : 'thinking'} size={30} still={guest.stopped} />
        <p className="min-w-0 truncate text-sm font-bold text-foreground">{guest.stopped ? text : <>{guest.name === 'Fret' ? 'Fret is using the app' : `${guest.name}, as Fret`}<span className="sr-only">: {text}</span></>}</p>
        <button type="button" onClick={guest.stopped ? (guest.name === 'Fret' ? fretDone : resumeGuest) : stopGuest} className="btn-primary btn-sm shrink-0">{guest.stopped ? (guest.name === 'Fret' ? 'OK' : 'Let it carry on') : `Stop ${guest.name === 'Your AI' ? 'your AI' : guest.name}`}</button>
      </div>
    </div>
  )
}
