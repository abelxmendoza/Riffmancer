import { formatTime } from '../../lib/format'
import { clampBpm, clampPitch, clampSpeed, MAX_PITCH, MAX_SPEED, MIN_PITCH, MIN_SPEED } from '../../practice/store'
import type { PracticeProjectState } from '../../practice/types'
import { StatusBadge } from './StatusBadge'

interface PracticeControlsBarProps {
  currentTime: number
  durationSeconds: number
  state: PracticeProjectState
  onSetLoopA: () => void
  onSetLoopB: () => void
  onToggleLoop: () => void
  onClearLoop: () => void
  onSpeedChange: (rate: number) => void
  onPitchChange: (semitones: number) => void
  onToggleMetronome: () => void
  onMetronomeBpmChange: (bpm: number) => void
}

const SPEED_PRESETS = [0.75, 0.85, 1.0]

export function PracticeControlsBar({
  currentTime,
  durationSeconds,
  state,
  onSetLoopA,
  onSetLoopB,
  onToggleLoop,
  onClearLoop,
  onSpeedChange,
  onPitchChange,
  onToggleMetronome,
  onMetronomeBpmChange,
}: PracticeControlsBarProps) {
  return (
    <section aria-label="Practice controls" className="rounded-3xl border border-foreground/10 bg-surface p-5">
      <div className="grid gap-4 lg:grid-cols-3">
        {/* A/B Loop controls */}
        <div className="rounded-2xl border border-foreground/10 bg-background/60 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary">A/B Loop</p>
            <span className="font-mono text-[11px] text-foreground/60">
              {state.loop ? `${formatTime(state.loop.startSeconds)} → ${formatTime(state.loop.endSeconds)}` : `Now: ${formatTime(currentTime)}`}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onSetLoopA}
              disabled={durationSeconds <= 0}
              className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/80 hover:border-primary hover:text-primary disabled:opacity-40"
            >
              Set A
            </button>
            <button
              type="button"
              onClick={onSetLoopB}
              disabled={durationSeconds <= 0}
              className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/80 hover:border-primary hover:text-primary disabled:opacity-40"
            >
              Set B
            </button>
            <button
              type="button"
              onClick={onToggleLoop}
              disabled={!state.loop}
              aria-pressed={Boolean(state.loop?.enabled)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition disabled:opacity-40 ${
                state.loop?.enabled
                  ? 'border-primary bg-primary text-background'
                  : 'border-foreground/15 text-foreground/70 hover:text-foreground'
              }`}
            >
              {state.loop?.enabled ? 'Looping' : 'Loop off'}
            </button>
            {state.loop && (
              <button
                type="button"
                onClick={onClearLoop}
                className="rounded-full px-2.5 py-1 text-xs font-bold text-foreground/45 hover:text-red-300"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Speed & Pitch controls */}
        <div className="rounded-2xl border border-foreground/10 bg-background/60 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Speed &amp; Pitch</p>
            {state.pitchSemitones !== 0 && <StatusBadge status="experimental" detail="Linked speed/pitch · experimental" />}
          </div>
          <p className="mt-1 text-[10px] text-foreground/45"><span>Linked speed/pitch · experimental</span>. Pitch changes also affect effective playback speed.</p>
          <div className="mt-2 space-y-2">
            <div className="flex items-center gap-2">
              <label htmlFor="practice-speed" className="w-12 text-[11px] font-bold text-foreground/60">Speed</label>
              <input
                id="practice-speed"
                aria-label="Practice speed"
                type="range"
                min={MIN_SPEED}
                max={MAX_SPEED}
                step={0.05}
                value={state.playbackRate}
                onChange={(event) => onSpeedChange(clampSpeed(Number(event.target.value)))}
                className="flex-1 accent-primary"
              />
              <span className="w-12 text-right font-mono text-xs font-bold text-foreground">
                {Math.round(state.playbackRate * 100)}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SPEED_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={Math.abs(state.playbackRate - preset) < 0.01}
                  onClick={() => onSpeedChange(preset)}
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
                    Math.abs(state.playbackRate - preset) < 0.01
                      ? 'bg-primary text-background'
                      : 'border border-foreground/15 text-foreground/65 hover:text-foreground'
                  }`}
                >
                  {preset}×
                </button>
              ))}
              <span className="mx-1 h-4 w-px bg-foreground/10" />
              <label htmlFor="practice-pitch" className="text-[11px] font-bold text-foreground/60">Pitch</label>
              <button
                type="button"
                aria-label="Lower pitch 1 semitone"
                onClick={() => onPitchChange(clampPitch(state.pitchSemitones - 1))}
                disabled={state.pitchSemitones <= MIN_PITCH}
                className="rounded-md border border-foreground/15 px-1.5 py-0.5 text-xs font-bold text-foreground/75 disabled:opacity-30"
              >
                −
              </button>
              <span id="practice-pitch" className="min-w-[36px] text-center font-mono text-xs font-bold text-foreground">
                {state.pitchSemitones > 0 ? `+${state.pitchSemitones}` : state.pitchSemitones} st
              </span>
              <button
                type="button"
                aria-label="Raise pitch 1 semitone"
                onClick={() => onPitchChange(clampPitch(state.pitchSemitones + 1))}
                disabled={state.pitchSemitones >= MAX_PITCH}
                className="rounded-md border border-foreground/15 px-1.5 py-0.5 text-xs font-bold text-foreground/75 disabled:opacity-30"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {/* Metronome */}
        <div className="rounded-2xl border border-foreground/10 bg-background/60 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Metronome</p>
            <StatusBadge status="ready-locally" />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleMetronome}
              aria-pressed={state.metronomeEnabled}
              className={`rounded-full px-3.5 py-1.5 text-xs font-black uppercase tracking-wider transition ${
                state.metronomeEnabled
                  ? 'bg-primary text-background'
                  : 'border border-foreground/15 text-foreground/75 hover:border-primary hover:text-primary'
              }`}
            >
              {state.metronomeEnabled ? 'Click On' : 'Click Off'}
            </button>
            <label className="flex items-center gap-1.5 text-xs text-foreground/60">
              <span>BPM</span>
              <input
                aria-label="Metronome BPM"
                type="number"
                min={40}
                max={240}
                value={state.metronomeBpm}
                onChange={(event) => onMetronomeBpmChange(clampBpm(Number(event.target.value)))}
                className="w-16 rounded-lg border border-foreground/15 bg-surface px-2 py-1 font-mono text-xs font-bold text-foreground"
              />
            </label>
          </div>
        </div>
      </div>
    </section>
  )
}
