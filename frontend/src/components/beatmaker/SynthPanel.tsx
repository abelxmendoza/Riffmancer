import { useMemo, useState } from 'react'
import { openAssistant } from '../../assistant/bus'
import type { SynthPart } from '../../beatmaker/engine/types'
import type { SynthPatch, SynthWave } from '../../beatmaker/genres'
import { cyclePreset, filterPresets, findPresetByName, type PresetFilterTag } from '../../beatmaker/presets/catalog'
import { Slider } from './Slider'

const WAVES: { value: SynthWave; label: string }[] = [
  { value: 'sawtooth', label: 'Saw (buzzy)' },
  { value: 'fatsawtooth', label: 'Fat saw (huge)' },
  { value: 'square', label: 'Square (hollow)' },
  { value: 'fatsquare', label: 'Fat square' },
  { value: 'triangle', label: 'Triangle (soft)' },
  { value: 'fattriangle', label: 'Fat triangle' },
  { value: 'sine', label: 'Sine (pure / sub)' },
]

const PART_LABELS: Record<SynthPart, string> = { lead: 'Synth (your melody)', chords: 'Chords', bass: 'Bass' }

const FILTER_TABS: ReadonlyArray<{ id: PresetFilterTag; label: string }> = [
  { id: 'part', label: 'For this part' },
  { id: 'all', label: 'All' },
  { id: 'dark', label: 'Dark' },
  { id: 'bright', label: 'Bright' },
  { id: 'heavy', label: 'Heavy' },
  { id: 'spacious', label: 'Spacious' },
  { id: 'clean', label: 'Clean' },
]

interface SynthPanelProps {
  part: SynthPart
  patches: Record<SynthPart, SynthPatch>
  onPart: (part: SynthPart) => void
  onChange: (part: SynthPart, patch: SynthPatch) => void
  onUndo?: (part: SynthPart) => void
  canUndo?: boolean
}

const seconds = (value: number) => (value < 1 ? `${Math.round(value * 1000)} ms` : `${value.toFixed(1)} s`)
const percent = (value: number) => `${Math.round(value * 100)}%`

