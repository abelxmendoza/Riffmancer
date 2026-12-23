import { useEffect, useMemo, useRef, useState } from 'react'
import type { SongSpec } from '../../song/spec'
import { NOTE_NAMES } from '../../beatmaker/theory'
import { subscribeStage, type StagePart } from '../../stage/bus'
import { bassStrings, followNotes, guitarStrings, HAND_SPAN, keysWindow, KEY_WINDOW, partInstrument, partLabel, type Fretting } from '../../stage/instruments'
import { isBlackKey } from '../../stage/layout'

const PARTS: StagePart[] = ['bass', 'chords', 'lead']
const PART_KEY = 'riffmancer.bandView.part'

const loadPart = (): StagePart => {
  try {
    const saved = window.localStorage.getItem(PART_KEY)
    return PARTS.includes(saved as StagePart) ? (saved as StagePart) : 'bass'
  } catch { return 'bass' }
}

interface Lit {
  notes: number[]
  endsAt: number
}

/**
 * "Follow along": the part you pick, drawn on the instrument that really plays it. A bass line on a
 * bass neck, a riff or solo on a guitar neck, keys only for keys and synths. The neck slides to where
 * the hand is, and the keys strip scrolls to the notes in use. Driven by what the band actually plays.
 */
export function BandView({ song }: { song: SongSpec }) {
  const [part, setPart] = useState<StagePart>(loadPart)
  const [lit, setLit] = useState<Lit | undefined>()
  const [active, setActive] = useState<Record<StagePart, number>>({ bass: 0, chords: 0, lead: 0 })
  const partRef = useRef(part)
  partRef.current = part

  useEffect(() => subscribeStage((event) => {
    if (event.kind === 'stop') { setLit(undefined); return }
    if (event.kind === 'hit') return
    if (event.kind === 'off') {
      if (event.part === partRef.current) setLit((current) => (current && current.endsAt === Infinity ? undefined : current))
      return
    }
    if (event.muted) return
    setActive((current) => ({ ...current, [event.part]: Date.now() }))
    if (event.part !== partRef.current) return
    const seconds = event.seconds === undefined ? Infinity : Math.max(0.12, event.seconds)
    setLit({ notes: event.notes, endsAt: performance.now() + seconds * 1000 })
  }), [])

  // Let notes go dark when they end.
  useEffect(() => {
    if (!lit || lit.endsAt === Infinity) return
    const timer = window.setTimeout(() => setLit((current) => (current === lit ? undefined : current)), Math.max(0, lit.endsAt - performance.now()))
    return () => window.clearTimeout(timer)
  }, [lit])

  // Chips light up for a moment when their part plays.
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 250)
    return () => window.clearInterval(timer)
  }, [])

  const choose = (next: StagePart) => {
    setPart(next)
    setLit(undefined)
    try { window.localStorage.setItem(PART_KEY, next) } catch { /* private mode */ }
  }

  const instrument = partInstrument(song, part)
  const label = partLabel(song, part)
  const playing = Date.now() - Math.max(...Object.values(active)) < 1500

  return (
    <section aria-label="Follow along" className="rounded-3xl border border-foreground/10 bg-surface p-4 sm:p-5" data-testid="band-view">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-black uppercase tracking-wider text-foreground/55">Follow along</h2>
        <div role="tablist" aria-label="Which part to watch" className="flex flex-wrap gap-1.5">
          {PARTS.map((item) => {
            const on = Date.now() - active[item] < 400
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={item === part}
                onClick={() => choose(item)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${item === part ? 'border-primary bg-primary/10 text-foreground' : 'border-foreground/15 text-foreground/60 hover:text-foreground'}`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${on ? 'bg-primary' : 'bg-foreground/20'}`} />
                {partLabel(song, item)}
              </button>
            )
          })}
        </div>
      </div>
      <div className="mt-3">
        {instrument === 'keys'
          ? <KeysStrip notes={lit?.notes ?? []} label={label} />
          : <Neck key={`${part}-${instrument}`} strings={instrument === 'bass' ? bassStrings(song) : guitarStrings(song)} notes={lit?.notes ?? []} label={label} chords={part === 'chords'} />}
      </div>
      <p className="mt-2 text-[11px] text-foreground/45">
        {playing ? `Showing the ${label.toLowerCase()} as it plays.` : `Press play to watch the ${label.toLowerCase()} on its ${instrument === 'keys' ? 'keys' : 'neck'}.`}
      </p>
    </section>
  )
}

