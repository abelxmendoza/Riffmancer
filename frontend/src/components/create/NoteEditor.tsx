import { useMemo, useState } from 'react'
import { NOTE_NAMES, SCALES } from '../../beatmaker/theory'
import type { SongEdit } from '../../song/edit'
import { noteAt, placeNote, playedNotes, removeNote } from '../../song/handNotes'
import { STEPS_PER_BAR, type HandNote, type LinePart, type SongSpec } from '../../song/spec'
import { bassStrings, followNotes, guitarStrings, partInstrument } from '../../stage/instruments'

interface NoteEditorProps {
  song: SongSpec
  /** Section index. */
  index: number
  part: LinePart
  /** "the chorus", for undo notes. */
  name: string
  playStep: number | undefined
  onEdit: (edit: SongEdit, note: string) => void
}

const ROWS = 25
const LENGTHS = [
  { steps: 1, label: '1/16' },
  { steps: 2, label: '1/8' },
  { steps: 4, label: '1/4' },
  { steps: 8, label: '1/2' },
]
const NECK_FRETS = 12

const noteName = (midi: number) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`

/**
 * Write a part by hand for one section: tap the grid to add or take away a note, or tap a fret (or
 * a key) to drop that note at the marker. Every change is the same `set_notes` edit Fret makes,
 * so it can be undone and Fret can keep working on it ("move the bass up an octave").
 */
export function NoteEditor({ song, index, part, name, playStep, onEdit }: NoteEditorProps) {
  const section = song.sections[index]
  const position = index + 1
  const handWritten = Boolean(section.notes?.[part])
  const notes = useMemo(() => playedNotes(song, index, part), [song, index, part])
  const instrument = partInstrument(song, part)
  const strings = instrument === 'bass' ? bassStrings(song) : instrument === 'guitar' ? guitarStrings(song) : []
  const totalSteps = section.bars * STEPS_PER_BAR

  const [bar, setBar] = useState(0)
  const [length, setLength] = useState(part === 'bass' ? 2 : 2)
  const [cursor, setCursor] = useState(0)
  const shownBar = Math.min(bar, section.bars - 1)
  const barStart = shownBar * STEPS_PER_BAR

  // The window of keys shown: centred on the notes, or a sensible home for the part.
  const [lowOverride, setLowOverride] = useState<number>()
  const autoLow = useMemo(() => {
    if (!notes.length) return part === 'bass' ? 28 : 55
    const sorted = notes.map((note) => note.midi).sort((a, b) => a - b)
    const middle = sorted[Math.floor(sorted.length / 2)]
    return Math.max(12, Math.min(108 - ROWS + 1, middle - 12))
  }, [notes, part])
  const low = lowOverride ?? autoLow
  const rows = Array.from({ length: ROWS }, (_, i) => low + ROWS - 1 - i)
  const scale = new Set(SCALES[song.scale].map((step) => (song.root + step) % 12))

  const commit = (next: HandNote[]) => onEdit({ type: 'set_notes', section: position, part, notes: next }, `hand-edited the ${part === 'bass' ? 'bass' : 'melody'} in ${name}`)
  const place = (step: number, midi: number) => {
    const note: HandNote = { step, length: Math.min(length, totalSteps - step), midi, velocity: 0.85 }
    commit(placeNote(notes, note))
  }
  const tapCell = (step: number, midi: number) => {
    const hit = noteAt(notes, step, midi)
    if (hit) commit(removeNote(notes, hit.step, hit.midi))
    else place(step, midi)
    setCursor(Math.min(totalSteps - 1, step + length))
  }
  const dropAtCursor = (midi: number) => {
    place(cursor, midi)
    const next = Math.min(totalSteps - 1, cursor + length)
    setCursor(next)
    if (Math.floor(next / STEPS_PER_BAR) !== shownBar) setBar(Math.floor(next / STEPS_PER_BAR))
  }

  // Tab for the shown bar: each note on a string, following the hand along the neck.
  const tab = useMemo(() => {
    if (!strings.length) return []
    let hand = 1
    const out: { step: number; string: number; fret: number }[] = []
    for (const note of notes.filter((n) => n.step >= barStart && n.step < barStart + STEPS_PER_BAR)) {
      const placed = followNotes([note.midi], strings, hand)
      hand = placed.position
      const fretting = placed.frettings[0]
      if (fretting) out.push({ step: note.step - barStart, string: fretting.string, fret: fretting.fret })
    }
    return out
  }, [notes, strings, barStart])

  const playing = playStep !== undefined && playStep >= barStart && playStep < barStart + STEPS_PER_BAR ? playStep - barStart : undefined
  const cols = { gridTemplateColumns: `3rem repeat(${STEPS_PER_BAR}, minmax(0, 1fr))` }
  const label = part === 'bass' ? 'bass' : 'melody'

  return (
    <div className="mt-2 space-y-2" data-testid={`note-editor-${part}`}>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {section.bars > 1 && (
          <span role="group" aria-label="Bar" className="flex flex-wrap gap-1">
            {Array.from({ length: section.bars }, (_, i) => (
              <button key={i} type="button" aria-pressed={i === shownBar} aria-label={`Bar ${i + 1}`} onClick={() => { setBar(i); setCursor(i * STEPS_PER_BAR) }} className={`h-6 min-w-6 rounded-md px-1.5 font-mono ${i === shownBar ? 'bg-primary text-background' : 'bg-foreground/5 text-foreground/60'}`}>{i + 1}</button>
            ))}
          </span>
        )}
        <span role="group" aria-label="Note length" className="flex gap-1">
          {LENGTHS.map((option) => (
            <button key={option.steps} type="button" aria-pressed={length === option.steps} onClick={() => setLength(option.steps)} className={`rounded-md px-1.5 py-0.5 font-mono ${length === option.steps ? 'bg-secondary text-background' : 'bg-foreground/5 text-foreground/60'}`}>{option.label}</button>
          ))}
        </span>
        <button type="button" onClick={() => onEdit({ type: 'shift_notes', section: position, part, semitones: 12 }, `moved the ${label} in ${name}`)} className="rounded-md bg-foreground/5 px-1.5 py-0.5 text-foreground/70 hover:text-foreground">Octave up</button>
        <button type="button" onClick={() => onEdit({ type: 'shift_notes', section: position, part, semitones: -12 }, `moved the ${label} in ${name}`)} className="rounded-md bg-foreground/5 px-1.5 py-0.5 text-foreground/70 hover:text-foreground">Octave down</button>
        <span className="flex gap-1">
          <button type="button" aria-label="Show higher keys" onClick={() => setLowOverride(Math.min(108 - ROWS + 1, low + 12))} className="rounded-md bg-foreground/5 px-1.5 py-0.5 text-foreground/60">▲</button>
          <button type="button" aria-label="Show lower keys" onClick={() => setLowOverride(Math.max(12, low - 12))} className="rounded-md bg-foreground/5 px-1.5 py-0.5 text-foreground/60">▼</button>
        </span>
        {handWritten && (
          <button type="button" onClick={() => onEdit({ type: 'clear_notes', section: position, part }, `put the written ${label} back in ${name}`)} className="ml-auto rounded-full border border-foreground/15 px-2 py-0.5 font-bold text-foreground/60 hover:text-foreground">Back to the written {label}</button>
        )}
      </div>

      <div role="grid" aria-label={`${label} notes, bar ${shownBar + 1}`} className="overflow-x-auto rounded-xl border border-foreground/10 bg-surface/60 p-1">
        <div className="grid min-w-[30rem] gap-px" style={cols}>
          <span />
          {Array.from({ length: STEPS_PER_BAR }, (_, step) => (
            <button
              key={step}
              type="button"
              aria-label={`Put the marker on step ${step + 1}`}
              onClick={() => setCursor(barStart + step)}
              className={`h-3 text-[8px] leading-3 ${cursor === barStart + step ? 'text-secondary' : step % 4 === 0 ? 'text-foreground/40' : 'text-foreground/15'}`}
            >
              {cursor === barStart + step ? '▼' : step % 4 === 0 ? step / 4 + 1 : '·'}
            </button>
          ))}
          {rows.map((midi) => {
            const pc = ((midi % 12) + 12) % 12
            const isRoot = pc === song.root
            return [
              <span key={`l${midi}`} className={`pr-1 text-right font-mono text-[9px] leading-[14px] ${isRoot ? 'font-black text-primary' : scale.has(pc) ? 'text-foreground/60' : 'text-foreground/25'}`}>{noteName(midi)}</span>,
              ...Array.from({ length: STEPS_PER_BAR }, (_, step) => {
                const at = barStart + step
                const hit = noteAt(notes, at, midi)
                const start = hit?.step === at
                return (
                  <button
                    key={`${midi}-${step}`}
                    type="button"
                    role="gridcell"
                    aria-label={`${noteName(midi)}, step ${step + 1}${hit ? ' (note)' : ''}`}
                    aria-selected={Boolean(hit)}
                    onClick={() => tapCell(at, midi)}
                    className={`h-[14px] ${start ? 'rounded-l-sm bg-primary' : hit ? 'bg-primary/60' : playing === step ? 'bg-secondary/20' : scale.has(pc) ? (step % 4 === 0 ? 'bg-foreground/[0.08]' : 'bg-foreground/[0.05]') : 'bg-foreground/[0.02]'}`}
                  />
                )
              }),
            ]
          })}
        </div>
      </div>

      {strings.length > 0 && (
        <div aria-label={`Tab, bar ${shownBar + 1}`} className="overflow-x-auto rounded-xl border border-foreground/10 bg-background/60 p-1 font-mono text-[10px]" data-testid={`tab-${part}`}>
          <div className="grid min-w-[30rem]" style={cols}>
            {[...strings.keys()].reverse().map((string) => [
              <span key={`s${string}`} className="pr-1 text-right text-foreground/45">{NOTE_NAMES[strings[string] % 12]}</span>,
              ...Array.from({ length: STEPS_PER_BAR }, (_, step) => {
                const fret = tab.find((cell) => cell.step === step && cell.string === string)?.fret
                return <span key={`${string}-${step}`} className={`border-b border-foreground/15 text-center leading-4 ${fret !== undefined ? 'font-black text-foreground' : 'text-transparent'}`}>{fret ?? '-'}</span>
              }),
            ])}
          </div>
        </div>
      )}

      {strings.length > 0 ? (
        <div role="group" aria-label={`${instrument === 'bass' ? 'Bass' : 'Guitar'} neck: tap a fret to add that note at the marker`} className="overflow-x-auto rounded-xl border border-foreground/10 bg-background/60 p-1">
          <div className="grid min-w-[30rem] gap-px" style={{ gridTemplateColumns: `3rem repeat(${NECK_FRETS + 1}, minmax(0, 1fr))` }}>
            {[...strings.keys()].reverse().map((string) => [
              <span key={`n${string}`} className="pr-1 text-right font-mono text-[10px] leading-5 text-foreground/45">{NOTE_NAMES[strings[string] % 12]}</span>,
              ...Array.from({ length: NECK_FRETS + 1 }, (_, fret) => {
                const midi = strings[string] + fret
                const pc = midi % 12
                return (
                  <button
                    key={`${string}-${fret}`}
                    type="button"
                    aria-label={`String ${strings.length - string}, fret ${fret} (${noteName(midi)})`}
                    onClick={() => dropAtCursor(midi)}
                    className={`h-5 border-r border-foreground/20 text-[9px] ${fret === 0 ? 'bg-foreground/10' : 'bg-foreground/[0.03]'} ${pc === song.root ? 'text-primary' : scale.has(pc) ? 'text-foreground/55' : 'text-foreground/15'} hover:bg-primary/30`}
                  >
                    {scale.has(pc) ? NOTE_NAMES[pc] : '·'}
                  </button>
                )
              }),
            ])}
          </div>
        </div>
      ) : (
        <div role="group" aria-label="Keys: tap one to add that note at the marker" className="flex overflow-x-auto rounded-xl border border-foreground/10 bg-background/60 p-1">
          {Array.from({ length: ROWS }, (_, i) => low + i).map((midi) => {
            const black = NOTE_NAMES[midi % 12].includes('#')
            return (
              <button key={midi} type="button" aria-label={`Key ${noteName(midi)}`} onClick={() => dropAtCursor(midi)} className={`h-10 min-w-[1.4rem] flex-1 rounded-b-md border border-foreground/10 text-[8px] ${black ? 'bg-foreground/70 text-background' : 'bg-foreground/90 text-background'} hover:bg-primary`}>
                {midi % 12 === song.root ? '●' : ''}
              </button>
            )
          })}
        </div>
      )}

      <p className="text-[11px] text-foreground/45">
        Tap the grid to add or take away a note, or tap {strings.length ? 'a fret' : 'a key'} to drop it at the ▼ marker. {handWritten ? 'Written by hand: these notes stay put when the chords change.' : 'Your first tap writes the part out as notes you can change.'} Fret can do it too: “move the {label} in {name} up an octave”.
      </p>
    </div>
  )
}
