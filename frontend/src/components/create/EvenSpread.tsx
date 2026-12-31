import { VisualSelect } from '../ui/VisualSelect'
import { useState } from 'react'
import { DRUM_LABELS, DRUM_VOICES, type DrumVoice } from '../../beatmaker/genres'
import { euclidLine, NAMED_RHYTHMS } from '../../song/euclid'
import type { SongEdit } from '../../song/edit'
import type { Section } from '../../song/spec'

interface EvenSpreadProps {
  section: Section
  /** 1-based section number the edit targets. */
  position: number
  name: string
  onEdit: (edit: SongEdit, note: string) => void
}

const hitsIn = (line: string | undefined) => (line ? [...line.slice(0, 16)].filter((char) => char !== '.').length : 0)

/**
 * The Euclidean rhythm dial: pick a drum, turn "Hits" and the hits spread as evenly as possible across the bar.
 * "Shift" slides the pattern later. Every setting sounds deliberate, so it's a safe way to find new grooves.
 */
export function EvenSpread({ section, position, name, onEdit }: EvenSpreadProps) {
  const [voice, setVoice] = useState<DrumVoice>('kick')
  const [hits, setHits] = useState(() => hitsIn(section.drums.kick) || 4)
  const [rotate, setRotate] = useState(0)
  const [cycle, setCycle] = useState<8 | 16>(16)

  const apply = (next: { voice?: DrumVoice; hits?: number; rotate?: number; cycle?: 8 | 16 }) => {
    const settings = { voice, hits, rotate, cycle, ...next }
    setVoice(settings.voice); setHits(settings.hits); setRotate(settings.rotate); setCycle(settings.cycle)
    onEdit({ type: 'euclid', section: position, ...settings }, `spread the ${DRUM_LABELS[settings.voice].toLowerCase()} evenly in ${name.toLowerCase()}`)
  }
  const maxHits = cycle
  const preview = euclidLine(hits, rotate, cycle).slice(0, cycle)

  const stepper = (label: string, value: number, min: number, max: number, set: (value: number) => void) => (
    <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-foreground/55">
      {label}
      <button type="button" aria-label={`Less ${label.toLowerCase()}`} disabled={value <= min} onClick={() => set(value - 1)} className="ml-1 h-7 w-7 rounded-full bg-foreground/5 text-foreground hover:bg-foreground/10 disabled:opacity-30">−</button>
      <span className="w-6 text-center font-mono text-sm text-foreground" data-testid={`spread-${label.toLowerCase()}`}>{value}</span>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => set(value + 1)} className="h-7 w-7 rounded-full bg-foreground/5 text-foreground hover:bg-foreground/10 disabled:opacity-30">+</button>
    </div>
  )

  return (
    <div className="rounded-2xl border border-foreground/10 bg-background/40 p-3" data-testid="even-spread">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-xs font-black uppercase tracking-wider text-foreground">Even spread</h3>
        <p className="text-[11px] text-foreground/45">Pick a drum, turn the hits. They spread out evenly, so every setting grooves.</p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Drum
          <VisualSelect art="rhythm" value={voice} onChange={(event) => { const next = event.target.value as DrumVoice; setVoice(next); setHits(hitsIn(section.drums[next]) || 4); setRotate(0) }} className="ml-2 rounded-xl border border-foreground/10 bg-background px-2 py-1.5 text-sm normal-case tracking-normal text-foreground">
            {DRUM_VOICES.map((option) => <option key={option} value={option}>{DRUM_LABELS[option]}</option>)}
          </VisualSelect>
        </label>
        {stepper('Hits', hits, 0, maxHits, (value) => apply({ hits: value }))}
        {stepper('Shift', rotate, 0, cycle - 1, (value) => apply({ rotate: value }))}
        <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-foreground/55">
          Repeat
          {([16, 8] as const).map((value) => (
            <button key={value} type="button" aria-pressed={cycle === value} onClick={() => apply({ cycle: value, hits: Math.min(hits, value), rotate: Math.min(rotate, value - 1) })} className={`ml-1 rounded-full px-2.5 py-1 text-[11px] font-bold normal-case ${cycle === value ? 'bg-secondary text-background' : 'bg-foreground/5 text-foreground/70'}`}>
              {value === 16 ? 'once a bar' : 'twice a bar'}
            </button>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="mt-3 flex gap-1">
        {[...preview].map((char, index) => (
          <span key={index} className={`h-3 flex-1 rounded-sm ${char === '.' ? 'bg-foreground/10' : char === 'X' ? 'bg-primary' : 'bg-primary/60'}`} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {NAMED_RHYTHMS.map((rhythm) => (
          <button key={rhythm.id} type="button" title={rhythm.about} onClick={() => apply({ voice: rhythm.voice, hits: rhythm.hits, rotate: rhythm.rotate, cycle: rhythm.cycle })} className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/75 transition hover:border-primary hover:text-primary">
            {rhythm.name} <span className="text-foreground/40">· {DRUM_LABELS[rhythm.voice].toLowerCase()}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