export function SynthPanel({ part, patches, onPart, onChange, onUndo, canUndo = false }: SynthPanelProps) {
  const [filter, setFilter] = useState<PresetFilterTag>('part')
  const [search, setSearch] = useState('')
  const current = patches[part]
  const filtered = useMemo(() => filterPresets(part, filter, search), [part, filter, search])
  const currentDescriptor = findPresetByName(current.name.replace(/ \(edited\)$/, ''))
  const set = (changes: Partial<SynthPatch>) => onChange(part, { ...current, ...changes })
  // Cutoff uses a logarithmic slider so the musical range gets most of the travel.
  const cutoffPosition = Math.log2(current.cutoff / 80) / Math.log2(16000 / 80)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Sound to edit">
          {(Object.keys(PART_LABELS) as SynthPart[]).map((key) => (
            <button key={key} type="button" role="tab" aria-selected={key === part} onClick={() => onPart(key)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${key === part ? 'bg-primary text-background' : 'bg-foreground/5 text-foreground/60 hover:text-foreground'}`}>
              {PART_LABELS[key]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {canUndo && onUndo && (
            <button
              type="button"
              onClick={() => onUndo(part)}
              className="rounded-full border border-foreground/15 px-3 py-1 text-[11px] font-bold text-foreground/70 hover:border-primary hover:text-primary"
            >
              Undo preset
            </button>
          )}
          <button
            type="button"
            onClick={() => openAssistant(`Recommend a ${part} preset`)}
            className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-background"
          >
            Ask Fret for a sound
          </button>
        </div>
      </div>

      {/* Filterable smart preset bar */}
      <div className="mt-4 rounded-2xl border border-foreground/10 bg-background/50 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter presets by vibe">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                  filter === tab.id
                    ? 'bg-primary text-background'
                    : 'border border-foreground/10 text-foreground/60 hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous preset"
              onClick={() => onChange(part, cyclePreset(current.name, part, -1).patch)}
              className="grid h-7 w-7 place-items-center rounded-full border border-foreground/15 text-xs font-bold text-foreground/75 hover:border-primary hover:text-primary"
            >
              ‹
            </button>
            <button
              type="button"
              aria-label="Next preset"
              onClick={() => onChange(part, cyclePreset(current.name, part, 1).patch)}
              className="grid h-7 w-7 place-items-center rounded-full border border-foreground/15 text-xs font-bold text-foreground/75 hover:border-primary hover:text-primary"
            >
              ›
            </button>
          </div>
        </div>

        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">
            Preset ({filtered.length})
            <select
              aria-label="Preset"
              className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm normal-case tracking-normal text-foreground"
              value={filtered.some((preset) => preset.name === current.name) ? current.name : ''}
              onChange={(event) => {
                const preset = filtered.find((candidate) => candidate.name === event.target.value)
                if (preset) onChange(part, preset.patch)
              }}
            >
              {!filtered.some((preset) => preset.name === current.name) && <option value="">{current.name}</option>}
              {filtered.map((preset) => <option key={preset.name} value={preset.name}>{preset.name} — {preset.summary}</option>)}
            </select>
          </label>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">
            Filter by vibe or name
            <input
              type="search"
              aria-label="Search presets"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="e.g. dark, chorus, reese, warm…"
              className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm normal-case tracking-normal text-foreground placeholder:text-foreground/35"
            />
          </label>
        </div>

        {currentDescriptor && (
          <p className="mt-2 text-[11px] text-foreground/50">
            Active sound: <strong className="text-foreground/80">{current.name}</strong> · {currentDescriptor.summary}
          </p>
        )}
      </div>

      <div className="mt-4">
        <label className="block max-w-xs text-[11px] font-bold uppercase tracking-wider text-foreground/55">
          Waveform
          <select className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm normal-case tracking-normal text-foreground" value={current.wave} onChange={(event) => set({ wave: event.target.value as SynthWave, name: `${current.name.replace(/ \(edited\)$/, '')} (edited)` })}>
            {WAVES.map((wave) => <option key={wave.value} value={wave.value}>{wave.label}</option>)}
          </select>
        </label>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-3 md:grid-cols-4">
        {(() => {
          const edit = (changes: Partial<SynthPatch>) => set({ ...changes, name: `${current.name.replace(/ \(edited\)$/, '')} (edited)` })
          return (
            <>
              <Slider label="Brightness" hint="Filter cutoff" value={cutoffPosition} min={0} max={1} display={`${Math.round(current.cutoff)} Hz`} onChange={(value) => edit({ cutoff: 80 * 2 ** (value * Math.log2(16000 / 80)) })} />
              <Slider label="Resonance" hint="Filter peak, makes it squelchy" value={current.resonance} min={0.5} max={15} step={0.1} display={current.resonance.toFixed(1)} onChange={(value) => edit({ resonance: value })} />
              <Slider label="Pluck" hint="How far the filter opens at the start of each note" value={current.filterEnv} min={0} max={5} step={0.1} display={current.filterEnv.toFixed(1)} onChange={(value) => edit({ filterEnv: value })} />
              <Slider label="Pluck speed" value={current.filterDecay} min={0.02} max={1.5} display={seconds(current.filterDecay)} onChange={(value) => edit({ filterDecay: value })} />
              <Slider label="Fade in" hint="Attack" value={current.attack} min={0.001} max={2} step={0.001} display={seconds(current.attack)} onChange={(value) => edit({ attack: value })} />
              <Slider label="Decay" value={current.decay} min={0.02} max={2} display={seconds(current.decay)} onChange={(value) => edit({ decay: value })} />
              <Slider label="Sustain" hint="Level while a key is held" value={current.sustain} min={0} max={1} display={percent(current.sustain)} onChange={(value) => edit({ sustain: value })} />
              <Slider label="Release" hint="Tail after letting go" value={current.release} min={0.02} max={3} display={seconds(current.release)} onChange={(value) => edit({ release: value })} />
              <Slider label="Drive" hint="Distortion: 0 clean, high is metal" value={current.drive} min={0} max={1} display={percent(current.drive)} onChange={(value) => edit({ drive: value })} />
              <Slider label="Chorus" hint="Shimmer and width (post punk!)" value={current.chorus} min={0} max={1} display={percent(current.chorus)} onChange={(value) => edit({ chorus: value })} />
              <Slider label="Echo" hint="Delay" value={current.delay} min={0} max={1} display={percent(current.delay)} onChange={(value) => edit({ delay: value })} />
              <Slider label="Space" hint="Reverb" value={current.reverb} min={0} max={1} display={percent(current.reverb)} onChange={(value) => edit({ reverb: value })} />
              <Slider label="Thickness" hint="Detune between stacked oscillators (fat waves only)" value={current.spread} min={0} max={60} step={1} display={`${current.spread}¢`} onChange={(value) => edit({ spread: value })} />
              <Slider label="Glide" hint="Slide between notes" value={current.glide} min={0} max={0.3} step={0.005} display={seconds(current.glide)} onChange={(value) => edit({ glide: value })} />
              <Slider label="Octave" value={current.octave} min={-2} max={2} step={1} display={current.octave > 0 ? `+${current.octave}` : String(current.octave)} onChange={(value) => edit({ octave: value })} />
              <Slider label="Volume" value={current.volume} min={-30} max={0} step={0.5} display={`${current.volume.toFixed(1)} dB`} onChange={(value) => edit({ volume: value })} />
            </>
          )
        })()}
      </div>
    </div>
  )
}
