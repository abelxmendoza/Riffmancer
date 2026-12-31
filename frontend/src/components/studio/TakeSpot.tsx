import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { bestTake, describeScore, passesOf, playingTake, takesOfLine, type LineWindow } from '../../studio/bestLines'
import type { Track } from '../../studio/project'
import { clock } from '../../studio/timing'
import { takeColor } from './takeColors'

export interface Spot {
  /** The song time that was clicked. */
  at: number
  x: number
  y: number
}

interface TakeSpotProps {
  spot: Spot
  voice: Track | undefined
  lines: { text: string; section: string }[]
  windows: LineWindow[]
  /** The part of the song the spot is in, with where it starts. */
  part?: { name: string; time: number; end: number; index: number }
  busy: boolean
  /** Punch in at `from`; punch out at `to` (stops by itself), or keep going when it's missing. */
  onRecord: (from: number, to?: number) => void
  onRedoLine: (line: number) => void
  onPreviewTake: (line: number, takeId: string) => void
  onChooseTake: (line: number, takeId: string) => void
  onAllTakes: (part: number) => void
  onClose: () => void
}

const row = 'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-foreground hover:bg-foreground/10 focus:bg-foreground/10 focus:outline-none disabled:opacity-40'
const chip = 'rounded-full px-2.5 py-1 text-xs font-bold text-foreground/75 hover:bg-foreground/15 hover:text-foreground disabled:opacity-40'

/** Click a spot on your take in the song map: redo from there, or pick another take for that line. */
export function TakeSpot({ spot, voice, lines, windows, part, busy, onRecord, onRedoLine, onPreviewTake, onChooseTake, onAllTakes, onClose }: TakeSpotProps) {
  const box = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState({ left: spot.x, top: spot.y })
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect) return
    setPlace({ left: Math.max(8, Math.min(spot.x - rect.width / 2, window.innerWidth - rect.width - 8)), top: Math.max(8, spot.y - rect.height - 14) })
  }, [spot.x, spot.y])
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) onClose() }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose() } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key, true) }
  }, [onClose])

  const passes = passesOf(voice)
  // The line being sung at the spot, or the next one in a gap.
  let line = windows.findIndex((window) => spot.at >= window.from - 0.3 && spot.at < window.to + 0.3)
  if (line < 0) line = windows.findIndex((window) => window.from > spot.at)
  const takes = line >= 0 ? takesOfLine(passes, line, windows[line]) : []
  const playingId = voice && line >= 0 ? playingTake(voice.clips, windows[line]) : undefined
  const best = takes.length > 1 ? bestTake(takes) : undefined
  const playingNumber = passes.findIndex((pass) => pass.take.id === playingId)
  const go = (run: () => void) => { onClose(); run() }

  return (
    <div ref={box} role="dialog" aria-label={`Your take at ${clock(spot.at)}`} className="fixed z-[70] w-80 max-w-[calc(100vw-16px)] rounded-2xl border border-foreground/15 bg-surface p-2 shadow-2xl" style={place}>
      <div className="flex items-center gap-2 px-3 pb-2 pt-1">
        {playingNumber >= 0 && <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: takeColor(playingNumber) }} />}
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-foreground">{clock(spot.at)}{part ? ` · ${part.name}` : ''}{playingNumber >= 0 ? ` · Take ${playingNumber + 1}` : ''}</p>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-full text-foreground/50 hover:bg-foreground/10 hover:text-foreground">✕</button>
      </div>
      {part && spot.at < part.end - 0.5 && (
        <button type="button" disabled={busy} className={row} onClick={() => go(() => onRecord(spot.at, part.end))}>
          <span aria-hidden className="h-3 w-3 rounded-full bg-red-500" /><span className="min-w-0 flex-1">Redo from here to the end of {part.name}<span className="block text-xs font-normal text-foreground/55">Stops by itself at {clock(part.end)}. What comes after stays.</span></span>
        </button>
      )}
      {part && Math.abs(part.time - spot.at) > 0.5 && (
        <button type="button" disabled={busy} className={row} onClick={() => go(() => onRecord(part.time, part.end))}>
          <span aria-hidden className="h-3 w-3 rounded-full border-2 border-red-500" />Redo all of {part.name}
        </button>
      )}
      {line >= 0 && (
        <button type="button" disabled={busy} className={row} onClick={() => go(() => onRedoLine(line))}>
          <span aria-hidden className="h-3 w-3 rounded-sm border-2 border-red-400" /><span className="min-w-0 flex-1 truncate">Redo just “{lines[line]?.text}”</span>
        </button>
      )}
      {takes.length > 0 && (
        <div className="mt-1 border-t border-foreground/10 pt-2">
          <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-foreground/50">Takes of this line</p>
          <ul>
            {takes.map((take) => {
              const number = passes.indexOf(take.pass)
              const id = take.pass.take.id
              const on = id === playingId
              return (
                <li key={id} className={`flex items-center gap-2 rounded-xl px-3 py-1.5 ${on ? 'bg-foreground/[0.07]' : ''}`}>
                  <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: takeColor(number) }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-bold" title={take.old ? 'old words' : describeScore(take.score)}>Take {number + 1}{!take.old && best?.pass === take.pass ? ' ★' : ''}</span>
                  <button type="button" disabled={busy} className={chip} aria-label={`Listen to take ${number + 1}`} onClick={() => go(() => onPreviewTake(line, id))}>▶ Listen</button>
                  <button type="button" disabled={busy || on} className={chip} aria-label={`Use take ${number + 1}`} onClick={() => go(() => onChooseTake(line, id))}>{on ? '✓ Playing' : 'Use'}</button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <button type="button" disabled={busy} className={row} onClick={() => go(() => onRecord(spot.at))}>
        <span aria-hidden className="h-3 w-3 rounded-full bg-red-500/40" /><span className="min-w-0 flex-1">Keep recording from here<span className="block text-xs font-normal text-foreground/55">Until you press Stop. Only the lines you sing change.</span></span>
      </button>
      {part && <button type="button" className={`${row} mt-1 text-primary`} onClick={() => go(() => onAllTakes(part.index))}>All takes for {part.name} →</button>}
    </div>
  )
}
