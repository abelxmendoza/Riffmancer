import { useEffect, useRef, useState } from 'react'
import { openRecorder } from '../../assistant/bus'
import { PracticeMetronome } from '../../audio/Metronome'
import { MicRecorder } from '../../audio/micRecorder'
import { VOCAL_TONE_PRESETS, VocalPlaybackChain, type VocalTonePreset } from '../../audio/VocalChain'
import { normalizeRecordedBlob } from '../../audio/wavEncoder'
import { formatTime } from '../../lib/format'
import { findVocalFxPreset, type VocalFxRecipe } from '../../practice/vocalFx'
import {
  addTake,
  analyzeStoredTake,
  getTakes,
  ingestTake,
  openProjectInStemLab,
  subscribeTakes,
  updateTakeSettings,
  type RecordedTake,
} from '../../takes/store'
import type { Project } from '../../types'
import { projectTransport } from '../../workstation/transport'
import type { VocalSongKey } from '../beatmaker/InstrumentTuner'
import { PauseIcon, PlayIcon } from '../Icons'
import { StatusBadge } from './StatusBadge'

interface TakeComparisonPanelProps {
  project?: Project
  currentTime?: number
  metronomeBpm?: number
  overdubTrigger?: number
  analyzeTrigger?: number
  songKey?: VocalSongKey
  genreId?: string
  onSeekProject?: (seconds: number) => void
}

/**
 * Practice Take Comparison, Synchronized Vocal Overdub, and Local Vocal Coach panel:
 * lets singers record vocal takes against the active song/loop with count-in,
 * analyze pitch/tone/delivery/phrasing locally, apply tailored non-destructive FX chains,
 * audition Take A vs Take B with latency trim, and promote the best take.
 */
