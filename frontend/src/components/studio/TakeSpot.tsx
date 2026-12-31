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
  /** Plays the line as it is in the song now, then stops. */
  onPlayLine?: (line: number) => void
  /** Not used here any more: tapping a take plays it and uses it. */
  onPreviewTake?: (line: number, takeId: string) => void
  onChooseTake: (line: number, takeId: string) => void
  onAllTakes: (part: number) => void
  onClose: () => void
}

const row = 'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold text-foreground hover:bg-foreground/10 focus:bg-foreground/10 focus:outline-none disabled:opacity-40'

/** Click a spot on your take in the song map: redo from there, or pick another take for that line. */
export function TakeSpot({ spot, voice, lines, windows, part, busy, onRecord, onRedoLine, onPlayLine, onChooseTake, onAllTakes, onClose }: TakeSpotProps) {
  const box = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState(false)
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
  const go = (run: () => void) => { onClose(); run() }

  return (
    <div ref={box} role="dialog" aria-label={`Your take at ${clock(spot.at)}`} className="fixed z-[70] w-80 max-w-[calc(100vw-16px)] rounded-2xl border border-foreground/15 bg-surface p-2 shadow-2xl" style={place}>
      <div className="flex items-start gap-2 px-3 pb-2 pt-1">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground">{line >= 0 && lines[line] ? `“${lines[line].text}”` : clock(spot.at)}</p>
          <p className="text-xs text-foreground/55">{clock(spot.at)}{part ? ` · ${part.name}` : ''}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-7 w-7 place-items-center rounded-full text-foreground/50 hover:bg-foreground/10 hover:text-foreground">✕</button>
      </div>
      {line >= 0 && (
        <div className="mx-1 flex gap-2">
          {onPlayLine && (
            <button type="button" disabled={busy} data-testid="spot-play" className="flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-foreground/20 px-4 py-2.5 text-sm font-bold text-foreground hover:border-foreground/50 disabled:opacity-40" onClick={() => onPlayLine(line)}>
              ▶ Hear it
            </button>
          )}
          <button type="button" disabled={busy} className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-red-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-red-500 disabled:opacity-40" onClick={() => go(() => onRedoLine(line))}>
            🎤 Sing it again
          </button>
        </div>
      )}
      {takes.length > 0 && (
        <div className="px-3 pt-3">
          <p className="pb-2 text-xs text-foreground/55">{takes.length > 1 ? 'Tap a take to hear it here and use it.' : 'Your take of this line.'}</p>
          <div className="flex flex-wrap gap-2">
            {takes.map((take) => {
              // Counted per line, like the takes list.
              const number = takes.indexOf(take)
              const id = take.pass.take.id
              const on = id === playingId
              return (
                <button key={id} type="button" disabled={busy} aria-pressed={on} aria-label={`Use take ${number + 1}`} title={take.old ? 'old words' : describeScore(take.score)}
                  onClick={() => onChooseTake(line, id)}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-bold disabled:opacity-40 ${on ? 'border-foreground bg-foreground/10 text-foreground' : 'border-foreground/15 text-foreground/75 hover:border-foreground/40 hover:text-foreground'}`}>
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: takeColor(number) }} />
                  {number + 1}{!take.old && best?.pass === take.pass ? ' ★' : ''}{on ? ' ✓' : ''}
                </button>
              )
            })}
          </div>
        </div>
      )}
      <button type="button" aria-expanded={more} className={`${row} mt-2 text-foreground/70`} onClick={() => setMore(!more)}>{more ? 'Fewer options ▴' : 'More options ▾'}</button>
      {more && (
        <div className="border-t border-foreground/10 pt-1">
          {part && spot.at < part.end - 0.5 && (
            <button type="button" disabled={busy} className={row} onClick={() => go(() => onRecord(spot.at, part.end))}>
              <span className="min-w-0 flex-1">Redo from here to the end of {part.name}<span className="block text-xs font-normal text-foreground/55">Stops by itself at {clock(part.end)}. What comes after stays.</span></span>
            </button>
          )}
          {part && Math.abs(part.time - spot.at) > 0.5 && (
            <button type="button" disabled={busy} className={row} onClick={() => go(() => onRecord(part.time, part.end))}>Redo all of {part.name}</button>
          )}
          <button type="button" disabled={busy} className={row} onClick={() => go(() => onRecord(spot.at))}>
            <span className="min-w-0 flex-1">Keep recording from here<span className="block text-xs font-normal text-foreground/55">Until you press Stop. Only the lines you sing change.</span></span>
          </button>
          {part && <button type="button" className={`${row} text-primary`} onClick={() => go(() => onAllTakes(part.index))}>All takes for {part.name} →</button>}
        </div>
      )}
    </div>
  )
}
