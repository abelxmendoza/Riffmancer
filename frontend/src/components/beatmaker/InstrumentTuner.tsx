import { useEffect, useMemo, useRef, useState } from 'react'
import { MicTuner, type MicTunerUpdate } from '../../audio/MicTuner'
import type { TuningDefinition } from '../../beatmaker/fretboard'
import { inScale, NOTE_NAMES, SCALE_LABELS, type ScaleName } from '../../beatmaker/theory'
import { pitchForFrequency, targetsForTuning, type DetectedPitch } from '../../beatmaker/tuner'
import { StatusBadge } from '../workstation/StatusBadge'

export interface MicTunerLike {
  readonly isListening: boolean
  start(onUpdate: (update: MicTunerUpdate) => void): Promise<void>
  stop(): Promise<void>
}

export type TunerMode = 'instrument' | 'vocal'

export interface VocalSongKey {
  root: number
  scale: ScaleName
}

interface InstrumentTunerProps {
  tuning: TuningDefinition
  createTuner?: () => MicTunerLike
  mode?: TunerMode
  onModeChange?: (mode: TunerMode) => void
  allowVocalMode?: boolean
  songKey?: VocalSongKey
}

function formatCents(cents: number): string {
  const rounded = Math.round(cents)
  if (rounded === 0) return '0¢'
  return rounded > 0 ? `+${rounded}¢` : `${rounded}¢`
}

const MIN_VOCAL_HZ = 75
const MAX_VOCAL_HZ = 1150