const MARKERS = [3, 5, 7, 9, 15, 17, 19]

/** On a phone the neck shows fewer frets, drawn bigger. */
function useNarrow() {
  const query = '(max-width: 640px)'
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches))
  useEffect(() => {
    const list = window.matchMedia?.(query)
    if (!list) return
    const change = () => setNarrow(list.matches)
    list.addEventListener?.('change', change)
    return () => list.removeEventListener?.('change', change)
  }, [])
  return narrow
}
const NECK_FRETS = 15

/** A neck seen from the front, highest string on top like tab. It slides to keep the hand in view. */
function Neck({ strings, notes, label, chords }: { strings: number[]; notes: number[]; label: string; chords: boolean }) {
  const [lastHand, setHand] = useState(1)
  const [trail, setTrail] = useState<Fretting[]>([])
  const handRef = useRef(1)
  const narrow = useNarrow()
  const placed = useMemo(() => followNotes(notes, strings, handRef.current, NECK_FRETS), [notes, strings])
  const hand = placed.frettings.length ? placed.position : lastHand
  useEffect(() => {
    if (!placed.frettings.length) return
    handRef.current = placed.position
    setHand(placed.position)
    if (!chords) setTrail((current) => [...placed.frettings, ...current].slice(0, 4))
  }, [placed, chords])

  const width = 1500
  const nut = 60
  const rowGap = 30
  const top = 24
  const count = strings.length
  const height = top * 2 + rowGap * (count - 1)
  const span = 1 - 2 ** (-NECK_FRETS / 12)
  const fretX = (fret: number) => nut + ((1 - 2 ** (-fret / 12)) / span) * (width - nut - 8)
  const noteX = (fret: number) => (fret === 0 ? nut - 20 : (fretX(fret - 1) + fretX(fret)) / 2)
  const stringY = (string: number) => top + (count - 1 - string) * rowGap
  const mid = top + (rowGap * (count - 1)) / 2

  // Show about seven frets around the hand; the open strings stay visible at the start of the neck.
  const viewWidth = narrow ? 560 : 1000
  const viewStart = Math.max(0, Math.min(width - viewWidth, hand <= 2 ? 0 : fretX(Math.max(0, hand - 2)) - 30))
  const lit = placed.frettings
  const names = lit.map((f) => `${NOTE_NAMES[f.midi % 12]} (string ${count - f.string}, ${f.fret === 0 ? 'open' : `fret ${f.fret}`})`)

  return (
    <div className="overflow-hidden rounded-2xl bg-[#2a1d14]">
      <svg
        viewBox={`0 0 ${viewWidth} ${height}`}
        role="img"
        aria-label={lit.length ? `${label}: ${names.join(', ')}` : `${label} neck, frets ${Math.max(1, hand)} to ${hand + HAND_SPAN}`}
        className="block h-auto w-full"
        data-hand={hand}
      >
        <g className="motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out" style={{ transform: `translateX(${-viewStart}px)` }}>
        <rect x={nut} y={top - 12} width={width - nut} height={height - top * 2 + 24} fill="#3b2a1d" rx={4} />
        <rect x={fretX(Math.max(0, hand - 1))} y={top - 12} width={fretX(hand + HAND_SPAN) - fretX(Math.max(0, hand - 1))} height={height - top * 2 + 24} fill="var(--color-primary)" opacity={0.07} />
        {MARKERS.filter((fret) => fret <= NECK_FRETS).map((fret) => <circle key={fret} cx={noteX(fret)} cy={mid} r={6} fill="#e8dcc4" opacity={0.3} />)}
        {[mid - rowGap * 0.9, mid + rowGap * 0.9].map((y) => <circle key={y} cx={noteX(12)} cy={y} r={6} fill="#e8dcc4" opacity={0.3} />)}
        <rect x={nut - 5} y={top - 12} width={6} height={height - top * 2 + 24} fill="#efe6d2" />
        {Array.from({ length: NECK_FRETS }, (_, index) => index + 1).map((fret) => (
          <g key={fret}>
            <line x1={fretX(fret)} x2={fretX(fret)} y1={top - 12} y2={height - top + 12} stroke="#b9b2a6" strokeWidth={2.5} />
            {[3, 5, 7, 9, 12, 15].includes(fret) && <text x={noteX(fret)} y={height - 3} textAnchor="middle" fontSize={11} fill="#cbbfa8">{fret}</text>}
          </g>
        ))}
        {strings.map((open, string) => (
          <g key={string}>
            <line x1={nut} x2={width} y1={stringY(string)} y2={stringY(string)} stroke="#d8d2c4" strokeWidth={1.2 + (count - string) * 0.45} />
          </g>
        ))}
        {trail.slice(lit.length).map((f, index) => (
          <circle key={`t${index}`} cx={noteX(f.fret)} cy={stringY(f.string)} r={11} fill="none" stroke="var(--color-secondary)" strokeWidth={2.5} opacity={0.55 - index * 0.15} />
        ))}
        {lit.map((f) => (
          <g key={`${f.string}-${f.fret}`}>
            <circle cx={noteX(f.fret)} cy={stringY(f.string)} r={13} fill="var(--color-primary)" />
            <text x={noteX(f.fret)} y={stringY(f.string) + 4.5} textAnchor="middle" fontSize={11} fontWeight={900} fill="#0b0f0c">{NOTE_NAMES[f.midi % 12]}</text>
          </g>
        ))}
        </g>
        <rect x={0} y={0} width={26} height={height} fill="#2a1d14" opacity={0.85} />
        {strings.map((open, string) => <text key={string} x={7} y={stringY(string) + 5} fontSize={14} fontWeight={800} fill="#efe6d2">{NOTE_NAMES[open % 12]}</text>)}
      </svg>
    </div>
  )
}

