import { NOTE_NAMES } from '../../beatmaker/theory'
import { STEPS_PER_BAR } from '../../riff/notes'
import type { Tuning } from '../../riff/tab'
import type { LearnNote } from '../../learn/bassPart'

/** Two bars of tab with a playhead: one line per string, the fret number where each note starts. */
export function TabStrip({ tuning, notes, startBar, bars = 2, playhead, barLabel }: { tuning: Tuning; notes: LearnNote[]; startBar: number; bars?: number; playhead?: number; barLabel: (bar: number) => string }) {
  const strings = tuning.strings.length
  const steps = bars * STEPS_PER_BAR
  const width = bars === 1 ? 420 : 1000
  const left = 30
  const gap = 24
  const top = 26
  const height = top + gap * (strings - 1) + 18
  const stepWidth = (width - left - 10) / steps
  const first = startBar * STEPS_PER_BAR
  const shown = notes.filter((note) => note.step >= first && note.step < first + steps)
  const y = (string: number) => top + (strings - 1 - string) * gap
  const x = (step: number) => left + (step - first) * stepWidth
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Tab, bars ${startBar + 1} to ${startBar + bars}`} className="w-full rounded-2xl bg-background/60">
      {Array.from({ length: bars }, (_, bar) => (
        <text key={bar} x={x(first + bar * STEPS_PER_BAR) + 4} y={13} fontSize={11} className="fill-foreground/45" fontWeight={700}>{barLabel(startBar + bar)}</text>
      ))}
      {playhead !== undefined && playhead >= first && playhead < first + steps && (
        <rect x={x(playhead)} y={top - 10} width={stepWidth} height={gap * (strings - 1) + 20} className="fill-secondary/25" />
      )}
      {tuning.strings.map((open, string) => (
        <g key={string}>
          <line x1={left} x2={width - 10} y1={y(string)} y2={y(string)} className="stroke-foreground/30" strokeWidth={1} />
          <text x={6} y={y(string) + 4} fontSize={13} fontWeight={800} className="fill-foreground/70">{NOTE_NAMES[open % 12]}</text>
        </g>
      ))}
      {Array.from({ length: bars + 1 }, (_, bar) => (
        <line key={bar} x1={x(first + bar * STEPS_PER_BAR)} x2={x(first + bar * STEPS_PER_BAR)} y1={y(strings - 1)} y2={y(0)} className="stroke-foreground/50" strokeWidth={2} />
      ))}
      {shown.map((note) => {
        const active = playhead !== undefined && note.step <= playhead && playhead < note.step + note.length
        const cx = x(note.step) + stepWidth / 2
        return (
          <g key={`${note.step}-${note.string}`}>
            <rect x={cx - 10} y={y(note.string) - 9} width={20} height={18} rx={4} className={active ? 'fill-primary' : 'fill-surface'} />
            <text x={cx} y={y(note.string) + 5} textAnchor="middle" fontSize={14} fontWeight={900} className={active ? 'fill-background' : 'fill-foreground'}>{note.fret}</text>
          </g>
        )
      })}
    </svg>
  )
}
