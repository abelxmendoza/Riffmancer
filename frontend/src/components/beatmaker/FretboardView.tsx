import { useRef } from 'react'
import {
  DOUBLE_INLAYS,
  FRET_COUNT,
  FRET_INLAYS,
  midiForFret,
  type FretboardPlayMode,
  type TuningDefinition,
} from '../../beatmaker/fretboard'
import { inScale, NOTE_NAMES, noteName, type ScaleName } from '../../beatmaker/theory'

interface FretboardViewProps {
  tuning: TuningDefinition
  playMode: FretboardPlayMode
  root: number
  scale: ScaleName
  scaleLock: boolean
  fretOffset: number
  activeNotes: Set<number>
  activePositions: Set<string>
  currentChordLabel: string
  onFretDown: (stringIndex: number, fret: number, pointerKey: string) => void
  onFretUp: (pointerKey: string) => void
  onStrum: () => void
}

const FRETS = Array.from({ length: FRET_COUNT + 1 }, (_, index) => index)

export function fretKey(stringIndex: number, fret: number): string {
  return `${stringIndex}:${fret}`
}

/**
 * Interactive guitar & bass fretboard in standard TAB orientation (high string at top, low string at bottom).
 * Supports per-string slides via pointer drag, scale highlighting, power chord mode, and a live strum strip.
 */