export function TakeComparisonPanel({
  project,
  currentTime = 0,
  metronomeBpm = 120,
  overdubTrigger = 0,
  analyzeTrigger = 0,
  songKey,
  genreId,
  onSeekProject,
}: TakeComparisonPanelProps) {
  const [takes, setTakes] = useState<RecordedTake[]>(getTakes)
  const [slotA, setSlotA] = useState<string>('')
  const [slotB, setSlotB] = useState<string>('')
  const [playingSlot, setPlayingSlot] = useState<'A' | 'B' | null>(null)
  const [withBacking, setWithBacking] = useState(true)
  const [overdubbing, setOverdubbing] = useState(false)
  const [countingIn, setCountingIn] = useState(false)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [overdubError, setOverdubError] = useState<string>()

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const chainRef = useRef<VocalPlaybackChain | null>(null)
  const micRef = useRef<MicRecorder | null>(null)
  const startedAtRef = useRef<number>(0)
  const startOffsetRef = useRef<number>(0)
  const latencyTimerRef = useRef<number | null>(null)

  useEffect(() => subscribeTakes(() => setTakes(getTakes())), [])

  useEffect(() => {
    if (takes.length > 0 && !takes.some((item) => item.id === slotA)) {
      setSlotA(takes[0].id)
    }
    if (takes.length > 1 && !takes.some((item) => item.id === slotB)) {
      setSlotB(takes[1].id)
    }
  }, [takes, slotA, slotB])

  useEffect(() => () => {
    if (latencyTimerRef.current !== null) window.clearTimeout(latencyTimerRef.current)
    micRef.current?.dispose()
    chainRef.current?.dispose()
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
    }
  }, [])

  const takeA = takes.find((item) => item.id === slotA)
  const takeB = takes.find((item) => item.id === slotB)

  const resolveTakeRecipe = (take: RecordedTake): VocalFxRecipe =>
    take.vocalFx ?? findVocalFxPreset(take.vocalTone ?? 'clean')

  const stopAudition = () => {
    if (latencyTimerRef.current !== null) {
      window.clearTimeout(latencyTimerRef.current)
      latencyTimerRef.current = null
    }
    audioRef.current?.pause()
    if (withBacking && project) {
      projectTransport.stop()
    }
    setPlayingSlot(null)
  }

  useEffect(() => {
    const activeTake = playingSlot === 'A' ? takeA : playingSlot === 'B' ? takeB : undefined
    if (playingSlot && !activeTake) stopAudition()
  }, [playingSlot, takeA?.id, takeB?.id])

  useEffect(() => () => {
    stopAudition()
    micRef.current?.dispose()
    micRef.current = null
    setCountingIn(false)
    setOverdubbing(false)
  }, [project?.id])

  const audition = (slot: 'A' | 'B', take?: RecordedTake) => {
    if (!take?.url) return
    if (playingSlot === slot) {
      stopAudition()
      return
    }
    stopAudition()

    if (!audioRef.current) {
      const el = new Audio()
      el.addEventListener('ended', () => {
        setPlayingSlot(null)
        if (withBacking && project) projectTransport.stop()
      })
      audioRef.current = el
    }
    const recipe = resolveTakeRecipe(take)
    if (!chainRef.current) chainRef.current = new VocalPlaybackChain()
    chainRef.current.attach(audioRef.current, recipe)
    chainRef.current.resume()

    const offsetMs = take.latencyOffsetMs ?? 0
    audioRef.current.pause()
    audioRef.current.src = take.url
    audioRef.current.currentTime = offsetMs < 0 ? Math.min(take.durationSeconds, Math.abs(offsetMs) / 1000) : 0
    setPlayingSlot(slot)

    if (withBacking && project) {
      const targetStart = take.startOffsetSeconds ?? 0
      onSeekProject?.(targetStart)
      projectTransport.play('project')
    }

    const startTakePlayback = () => {
      void audioRef.current?.play().catch(() => setPlayingSlot(null))
    }

    if (offsetMs > 0) {
      latencyTimerRef.current = window.setTimeout(startTakePlayback, offsetMs)
    } else {
      startTakePlayback()
    }
  }

  const handleAnalyze = async (take: RecordedTake) => {
    setOverdubError(undefined)
    setAnalyzingId(take.id)
    try {
      await analyzeStoredTake(take.id, { songKey, genreId })
    } catch (reason) {
      setOverdubError(reason instanceof Error ? reason.message : 'Could not analyze vocal take.')
    } finally {
      setAnalyzingId(null)
    }
  }

  const applyRecipe = (take: RecordedTake, recipe: VocalFxRecipe, slot: 'A' | 'B') => {
    updateTakeSettings(take.id, { vocalFx: recipe })
    if (playingSlot === slot) chainRef.current?.setRecipe(recipe)
  }

  const toggleOverdub = async () => {
    setOverdubError(undefined)
    if (overdubbing) {
      try {
        projectTransport.stop()
        const rawBlob = await micRef.current?.stop()
        setOverdubbing(false)
        if (!rawBlob || rawBlob.size === 0) {
          setOverdubError('Vocal overdub was empty. Check microphone input and try again.')
          return
        }
        const elapsed = (Date.now() - startedAtRef.current) / 1000
        const normalized = await normalizeRecordedBlob(rawBlob)
        const saved = addTake({
          blob: normalized.blob,
          extension: normalized.extension,
          mimeType: normalized.mimeType,
          durationSeconds: normalized.durationSeconds ?? elapsed,
          source: 'mic',
          name: project ? `${project.title} · Vocal Overdub` : undefined,
          projectId: project?.id,
          startOffsetSeconds: startOffsetRef.current,
          latencyOffsetMs: 0,
          vocalTone: 'clean',
        })
        setSlotA(saved.id)
      } catch (reason) {
        setOverdubbing(false)
        setOverdubError(reason instanceof Error ? reason.message : 'Could not finish vocal overdub.')
      }
      return
    }

    try {
      stopAudition()
      const recorder = micRef.current ?? new MicRecorder()
      micRef.current = recorder
      const countInBars = projectTransport.getSnapshot().countInBars
      if (countInBars > 0) {
        setCountingIn(true)
        const metro = new PracticeMetronome()
        await metro.playCountIn(countInBars, metronomeBpm)
        metro.dispose()
        setCountingIn(false)
      }
      startOffsetRef.current = currentTime
      await recorder.start()
      startedAtRef.current = Date.now()
      setOverdubbing(true)
      if (project) {
        onSeekProject?.(currentTime)
        // The overdub flow already played its audible count-in above. Temporarily
        // bypass the global transport count-in so recording and backing start once.
        projectTransport.setCountInBars(0)
        try {
          await projectTransport.play('project')
        } finally {
          projectTransport.setCountInBars(countInBars)
        }
      }
    } catch (reason) {
      setCountingIn(false)
      setOverdubbing(false)
      setOverdubError(reason instanceof Error ? reason.message : 'Could not start vocal overdub.')
    }
  }

  useEffect(() => {
    if (overdubTrigger > 0 && !overdubbing && !countingIn) {
      void toggleOverdub()
    }
  }, [overdubTrigger])

  useEffect(() => {
    if (analyzeTrigger > 0 && takeA && !analyzingId) {
      void handleAnalyze(takeA)
    }
  }, [analyzeTrigger])

  return (
    <section aria-label="Take comparison" className="rounded-2xl border border-foreground/10 bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-black text-foreground">Takes, vocal coach &amp; overdub</h3>
          <StatusBadge status="ready-locally" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={countingIn}
            onClick={() => void toggleOverdub()}
            aria-pressed={overdubbing}
            className={`rounded-full px-3 py-1 text-[11px] font-black uppercase tracking-wider transition ${
              overdubbing
                ? 'bg-red-500 text-white hover:bg-red-400'
                : 'bg-primary text-background hover:bg-secondary'
            }`}
          >
            {countingIn ? 'Count-in…' : overdubbing ? '■ Stop overdub' : '● Record vocal overdub'}
          </button>
          <button
            type="button"
            onClick={openRecorder}
            className="rounded-full border border-foreground/15 px-3 py-1 text-[11px] font-bold text-foreground/70 transition hover:border-primary hover:text-primary"
          >
            Recorder dock
          </button>
        </div>
      </div>

      {project && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-foreground/10 bg-background/50 px-3 py-2 text-[11px] text-foreground/60">
          <span>Use headphones when singing along so backing audio does not bleed into your vocal take.</span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-foreground/80">
            <input
              type="checkbox"
              checked={withBacking}
              onChange={(event) => setWithBacking(event.target.checked)}
              className="accent-primary"
            />
            Audition with backing
          </label>
        </div>
      )}

      {overdubError && (
        <p role="alert" className="mt-2.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {overdubError}
        </p>
      )}

      {takes.length === 0 ? (
        <p className="mt-2.5 text-xs leading-5 text-foreground/55">
          No takes recorded yet. Hit <strong className="text-foreground">Record vocal overdub</strong> to sing over the active track/loop, then run <strong className="text-foreground">Analyze vocals</strong> for local pitch, tone, delivery, and tailored FX recommendations.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {([['A', takeA, slotA, setSlotA], ['B', takeB, slotB, setSlotB]] as const).map(([label, take, selectedId, setSelected]) => {
              const takeProject = take && 'project' in take.ingest ? take.ingest.project : undefined
              const activeRecipe = take ? resolveTakeRecipe(take) : undefined
              const activeTone: VocalTonePreset = take?.vocalTone ?? 'clean'
              const latencyMs = take?.latencyOffsetMs ?? 0
              const isAnalyzing = Boolean(take && analyzingId === take.id)
              return (
                <div key={label} className="rounded-xl border border-foreground/10 bg-background/60 p-3">
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-primary/15 px-2 py-0.5 font-mono text-xs font-black text-primary">Take {label}</span>
                    <select
                      aria-label={`Select Take ${label}`}
                      value={selectedId}
                      onChange={(event) => setSelected(event.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-foreground/15 bg-surface px-2 py-1 text-xs text-foreground"
                    >
                      <option value="">Choose a take…</option>
                      {takes.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({formatTime(item.durationSeconds)})
                        </option>
                      ))}
                    </select>
                  </div>

                  {take && (
                    <div className="mt-2.5 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Vocal playback tone Take ${label}`}>
                        {VOCAL_TONE_PRESETS.map((tone) => {
                          const selected = activeRecipe?.id === tone.id || (!take.vocalFx && activeTone === tone.id)
                          return (
                            <button
                              key={tone.id}
                              type="button"
                              aria-pressed={selected}
                              title={tone.description}
                              onClick={() => {
                                updateTakeSettings(take.id, { vocalTone: tone.id as VocalTonePreset })
                                if (playingSlot === label) chainRef.current?.setRecipe(tone)
                              }}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                                selected
                                  ? 'bg-primary text-background'
                                  : 'border border-foreground/15 text-foreground/60 hover:text-foreground'
                              }`}
                            >
                              {tone.label}
                            </button>
                          )
                        })}
                        {activeRecipe && !VOCAL_TONE_PRESETS.some((p) => p.id === activeRecipe.id) && (
                          <span className="rounded-full border border-secondary/40 bg-secondary/15 px-2 py-0.5 text-[10px] font-bold text-secondary">
                            FX: {activeRecipe.label}
                          </span>
                        )}
                      </div>

                      <label className="flex items-center gap-2 text-[10px] text-foreground/55">
                        <span className="w-16 shrink-0">Sync trim</span>
                        <input
                          aria-label={`Sync trim Take ${label}`}
                          type="range"
                          min={-200}
                          max={200}
                          step={10}
                          value={latencyMs}
                          onChange={(event) => updateTakeSettings(take.id, { latencyOffsetMs: Number(event.target.value) })}
                          className="flex-1 accent-primary"
                        />
                        <span className="w-12 text-right font-mono text-[10px] font-bold text-foreground/80">
                          {latencyMs > 0 ? `+${latencyMs}` : latencyMs}ms
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => audition(label, take)}
                          aria-label={playingSlot === label ? `Pause Take ${label}` : `Play Take ${label}`}
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                            playingSlot === label
                              ? 'bg-primary text-background'
                              : 'border border-foreground/15 text-foreground/80 hover:border-primary hover:text-primary'
                          }`}
                        >
                          {playingSlot === label ? <PauseIcon className="h-3 w-3" /> : <PlayIcon className="h-3 w-3" />}
                          {playingSlot === label ? 'Stop' : `Audition ${label}`}
                        </button>
                        <button
                          type="button"
                          disabled={isAnalyzing}
                          aria-label={`Analyze Take ${label} vocals`}
                          onClick={() => void handleAnalyze(take)}
                          className="rounded-full border border-secondary/40 bg-secondary/10 px-2.5 py-1 text-[11px] font-bold text-secondary transition hover:bg-secondary hover:text-background disabled:opacity-50"
                        >
                          {isAnalyzing ? 'Analyzing…' : take.vocalReport ? 'Re-analyze' : 'Analyze vocals'}
                        </button>
                        {!takeProject ? (
                          <button
                            type="button"
                            onClick={() => void ingestTake(take.id)}
                            className="rounded-full border border-primary/40 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary hover:text-background"
                          >
                            Promote
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openProjectInStemLab(takeProject.id)}
                            className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold text-background"
                          >
                            Open →
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Local Vocal Coach Report for Take A (or Take B if only B was analyzed) */}
          {(() => {
            const coachedSlot: 'A' | 'B' | null = takeA?.vocalReport ? 'A' : takeB?.vocalReport ? 'B' : null
            const coachedTake = coachedSlot === 'A' ? takeA : coachedSlot === 'B' ? takeB : undefined
            const report = coachedTake?.vocalReport
            if (!coachedTake || !coachedSlot || !report) return null
            const activeId = resolveTakeRecipe(coachedTake).id
            return (
              <div aria-label="Vocal coach report" className="rounded-2xl border border-primary/25 bg-background/75 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-primary">
                    Local Vocal Coach · Take {coachedSlot} ({coachedTake.name})
                  </p>
                  <StatusBadge status="ready-locally" detail="Computed locally via browser DSP — no audio uploaded" />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-xl border border-foreground/10 bg-surface p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">Pitch</p>
                    <p className="mt-0.5 font-mono text-xs font-bold text-foreground">
                      {report.pitch.lowNote && report.pitch.highNote ? `${report.pitch.lowNote}–${report.pitch.highNote}` : 'Unpitched'}
                    </p>
                    <p className="font-mono text-[10px] text-foreground/55">
                      {report.pitch.voicedFrames > 0
                        ? `${report.pitch.meanCentsOffset > 0 ? '+' : ''}${report.pitch.meanCentsOffset}¢ avg${report.pitch.inKeyPercent !== null ? ` · ${report.pitch.inKeyPercent}% in key` : ''}`
                        : report.pitch.registerLabel}
                    </p>
                  </div>

                  <div className="rounded-xl border border-foreground/10 bg-surface p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">Tone</p>
                    <p className="mt-0.5 text-xs font-bold text-foreground">{report.tone.profile}</p>
                    <p className="font-mono text-[10px] text-foreground/55">
                      Mud {Math.round(report.tone.mudRatio * 100)}% · Sib {Math.round(report.tone.sibilanceRatio * 100)}%
                    </p>
                  </div>

                  <div className="rounded-xl border border-foreground/10 bg-surface p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">Delivery</p>
                    <p className="mt-0.5 text-xs font-bold text-foreground">{report.delivery.profile}</p>
                    <p className="font-mono text-[10px] text-foreground/55">
                      Avg {report.delivery.averageDb} dB · Dyn {report.delivery.dynamicRangeDb} dB
                    </p>
                  </div>

                  <div className="rounded-xl border border-foreground/10 bg-surface p-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">Phrasing</p>
                    <p className="mt-0.5 font-mono text-xs font-bold text-foreground">
                      {report.phrasing.phraseCount} phrase{report.phrasing.phraseCount === 1 ? '' : 's'}
                    </p>
                    <p className="font-mono text-[10px] text-foreground/55">
                      Avg {report.phrasing.averagePhraseSeconds}s · Max {report.phrasing.longestPhraseSeconds}s
                    </p>
                  </div>
                </div>

                {report.coachingTips.length > 0 && (
                  <ul className="mt-3 space-y-1 text-xs leading-5 text-foreground/75">
                    {report.coachingTips.map((tip) => (
                      <li key={tip} className="flex gap-2">
                        <span className="text-primary">•</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 border-t border-foreground/10 pt-3">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-foreground/50">
                    Recommended non-destructive FX chains (click to apply on playback)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {report.recommendedFx.map((fx) => {
                      const applied = activeId === fx.id
                      return (
                        <div key={fx.id} className="flex flex-col justify-between rounded-xl border border-foreground/10 bg-surface p-2.5">
                          <div>
                            <p className="text-xs font-black text-foreground">{fx.label}</p>
                            <p className="mt-0.5 text-[11px] leading-4 text-foreground/55">{fx.description}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => applyRecipe(coachedTake, fx, coachedSlot)}
                            className={`mt-2 w-fit rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                              applied
                                ? 'bg-secondary text-background'
                                : 'bg-primary text-background hover:bg-secondary'
                            }`}
                          >
                            {applied ? 'Applied ✓' : 'Apply FX'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )
          })()}
        </div>
      )}
    </section>
  )
}
