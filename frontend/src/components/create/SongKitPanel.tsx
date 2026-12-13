import { useEffect, useRef, useState } from 'react'
import type { KitPiece } from '../../song/kit'
import { KIT_DIALS, KIT_PATTERNS, KIT_PATTERN_USE, type KitDials, type SongSpec } from '../../song/spec'
import { SECTION_LABEL } from '../ui/PlayButton'

const DIAL_LABELS: Record<keyof KitDials, { name: string; hint: string }> = {
  fills: { name: 'Fills', hint: 'How often the drums fill, and how busy pattern D gets' },
  octaves: { name: 'Octave jumps', hint: 'How often the hook and the guitar leap an octave' },
  rests: { name: 'Rests', hint: 'How much space: higher leaves more gaps' },
  accents: { name: 'Accents', hint: 'How much the loudness of notes varies' },
}

/** The song kit's controls: rewrite one piece, turn the four dials, send it to BandLab. */
export function SongKitPanel({ song, busy, onPiece, onDials, onBandlab, exporting }: {
  song: SongSpec
  busy: boolean
  exporting: string | undefined
  onPiece: (piece: KitPiece) => void
  onDials: (dials: Partial<KitDials>) => void
  onBandlab: () => void
}) {
  const kit = song.songKit!
  const [dials, setDials] = useState(kit.dials)
  useEffect(() => setDials(kit.dials), [kit.dials])
  // Arrow keys move a dial in small steps: wait until they stop before rewriting the kit.
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(dials)
  latest.current = dials
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const commitNow = (key: keyof KitDials) => {
    window.clearTimeout(timer.current)
    if (latest.current[key] !== kit.dials[key]) onDials({ [key]: latest.current[key] })
  }
  const commitSoon = (key: keyof KitDials) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => commitNow(key), 450)
  }
  const pieces: [KitPiece, string][] = [['hook', '🎸 New hook'], ['answer', '🎶 New guitar answer'], ['drums', '🥁 New drum patterns']]

  return (
    <section aria-label="Song kit" className="rounded-3xl border border-foreground/10 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={SECTION_LABEL}>🧰 Song kit</h3>
        <button type="button" onClick={onBandlab} disabled={Boolean(exporting)} className="btn-primary btn-sm">{exporting ?? '📦 Send to BandLab'}</button>
      </div>
      <p className="mt-1 text-xs text-foreground/55">
        {song.lines?.bass ? `Bass hook: ${song.lines.bass.notes.length} notes over 2 bars` : 'Bass hook replaced by a written line'} · {song.lines?.lead ? `guitar answer: ${song.lines.lead.notes.length} notes` : 'no guitar answer'} · drum patterns {KIT_PATTERNS.map((name) => `${name} ${KIT_PATTERN_USE[name]}`).join(', ')}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {pieces.map(([piece, label]) => (
          <button key={piece} type="button" disabled={busy} onClick={() => onPiece(piece)} className="btn-outline btn-sm">{label}</button>
        ))}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {KIT_DIALS.map((key) => (
          <label key={key} className="block text-xs text-foreground/70" title={DIAL_LABELS[key].hint}>
            <span className="flex justify-between"><span className="font-bold">{DIAL_LABELS[key].name}</span><span>{dials[key]}</span></span>
            <input
              type="range" min={0} max={100} step={5} value={dials[key]} aria-label={DIAL_LABELS[key].name} disabled={busy}
              onChange={(event) => setDials((current) => ({ ...current, [key]: Number(event.target.value) }))}
              onPointerUp={() => commitNow(key)} onKeyUp={() => commitSoon(key)} onBlur={() => commitNow(key)}
              className="mt-1 w-full accent-[var(--color-primary)]"
            />
          </label>
        ))}
      </div>
    </section>
  )
}