export function FretboardView({
  tuning,
  playMode,
  root,
  scale,
  scaleLock,
  fretOffset,
  activeNotes,
  activePositions,
  currentChordLabel,
  onFretDown,
  onFretUp,
  onStrum,
}: FretboardViewProps) {
  const activePointers = useRef(new Map<number, { stringIndex: number; fret: number }>())
  const stringCount = tuning.strings.length

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>, stringIndex: number, fret: number) => {
    event.preventDefault()
    const key = `fret-ptr:${event.pointerId}`
    activePointers.current.set(event.pointerId, { stringIndex, fret })
    onFretDown(stringIndex, fret, key)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = activePointers.current.get(event.pointerId)
    if (!current || typeof document.elementFromPoint !== 'function') return
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-fret-cell]') as HTMLElement | null
    if (!target) return
    const nextString = Number(target.dataset.string)
    const nextFret = Number(target.dataset.fret)
    if (!Number.isInteger(nextString) || !Number.isInteger(nextFret)) return
    if (nextString === current.stringIndex && nextFret === current.fret) return
    const key = `fret-ptr:${event.pointerId}`
    onFretUp(key)
    activePointers.current.set(event.pointerId, { stringIndex: nextString, fret: nextFret })
    onFretDown(nextString, nextFret, key)
  }

  const releasePointer = (pointerId: number) => {
    if (!activePointers.current.has(pointerId)) return
    activePointers.current.delete(pointerId)
    onFretUp(`fret-ptr:${pointerId}`)
  }

  const stringThickness = (stringIndex: number) => {
    const ratio = stringCount <= 1 ? 0 : stringIndex / (stringCount - 1)
    return tuning.instrument === 'bass' ? 1.5 + ratio * 2.5 : 1 + ratio * 2
  }

  return (
    <div className="flex items-stretch gap-2">
      <div
        className="min-w-0 flex-1 overflow-x-auto rounded-2xl border border-foreground/15 bg-[#0B1411] p-2.5"
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => releasePointer(event.pointerId)}
        onPointerCancel={(event) => releasePointer(event.pointerId)}
        onPointerLeave={(event) => {
          if (event.buttons === 0) releasePointer(event.pointerId)
        }}
      >
        <div
          role="group"
          aria-label={`${tuning.instrument === 'bass' ? 'Bass' : 'Guitar'} fretboard (${tuning.name})`}
          className="min-w-[680px] select-none touch-none"
        >
          {/* Fret numbers & inlay markers */}
          <div className="mb-1.5 grid items-center" style={{ gridTemplateColumns: `54px repeat(${FRET_COUNT}, minmax(0, 1fr))` }}>
            {FRETS.map((fret) => {
              const inQwertyWindow = fret >= fretOffset && fret < fretOffset + 10
              return (
                <div key={fret} className="flex flex-col items-center gap-0.5">
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      fret === 0
                        ? 'text-primary'
                        : inQwertyWindow
                          ? 'text-foreground/75'
                          : 'text-foreground/35'
                    }`}
                  >
                    {fret === 0 ? 'OPEN' : fret}
                  </span>
                  <div className="flex h-1.5 items-center gap-1">
                    {FRET_INLAYS.has(fret) && (
                      <>
                        <span className="h-1.5 w-1.5 rounded-full bg-foreground/25" />
                        {DOUBLE_INLAYS.has(fret) && <span className="h-1.5 w-1.5 rounded-full bg-foreground/25" />}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          {/* Strings & frets */}
          <div className="divide-y divide-foreground/[0.04] rounded-xl border border-foreground/10 bg-[#101C18]">
            {tuning.strings.map((openMidi, stringIndex) => {
              const thickness = stringThickness(stringIndex)
              return (
                <div
                  key={`${tuning.id}-${stringIndex}`}
                  className="relative grid items-center"
                  style={{
                    gridTemplateColumns: `54px repeat(${FRET_COUNT}, minmax(0, 1fr))`,
                    height: tuning.instrument === 'bass' ? '42px' : '34px',
                  }}
                >
                  {/* Continuous horizontal string wire */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 bg-gradient-to-r from-foreground/40 via-foreground/25 to-foreground/35"
                    style={{ height: `${thickness}px` }}
                  />

                  {FRETS.map((fret) => {
                    const midi = midiForFret(tuning, stringIndex, fret)
                    const pitchClass = ((midi % 12) + 12) % 12
                    const isRoot = pitchClass === root
                    const inKey = inScale(midi, root, scale)
                    const directActive = activePositions.has(fretKey(stringIndex, fret))
                    const midiActive = !directActive && activeNotes.has(midi)
                    const label = NOTE_NAMES[pitchClass]
                    const showGuide = isRoot || inKey || fret === 0

                    return (
                      <button
                        key={fret}
                        type="button"
                        data-fret-cell="true"
                        data-string={stringIndex}
                        data-fret={fret}
                        aria-label={`String ${tuning.labels[stringIndex]} fret ${fret} (${noteName(midi)})${playMode === 'power' ? ' power chord' : ''}`}
                        onPointerDown={(event) => handlePointerDown(event, stringIndex, fret)}
                        onPointerUp={(event) => releasePointer(event.pointerId)}
                        className={`group relative z-10 flex h-full w-full items-center justify-center focus:outline-none ${
                          fret === 0
                            ? 'border-r-[3px] border-foreground/45 bg-[#0D1714]/85'
                            : 'border-r border-foreground/15 last:border-r-0'
                        }`}
                      >
                        <span
                          className={`grid place-items-center rounded-full font-mono text-[10px] font-black transition ${
                            directActive
                              ? 'h-6 w-6 scale-110 bg-primary text-background shadow-[0_0_16px_rgba(163,230,53,0.65)]'
                              : midiActive
                                ? 'h-6 w-6 border border-primary bg-primary/35 text-foreground'
                                : isRoot
                                  ? 'h-5 w-5 border border-primary/80 bg-[#0B1411] text-primary group-hover:scale-110 group-hover:bg-primary group-hover:text-background'
                                  : inKey
                                    ? 'h-5 w-5 border border-secondary/35 bg-[#0B1411]/90 text-foreground/70 group-hover:scale-110 group-hover:border-primary group-hover:text-primary'
                                    : fret === 0
                                      ? 'h-5 w-5 border border-foreground/20 bg-surface text-foreground/55 group-hover:border-foreground/50 group-hover:text-foreground'
                                      : scaleLock
                                        ? 'h-4 w-4 bg-transparent text-transparent group-hover:bg-foreground/10 group-hover:text-foreground/45'
                                        : 'h-4 w-4 bg-transparent text-transparent group-hover:border group-hover:border-foreground/30 group-hover:bg-[#0B1411] group-hover:text-foreground/75'
                          }`}
                        >
                          {directActive || midiActive || showGuide
                            ? (fret === 0 && !directActive && !midiActive ? tuning.labels[stringIndex] : label)
                            : label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {/* Tactile Strum Strip */}
      <button
        type="button"
        onPointerDown={(event) => { event.preventDefault(); onStrum() }}
        aria-label={`Strum ${currentChordLabel}`}
        title={`Strum the current chord (${currentChordLabel})`}
        className="flex w-14 shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-primary/30 bg-primary/10 px-1.5 py-3 text-center transition hover:border-primary hover:bg-primary/20 active:scale-95 active:bg-primary active:text-background"
      >
        <span className="text-[9px] font-black uppercase tracking-widest text-primary">Strum</span>
        <span className="font-display text-sm font-black text-foreground">{currentChordLabel}</span>
        <span aria-hidden="true" className="flex flex-col gap-1 py-1">
          {Array.from({ length: Math.min(6, stringCount) }).map((_, index) => (
            <span key={index} className="block h-0.5 w-6 rounded-full bg-primary/50" />
          ))}
        </span>
      </button>
    </div>
  )
}
