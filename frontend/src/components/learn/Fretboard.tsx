import { NOTE_NAMES } from '../../beatmaker/theory'
import type { Tuning } from '../../riff/tab'
import type { LearnNote } from '../../learn/bassPart'

const MARKERS = [3, 5, 7, 9, 15, 17, 19]

/**
 * A bass neck seen from the front, highest string on top like the tab: the note to play now lit with
 * its finger number, the next one as a ring. Frets are spaced like a real neck (each 1/18 shorter).
 */
export function Fretboard({ tuning, now, next, lastFret, narrow = false }: { tuning: Tuning; now?: LearnNote; next?: LearnNote; lastFret: number; narrow?: boolean }) {
  // On a phone: fewer frets, drawn bigger.
  const frets = Math.min(tuning.frets, narrow ? Math.max(7, lastFret + 1) : Math.max(12, lastFret + 2))
  const width = narrow ? 420 : 1000
  const nut = 74
  const strings = tuning.strings.length
  const rowGap = 34
  const top = 22
  const height = top * 2 + rowGap * (strings - 1)
  // Real fret spacing, stretched so the last shown fret reaches the right edge.
  const span = 1 - 2 ** (-frets / 12)
  const fretX = (fret: number) => nut + ((1 - 2 ** (-fret / 12)) / span) * (width - nut - 8)
  const noteX = (fret: number) => (fret === 0 ? nut - 22 : (fretX(fret - 1) + fretX(fret)) / 2)
  const stringY = (string: number) => top + (strings - 1 - string) * rowGap
  const mid = top + (rowGap * (strings - 1)) / 2
  const label = now ? `Play ${now.name}: string ${strings - now.string} (${NOTE_NAMES[tuning.strings[now.string] % 12]}), ${now.fret === 0 ? 'open' : `fret ${now.fret}, finger ${now.finger}`}` : 'Rest'
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="w-full rounded-2xl bg-[#2a1d14]">
      <rect x={nut} y={top - 12} width={width - nut} height={height - top * 2 + 24} fill="#3b2a1d" rx={4} />
      {MARKERS.filter((fret) => fret <= frets).map((fret) => <circle key={fret} cx={noteX(fret)} cy={mid} r={7} fill="#e8dcc4" opacity={0.35} />)}
      {frets >= 12 && [mid - rowGap * 0.9, mid + rowGap * 0.9].map((y) => <circle key={y} cx={noteX(12)} cy={y} r={7} fill="#e8dcc4" opacity={0.35} />)}
      <rect x={nut - 5} y={top - 12} width={6} height={height - top * 2 + 24} fill="#efe6d2" />
      {Array.from({ length: frets }, (_, index) => index + 1).map((fret) => (
        <g key={fret}>
          <line x1={fretX(fret)} x2={fretX(fret)} y1={top - 12} y2={height - top + 12} stroke="#b9b2a6" strokeWidth={2.5} />
          {[3, 5, 7, 9, 12, 15].includes(fret) && <text x={noteX(fret)} y={height - 3} textAnchor="middle" fontSize={11} fill="#cbbfa8">{fret}</text>}
        </g>
      ))}
      {tuning.strings.map((open, string) => (
        <g key={string}>
          <line x1={nut} x2={width} y1={stringY(string)} y2={stringY(string)} stroke="#d8d2c4" strokeWidth={1.4 + (strings - string) * 0.55} />
          <text x={10} y={stringY(string) + 5} fontSize={15} fontWeight={800} fill="#efe6d2">{NOTE_NAMES[open % 12]}</text>
        </g>
      ))}
      {next && !(now && next.string === now.string && next.fret === now.fret) && (
        <circle cx={noteX(next.fret)} cy={stringY(next.string)} r={13} fill="none" stroke="var(--color-secondary)" strokeWidth={3} strokeDasharray="4 3" />
      )}
      {now && (
        <g>
          <circle cx={noteX(now.fret)} cy={stringY(now.string)} r={15} fill="var(--color-primary)" />
          <text x={noteX(now.fret)} y={stringY(now.string) + 5.5} textAnchor="middle" fontSize={15} fontWeight={900} fill="#0b0f0c">{now.fret === 0 ? 'O' : now.finger}</text>
        </g>
      )}
    </svg>
  )
}
