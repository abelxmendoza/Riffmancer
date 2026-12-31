import { OptionArt } from '../ui/OptionArt'
import { suggestVocalPresets } from '../../studio/presetPick'
import { VisualSelect } from '../ui/VisualSelect'
import { GENRES } from '../../beatmaker/genres'
import { DRIVE_LABELS, DRIVE_TYPES, type DriveType } from '../../audio/drive'
import { allVocalPresets, DELAY_LABELS, getVocalPreset, MASTER_PRESETS, VOCAL_PRESETS, type DelayTime, type MasterChain, type VocalChain } from '../../studio/presets'
import type { StudioProject, Track } from '../../studio/project'
import type { VocalMatch } from '../../studio/analysis/vocalMatch'
import { Panel, Slider, Toggle } from '../beatmaker/Slider'
import { MatchPanel } from './MatchPanel'
import { LineFxPanel } from './LineFxPanel'
import { useState } from 'react'
import { macroValue, MACROS, setMacro } from '../../studio/macros'
import { TUNE_STYLE, tuneLabel, type TuneAmount } from '../../studio/tune/tune'

const genreName = (id: string) => (id === 'mine' ? 'Your presets' : id === 'utility' ? 'Any genre' : GENRES.find((genre) => genre.id === id)?.name ?? id)
const GROUPS = [...GENRES.map((genre) => genre.id), 'utility'].filter((id) => VOCAL_PRESETS.some((preset) => preset.genre === id))

const db = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`
const pct = (value: number) => `${Math.round(value * 100)}%`
const hz = (value: number) => (value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`)

