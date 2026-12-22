import { useEffect, useState } from 'react'
import { openRecorder } from '../../assistant/bus'
import { formatTime } from '../../lib/format'
import { projectTransport, type TransportSnapshot } from '../../workstation/transport'
import type { CountInBars } from '../../workstation/types'
import { PauseIcon, PlayIcon } from '../Icons'

interface GlobalTransportProps {
  onLoopChange?: (enabled: boolean) => void
  onCountInChange?: (bars: CountInBars) => void
  hasProject: boolean
}

export function GlobalTransport({ onLoopChange, onCountInChange, hasProject }: GlobalTransportProps) {
  const [snapshot, setSnapshot] = useState<TransportSnapshot>(() => projectTransport.getSnapshot())

  useEffect(() => projectTransport.subscribe(setSnapshot), [])

  const positionText = snapshot.activeSource === 'project'
    ? `${formatTime(snapshot.positionSeconds)} / ${formatTime(snapshot.durationSeconds)}`
    : `Bar ${snapshot.bar + 1} · step ${snapshot.step + 1}`

  const handleToggleLoop = () => {
    const next = !snapshot.loopEnabled
    projectTransport.setLoopEnabled(next)
    onLoopChange?.(next)
  }

  const handleCycleCountIn = () => {
    const next: CountInBars = snapshot.countInBars === 0 ? 1 : snapshot.countInBars === 1 ? 2 : 0
    projectTransport.setCountInBars(next)
    onCountInChange?.(next)
  }

  return (
    <section
      aria-label="Global transport"
      className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-foreground/15 bg-surface/95 px-3.5 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.3)]"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => projectTransport.togglePlay()}
          aria-label={snapshot.playing ? 'Pause transport' : 'Play transport'}
          aria-pressed={snapshot.playing}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-background transition hover:bg-secondary"
        >
          {snapshot.playing ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="ml-0.5 h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => projectTransport.stop()}
          aria-label="Stop transport"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-foreground/15 bg-background/70 text-xs font-black text-foreground/75 transition hover:border-primary hover:text-primary"
        >
          ■
        </button>
      </div>

      {hasProject && (
        <div
          className="inline-flex rounded-full border border-foreground/15 bg-background/70 p-0.5"
          role="group"
          aria-label="Transport audio source"
        >
          {(['band', 'project'] as const).map((source) => (
            <button
              key={source}
              type="button"
              aria-pressed={snapshot.activeSource === source}
              onClick={() => projectTransport.setActiveSource(source)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                snapshot.activeSource === source
                  ? 'bg-primary text-background'
                  : 'text-foreground/55 hover:text-foreground'
              }`}
            >
              {source === 'band' ? 'Band' : 'Song'}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-w-[120px] flex-col rounded-xl border border-foreground/10 bg-background/60 px-3 py-1">
        <span className="text-[9px] font-bold uppercase tracking-wider text-foreground/40">Position</span>
        <span className="font-mono text-xs font-bold tabular-nums text-foreground">{positionText}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleToggleLoop}
          aria-pressed={snapshot.loopEnabled}
          aria-label="Toggle loop"
          className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
            snapshot.loopEnabled
              ? 'border-primary/50 bg-primary/15 text-primary'
              : 'border-foreground/15 text-foreground/60 hover:text-foreground'
          }`}
        >
          Loop {snapshot.loopEnabled ? 'On' : 'Off'}
        </button>

        <div className="rounded-full border border-foreground/10 bg-background/60 px-3 py-1.5 font-mono text-xs font-semibold text-foreground/80">
          {snapshot.tempo} BPM
        </div>

        <div className="rounded-full border border-foreground/10 bg-background/60 px-3 py-1.5 text-xs font-semibold text-foreground/80">
          {snapshot.keyLabel}
        </div>

        <button
          type="button"
          onClick={handleCycleCountIn}
          aria-label={`Count-in: ${snapshot.countInBars === 0 ? 'off' : `${snapshot.countInBars} bars`}`}
          className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
            snapshot.countInBars > 0
              ? 'border-secondary/50 bg-secondary/15 text-secondary'
              : 'border-foreground/15 text-foreground/60 hover:text-foreground'
          }`}
        >
          Count-in: {snapshot.countInBars === 0 ? 'Off' : `${snapshot.countInBars} bar${snapshot.countInBars > 1 ? 's' : ''}`}
        </button>
      </div>

      <button
        type="button"
        onClick={openRecorder}
        aria-label={snapshot.recording ? 'Open active recording in Recorder dock' : 'Open Recorder dock to record'}
        className={`ml-auto inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-black uppercase tracking-wider transition ${
          snapshot.recording
            ? 'border-red-500/60 bg-red-500 text-white'
            : 'border-red-500/35 bg-red-500/10 text-red-300 hover:bg-red-500 hover:text-white'
        }`}
      >
        <span className={`h-2 w-2 rounded-full ${snapshot.recording ? 'animate-pulse bg-white motion-reduce:animate-none' : 'bg-red-400'}`} />
        {snapshot.recording ? 'Recording' : 'Record'}
      </button>

      <span className="sr-only" aria-live="polite">
        {snapshot.playing ? `Playing ${snapshot.activeSource} at ${snapshot.tempo} BPM` : 'Transport stopped'}
      </span>
    </section>
  )
}