/** Two octaves of keys that scroll to wherever the part is playing. */
function KeysStrip({ notes, label }: { notes: number[]; label: string }) {
  const [low, setLow] = useState(48)
  useEffect(() => { if (notes.length) setLow((current) => keysWindow(notes, current)) }, [notes])
  const keys = Array.from({ length: KEY_WINDOW + 1 }, (_, index) => low + index)
  const whites = keys.filter((midi) => !isBlackKey(midi))
  const whiteWidth = 100 / whites.length
  const held = new Set(notes)
  const octave = (midi: number) => Math.floor(midi / 12) - 1
  return (
    <div
      role="img"
      aria-label={notes.length ? `${label}: ${notes.map((n) => `${NOTE_NAMES[n % 12]}${octave(n)}`).join(', ')}` : `${label} keys, C${octave(low)} to C${octave(low + KEY_WINDOW)}`}
      className="relative h-24 select-none overflow-hidden rounded-2xl bg-[#111]"
      data-low={low}
    >
      {whites.map((midi, index) => (
        <div
          key={midi}
          className={`absolute bottom-0 top-0 border-r border-black/40 ${held.has(midi) ? 'bg-primary' : 'bg-[#efe9dc]'}`}
          style={{ left: `${index * whiteWidth}%`, width: `${whiteWidth}%` }}
        >
          {midi % 12 === 0 && <span className="absolute bottom-1 left-1 text-[10px] font-bold text-black/50">C{octave(midi)}</span>}
        </div>
      ))}
      {keys.filter(isBlackKey).map((midi) => {
        const whitesBefore = keys.filter((k) => k < midi && !isBlackKey(k)).length
        return (
          <div
            key={midi}
            className={`absolute top-0 h-[60%] rounded-b ${held.has(midi) ? 'bg-primary' : 'bg-[#1b1b1b]'}`}
            style={{ left: `${whitesBefore * whiteWidth - whiteWidth * 0.3}%`, width: `${whiteWidth * 0.6}%` }}
          />
        )
      })}
    </div>
  )
}