export function PresetSelect({ value, onChange, label = 'Vocal preset' }: { value: string; onChange: (id: string) => void; label?: string }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">{label}</span>
      <VisualSelect art="vocal" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground focus:border-primary focus:outline-none">
        {value === 'custom' && <option value="custom">Custom (edited)</option>}
        {[...GROUPS, ...(allVocalPresets().some((preset) => preset.genre === 'mine') ? ['mine'] : [])].map((group) => (
          <optgroup key={group} label={genreName(group)}>
            {allVocalPresets().filter((preset) => preset.genre === group).map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </optgroup>
        ))}
      </VisualSelect>
    </label>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-foreground/10 bg-background/40 p-3">
      <h3 className="mb-2 text-[10px] font-black uppercase tracking-[0.2em] text-secondary">{title}</h3>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

/** The selected vocal track's effects chain. */
/** Pitch correction for a vocal track: Off, Subtle, Natural or Hard. */
export function TunePicker({ track, onTune, tuning }: { track: Track; onTune: (amount: TuneAmount | undefined) => void; tuning?: boolean }) {
  const current = track.tune?.amount
  const options: [TuneAmount | undefined, string][] = [[undefined, 'Off'], ...(Object.keys(TUNE_STYLE) as TuneAmount[]).map((amount): [TuneAmount, string] => [amount, TUNE_STYLE[amount].label])]
  return (
    <div className="rounded-2xl border border-foreground/10 bg-background/40 p-3" data-testid="tune-picker">
      <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-secondary">Pitch correction</h3>
      <div className="mt-2 grid grid-cols-4 gap-1" role="radiogroup" aria-label="Pitch correction">
        {options.map(([amount, label]) => (
          <button key={label} type="button" role="radio" aria-checked={current === amount} disabled={tuning} onClick={() => onTune(amount)}
            className={`rounded-xl px-2 py-1.5 text-xs font-bold transition ${current === amount ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/65 hover:text-foreground'} disabled:opacity-50`}>
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-5 text-foreground/55">
        {tuning ? 'Tuning your takes…' : track.tune ? `${tuneLabel(track.tune)}. ${TUNE_STYLE[track.tune.amount].about}` : 'Pulls off notes toward the song\'s key. Your original takes are kept.'}
      </p>
    </div>
  )
}

export function FxPanel({ track, genre = 'post-punk', onPreset, onChange, matching = false, onMatching, onMatchSave, matchAudio, onTune, tuning }: {
  track: Track
  genre?: string
  /** Turns pitch correction on, changes it, or turns it off (undefined). */
  onTune?: (amount: TuneAmount | undefined) => void
  tuning?: boolean
  onPreset: (id: string) => void
  onChange: (changes: Partial<VocalChain>) => void
  matching?: boolean
  onMatching?: (open: boolean) => void
  onMatchSave?: (name: string, match: VocalMatch) => void
  /** Audio from Add audio to copy the vocal sound from. */
  matchAudio?: { audio: Blob; label: string }
}) {
  const [all, setAll] = useState(false)
  const [lines, setLines] = useState(false)
  const chain = track.chain
  if (!chain) {
    return (
      <Panel title={`${track.name} · effects`}>
        <p className="text-sm text-foreground/55">Instrumental tracks play exactly as imported. Use the fader and pan, or the master bus, to fit them with your vocals.</p>
      </Panel>
    )
  }
  const preset = track.presetId === 'custom' ? undefined : getVocalPreset(track.presetId)
  return (
    <Panel title={`${track.name} · vocal chain`}>
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-3">
          <PresetSelect value={track.presetId} onChange={onPreset} />
          <div className="space-y-1.5" aria-label="Suggested vocal alternatives">
            <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Try an alternative</p>
            {suggestVocalPresets(genre, track.role, track.presetId).map((choice) =>
              <button key={choice.id} type="button" onClick={() => onPreset(choice.id)} className="flex w-full items-center gap-2 rounded-xl border border-foreground/10 p-2 text-left hover:border-primary/60">
                <OptionArt kind="vocal" name={choice.name} />
                <span className="min-w-0"><span className="block text-xs font-bold">{choice.name}</span><span className="block text-[11px] leading-4 text-foreground/60">{choice.description}</span></span>
              </button>)}
            <p className="text-[11px] text-foreground/50">Ask Fret to recommend a sound or pick presets for your tracks.</p>
          </div>
          {preset && (
            <div className="rounded-2xl border border-primary/25 bg-primary/5 p-3 text-sm leading-6">
              <p className="text-foreground/80">{preset.description}</p>
              <p className="mt-2 text-xs text-primary/90"><strong>Tip:</strong> {preset.tip}</p>
            </div>
          )}
          {!preset && <p className="text-xs text-foreground/45">You've tweaked this chain. Pick a preset to start over.</p>}
          {onTune && <TunePicker track={track} onTune={onTune} tuning={tuning} />}
          {onMatching && onMatchSave && (matching
            ? <MatchPanel initialAudio={matchAudio} onClose={() => onMatching(false)} onSave={(name, match) => { onMatchSave(name, match); onMatching(false) }} />
            : <button type="button" onClick={() => onMatching(true)} className="w-full rounded-2xl border border-dashed border-secondary/50 px-3 py-2 text-left text-xs font-bold text-secondary hover:border-secondary hover:bg-secondary/10">🎯 Copy the vocal sound from a song you like</button>)}
          {lines
            ? <LineFxPanel onClose={() => setLines(false)} onApplyChain={(chain) => onChange(chain)} />
            : <button type="button" onClick={() => setLines(true)} className="w-full rounded-2xl border border-dashed border-secondary/50 px-3 py-2 text-left text-xs font-bold text-secondary hover:border-secondary hover:bg-secondary/10">✂️ Split a song into lines, copy each line's sound</button>}
        </div>
        <div className="space-y-4">
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2" data-testid="vocal-macros">
          {MACROS.map((macro) => (
            <label key={macro.id} className="block">
              <span className="flex items-baseline justify-between"><span className="text-sm font-black text-foreground">{macro.label}</span><span className="font-mono text-xs text-foreground/50">{Math.round(macroValue(chain, macro.id) * 100)}%</span></span>
              <input type="range" min={0} max={1} step={0.01} value={macroValue(chain, macro.id)} aria-label={macro.label} onChange={(event) => onChange(setMacro(chain, macro.id, Number(event.target.value)))} className="mt-2 w-full accent-[var(--color-primary)]" />
              <span className="mt-0.5 flex justify-between text-[11px] text-foreground/45"><span>{macro.low}</span><span>{macro.high}</span></span>
            </label>
          ))}
        </div>
        <button type="button" onClick={() => setAll((value) => !value)} aria-expanded={all} className="text-xs font-bold text-foreground/60 underline underline-offset-4 hover:text-foreground">{all ? 'Hide all controls' : 'All controls (EQ, compressor, delay…)'}</button>
        {all && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Group title="Clean up">
            <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Noise gate</span><Toggle on={chain.gate} label={chain.gate ? 'On' : 'Off'} onClick={() => onChange({ gate: !chain.gate })} title="Silences the mic between phrases" /></div>
            {chain.gate && <Slider label="Gate threshold" value={chain.gateThreshold} min={-80} max={-20} step={1} display={db(chain.gateThreshold)} onChange={(gateThreshold) => onChange({ gateThreshold })} />}
            <Slider label="Low cut" value={chain.lowCut} min={20} max={600} step={5} display={hz(chain.lowCut)} onChange={(lowCut) => onChange({ lowCut })} hint="Removes rumble, plosives and mic-stand thumps" />
            <Slider label="High cut" value={chain.highCut} min={2000} max={20000} step={100} display={chain.highCut >= 20000 ? 'Open' : hz(chain.highCut)} onChange={(highCut) => onChange({ highCut })} hint="Lower it for lo-fi or telephone sounds" />
          </Group>
          <Group title="Tone">
            <Slider label="Body (low)" value={chain.low} min={-12} max={12} step={0.5} display={db(chain.low)} onChange={(low) => onChange({ low })} />
            <Slider label="Presence (mid)" value={chain.mid} min={-12} max={12} step={0.5} display={db(chain.mid)} onChange={(mid) => onChange({ mid })} />
            <Slider label="Mid focus" value={chain.midFreq} min={300} max={5000} step={50} display={hz(chain.midFreq)} onChange={(midFreq) => onChange({ midFreq })} />
            <Slider label="Air (high)" value={chain.high} min={-12} max={12} step={0.5} display={db(chain.high)} onChange={(high) => onChange({ high })} />
          </Group>
          <Group title="Dynamics">
            <Slider label="Compress from" value={chain.compThreshold} min={-50} max={0} step={1} display={db(chain.compThreshold)} onChange={(compThreshold) => onChange({ compThreshold })} hint="Lower = more even, more upfront" />
            <Slider label="Ratio" value={chain.compRatio} min={1} max={20} step={0.5} display={`${chain.compRatio.toFixed(1)}:1`} onChange={(compRatio) => onChange({ compRatio })} />
            <Slider label="De-esser" value={chain.deess} min={0} max={1} display={pct(chain.deess)} onChange={(deess) => onChange({ deess })} hint="Tames harsh S and T sounds" />
          </Group>
          <Group title="Grit">
            <Slider label="Drive" value={chain.drive} min={0} max={1} display={pct(chain.drive)} onChange={(drive) => onChange({ drive, driveMix: chain.driveMix || 0.3 })} />
            <Slider label="Drive blend" value={chain.driveMix} min={0} max={1} display={pct(chain.driveMix)} onChange={(driveMix) => onChange({ driveMix })} />
            <label className="block">
              <span className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Distortion type</span>
              <VisualSelect art="mix" value={chain.driveType ?? 'distortion'} onChange={(event) => onChange({ driveType: event.target.value as DriveType, drive: chain.drive || 0.3, driveMix: chain.driveMix || 0.3 })} className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground" aria-label="Distortion type">
                {DRIVE_TYPES.map((type) => <option key={type} value={type}>{DRIVE_LABELS[type]}</option>)}
              </VisualSelect>
            </label>
            <Slider label="Octave up" value={chain.octaveUp ?? 0} min={0} max={1} display={pct(chain.octaveUp ?? 0)} onChange={(octaveUp) => onChange({ octaveUp })} hint="Blends a higher octave with your lead" />
            <Slider label="Octave down" value={chain.octaveDown} min={0} max={1} display={pct(chain.octaveDown)} onChange={(octaveDown) => onChange({ octaveDown })} hint="Adds weight to screams and growls" />
          </Group>
          <Group title="Width">
            <Slider label="Doubler" value={chain.doubler} min={0} max={1} display={pct(chain.doubler)} onChange={(doubler) => onChange({ doubler })} hint="Fakes a second take panned wide" />
            <Slider label="Chorus" value={chain.chorus} min={0} max={1} display={pct(chain.chorus)} onChange={(chorus) => onChange({ chorus })} />
            <Slider label="Output" value={chain.output} min={-24} max={12} step={0.5} display={db(chain.output)} onChange={(output) => onChange({ output })} />
          </Group>
          <Group title="Space">
            <label className="block">
              <span className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-foreground/55">Delay <Toggle on={chain.pingPong} label="Ping-pong" onClick={() => onChange({ pingPong: !chain.pingPong })} /></span>
              <VisualSelect art="mix" value={chain.delayTime} onChange={(event) => onChange({ delayTime: event.target.value as DelayTime })} className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground" aria-label="Delay time">
                {(Object.keys(DELAY_LABELS) as DelayTime[]).map((time) => <option key={time} value={time}>{DELAY_LABELS[time]}</option>)}
              </VisualSelect>
            </label>
            <Slider label="Delay mix" value={chain.delayMix} min={0} max={1} display={pct(chain.delayMix)} onChange={(delayMix) => onChange({ delayMix })} />
            <Slider label="Delay repeats" value={chain.delayFeedback} min={0} max={0.85} display={pct(chain.delayFeedback)} onChange={(delayFeedback) => onChange({ delayFeedback })} />
            <Slider label="Reverb mix" value={chain.reverbMix} min={0} max={1} display={pct(chain.reverbMix)} onChange={(reverbMix) => onChange({ reverbMix })} />
            <Slider label="Reverb size" value={chain.reverbDecay} min={0.3} max={8} step={0.1} display={`${chain.reverbDecay.toFixed(1)} s`} onChange={(reverbDecay) => onChange({ reverbDecay })} />
          </Group>
        </div>}
        </div>
      </div>
    </Panel>
  )
}

/** Master bus controls. */
export function MasterPanel({ project, onPreset, onChange, onVolume }: { project: StudioProject; onPreset: (id: string) => void; onChange: (changes: Partial<MasterChain>) => void; onVolume: (db: number) => void }) {
  const master = project.master
  return (
    <Panel title="Master bus">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block">
          <span className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Master preset</span>
          <VisualSelect art="mix" value={project.masterPresetId} onChange={(event) => onPreset(event.target.value)} className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground" aria-label="Master preset">
            {project.masterPresetId === 'custom' && <option value="custom">Custom (edited)</option>}
            {MASTER_PRESETS.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </VisualSelect>
        </label>
        <Slider label="Glue" value={master.glueThreshold} min={-40} max={0} step={1} display={db(master.glueThreshold)} onChange={(glueThreshold) => onChange({ glueThreshold })} hint="Bus compressor threshold: lower glues the mix together" />
        <Slider label="Low end" value={master.low} min={-6} max={6} step={0.5} display={db(master.low)} onChange={(low) => onChange({ low })} />
        <Slider label="Top end" value={master.high} min={-6} max={6} step={0.5} display={db(master.high)} onChange={(high) => onChange({ high })} />
        <Slider label="Loudness" value={master.drive} min={0} max={12} step={0.5} display={db(master.drive)} onChange={(drive) => onChange({ drive })} hint="Pushes the mix into the limiter" />
        <Slider label="Ceiling" value={master.ceiling} min={-6} max={-0.1} step={0.1} display={`${master.ceiling.toFixed(1)} dBFS`} onChange={(ceiling) => onChange({ ceiling })} />
        <Slider label="Master volume" value={project.masterVolume} min={-24} max={6} step={0.5} display={db(project.masterVolume)} onChange={onVolume} />
      </div>
    </Panel>
  )
}
