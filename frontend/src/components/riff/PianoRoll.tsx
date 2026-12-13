import { NOTE_NAMES } from '../../beatmaker/theory'
import { STEPS_PER_BAR, type Riff } from '../../riff/notes'

/** The riff as bars of notes: higher notes higher up, one column per 16th, with a moving playhead. */
export function PianoRoll({ riff, playhead, compact = false, label }: { riff: Riff; playhead?: number; compact?: boolean; label?: string }) {
  const steps = riff.bars * STEPS_PER_BAR
  const pitches = riff.notes.map((note) => note.midi)
  const low = Math.min(...pitches, 60) - 1
  const high = Math.max(...pitches, low + 12) + 1
  const span = high - low + 1
  const width = 1000
  const height = compact ? 90 : Math.min(260, Math.max(140, span * 9))
  const stepWidth = width / steps
  const row = height / span
  const y = (midi: number) => (high - midi) * row
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label ?? `Notes of the riff, ${riff.bars} ${riff.bars === 1 ? 'bar' : 'bars'}`} className={`w-full rounded-xl bg-background/60 ${compact ? 'h-20' : 'h-44 sm:h-56'}`}>
      {Array.from({ length: span }, (_, index) => high - index).map((midi) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12)
        ? <rect key={`k${midi}`} x={0} y={y(midi)} width={width} height={row} className="fill-foreground/[0.035]" />
        : null)}
      {Array.from({ length: steps + 1 }, (_, step) => (
        <line key={`g${step}`} x1={step * stepWidth} x2={step * stepWidth} y1={0} y2={height}
          className={step % STEPS_PER_BAR === 0 ? 'stroke-foreground/35' : step % 4 === 0 ? 'stroke-foreground/15' : 'stroke-foreground/[0.05]'} strokeWidth={step % STEPS_PER_BAR === 0 ? 2 : 1} vectorEffect="non-scaling-stroke" />
      ))}
      {riff.notes.map((note, index) => (
        <rect key={index} x={note.step * stepWidth + 1} y={y(note.midi) + 0.5} width={Math.max(2, note.length * stepWidth - 2)} height={Math.max(2, row - 1)} rx={Math.min(3, row / 3)}
          className="fill-primary" opacity={0.45 + note.velocity * 0.55}>
          <title>{`${NOTE_NAMES[note.midi % 12]}${Math.floor(note.midi / 12) - 1}`}</title>
        </rect>
      ))}
      {playhead !== undefined && <rect x={playhead * stepWidth} y={0} width={stepWidth} height={height} className="fill-secondary/25" />}
    </svg>
  )
}