export function InstrumentTuner({
  tuning,
  createTuner = () => new MicTuner(),
  mode: controlledMode,
  onModeChange,
  allowVocalMode = false,
  songKey,
}: InstrumentTunerProps) {
  const [internalMode, setInternalMode] = useState<TunerMode>(controlledMode ?? 'instrument')
  const mode = controlledMode ?? internalMode
  const setMode = (next: TunerMode) => {
    setInternalMode(next)
    onModeChange?.(next)
  }

  const targets = useMemo(() => targetsForTuning(tuning), [tuning])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [listening, setListening] = useState(false)
  const [rawPitch, setRawPitch] = useState<DetectedPitch | null>(null)
  const [error, setError] = useState<string>()
  const tunerRef = useRef<MicTunerLike | null>(null)
  const createTunerRef = useRef(createTuner)
  createTunerRef.current = createTuner

  // Keep fixed-string target aligned when tuning changes without restarting the mic.
  useEffect(() => {
    setSelectedIndex((current) => (current !== null && current >= targets.length ? null : current))
  }, [targets.length])

  useEffect(() => () => {
    void tunerRef.current?.stop()
    tunerRef.current = null
  }, [])

  const selectedTarget = mode === 'instrument' && selectedIndex !== null ? targets[selectedIndex] ?? null : null

  const displayedPitch = useMemo(() => {
    if (!rawPitch) return null
    if (mode === 'vocal') {
      if (rawPitch.frequency < MIN_VOCAL_HZ || rawPitch.frequency > MAX_VOCAL_HZ) return null
      return rawPitch
    }
    if (!selectedTarget) return rawPitch
    return pitchForFrequency(rawPitch.frequency, selectedTarget.midi) ?? rawPitch
  }, [rawPitch, selectedTarget, mode])

  const inTune = Boolean(displayedPitch && Math.abs(displayedPitch.cents) <= (mode === 'vocal' ? 12 : 5))
  const inSongKey = useMemo(() => {
    if (mode !== 'vocal' || !displayedPitch || !songKey) return null
    return inScale(displayedPitch.midi, songKey.root, songKey.scale)
  }, [mode, displayedPitch, songKey])

  const clampedCents = displayedPitch ? Math.max(-50, Math.min(50, displayedPitch.cents)) : 0
  const needlePercent = 50 + clampedCents

  const toggle = async () => {
    setError(undefined)
    if (listening) {
      await tunerRef.current?.stop()
      setListening(false)
      setRawPitch(null)
      return
    }
    const tuner = tunerRef.current ?? createTunerRef.current()
    tunerRef.current = tuner
    try {
      await tuner.start((update) => {
        if (update.status === 'pitch') {
          setRawPitch(update.pitch)
        } else if (update.status === 'no-signal') {
          setRawPitch(null)
        } else if (update.status === 'error') {
          setListening(false)
          setRawPitch(null)
          setError(update.error.message || 'Microphone tuner stopped due to an audio error.')
        }
      })
      setListening(true)
    } catch (reason) {
      setListening(false)
      setRawPitch(null)
      setError(reason instanceof Error ? reason.message : 'Could not start the microphone tuner.')
    }
  }

  return (
    <section aria-label="Mic Tuner" className="rounded-2xl border border-foreground/10 bg-background/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-black uppercase tracking-[0.2em] text-primary">
              {mode === 'vocal' ? 'Vocal Pitch Guide' : 'Mic Tuner'}
            </h3>
            <StatusBadge status="ready-locally" detail="Local microphone pitch detection (A4 = 440 Hz)" />
          </div>
          <p className="mt-1 text-xs text-foreground/60">
            {mode === 'vocal' ? (
              songKey
                ? <>Vocal range (75–1150 Hz) · Key: <strong className="text-foreground">{NOTE_NAMES[songKey.root]} {SCALE_LABELS[songKey.scale]}</strong></>
                : <>Vocal chromatic range (75–1150 Hz) · A4 = 440 Hz</>
            ) : (
              <>Active tuning: <strong className="text-foreground">{tuning.name}</strong> · A4 = 440 Hz</>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allowVocalMode && (
            <div className="inline-flex rounded-full border border-foreground/15 bg-surface p-0.5" role="group" aria-label="Tuner mode">
              <button
                type="button"
                aria-pressed={mode === 'instrument'}
                onClick={() => setMode('instrument')}
                className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                  mode === 'instrument' ? 'bg-primary text-background' : 'text-foreground/60 hover:text-foreground'
                }`}
              >
                Strings
              </button>
              <button
                type="button"
                aria-pressed={mode === 'vocal'}
                onClick={() => setMode('vocal')}
                className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                  mode === 'vocal' ? 'bg-primary text-background' : 'text-foreground/60 hover:text-foreground'
                }`}
              >
                Vocal
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => void toggle()}
            aria-pressed={listening}
            className={`rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wider transition ${
              listening
                ? 'bg-red-500 text-white hover:bg-red-400'
                : 'bg-primary text-background hover:bg-secondary'
            }`}
          >
            {listening ? 'Stop tuner' : 'Start tuner'}
          </button>
        </div>
      </div>

      {mode === 'instrument' && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Target string">
          <button
            type="button"
            aria-pressed={selectedIndex === null}
            onClick={() => setSelectedIndex(null)}
            className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
              selectedIndex === null
                ? 'bg-primary text-background'
                : 'border border-foreground/15 text-foreground/65 hover:text-foreground'
            }`}
          >
            Auto
          </button>
          {targets.map((target, index) => (
            <button
              key={`${target.stringIndex}-${target.note}`}
              type="button"
              aria-pressed={selectedIndex === index}
              onClick={() => setSelectedIndex(index)}
              className={`rounded-full px-3 py-1 font-mono text-[11px] font-bold transition ${
                selectedIndex === index
                  ? 'bg-primary text-background'
                  : 'border border-foreground/15 text-foreground/70 hover:border-primary hover:text-foreground'
              }`}
            >
              {target.label} ({target.note})
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 rounded-xl border border-foreground/10 bg-surface p-3.5" aria-live="polite">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-2xl font-black text-foreground">
              {displayedPitch ? displayedPitch.note : listening ? 'Listening…' : 'Idle'}
            </span>
            {displayedPitch && (
              <span className="font-mono text-xs text-foreground/55">
                {displayedPitch.frequency.toFixed(1)} Hz
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {displayedPitch && (
              <span className={`font-mono text-sm font-bold ${inTune ? 'text-primary' : 'text-foreground/80'}`}>
                {formatCents(displayedPitch.cents)}
              </span>
            )}
            {inTune && (
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-primary">
                In tune
              </span>
            )}
            {inSongKey !== null && (
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                inSongKey
                  ? 'bg-secondary/20 text-secondary'
                  : 'bg-amber-400/15 text-amber-200'
              }`}>
                {inSongKey ? 'In key' : 'Outside key'}
              </span>
            )}
            {!displayedPitch && listening && (
              <span className="text-xs text-foreground/45">
                {mode === 'vocal' ? 'Sing a steady vowel note…' : 'Pluck a single string cleanly…'}
              </span>
            )}
          </div>
        </div>

        <div className="relative mt-3 h-2.5 overflow-hidden rounded-full bg-background">
          <div aria-hidden className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-primary/50" />
          {displayedPitch && (
            <div
              aria-hidden
              className={`absolute top-0 h-full w-2.5 -translate-x-1/2 rounded-full transition-all duration-75 motion-reduce:transition-none ${
                inTune ? 'bg-primary shadow-[0_0_12px_rgba(163,230,53,0.7)]' : 'bg-secondary'
              }`}
              style={{ left: `${needlePercent}%` }}
            />
          )}
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-foreground/35">
          <span>-50¢ flat</span>
          <span>0¢</span>
          <span>+50¢ sharp</span>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </p>
      )}

      <p className="mt-2.5 text-[11px] text-foreground/40">
        Microphone audio stays in your browser and is never recorded or uploaded. Use headphones or mute speakers for lower latency and cleaner pitch tracking.
      </p>
    </section>
  )
}
