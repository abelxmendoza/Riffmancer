import { useEffect, useState } from 'react'
import { formatTime } from '../../lib/format'
import { exportPracticeJson } from '../../practice/store'
import type { LoopRegion, PracticeMarker, PracticeProjectState } from '../../practice/types'
import { getAnalysis, runAnalysis } from '../../services/api'
import type { AnalysisJob, Project } from '../../types'
import { StatusBadge } from './StatusBadge'

interface SongMapPanelProps {
  project: Project
  currentTime: number
  practiceState: PracticeProjectState
  onSeek: (seconds: number) => void
  onSelectLoop: (loop: LoopRegion) => void
  onAddMarker: (timeSeconds: number, label?: string) => void
  onRemoveMarker: (id: string) => void
  onSyncBpm: (bpm: number) => void
  onKeyDetected?: (root: string, mode: 'major' | 'minor') => void
}

export function SongMapPanel({
  project,
  currentTime,
  practiceState,
  onSeek,
  onSelectLoop,
  onAddMarker,
  onRemoveMarker,
  onSyncBpm,
  onKeyDetected,
}: SongMapPanelProps) {
  const [job, setJob] = useState<AnalysisJob | null>(null)
  const [loading, setLoading] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState<string>()
  const [markerLabel, setMarkerLabel] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(undefined)
    setJob(null)
    getAnalysis(project.id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted || (result && result.project_id !== project.id)) return
        setJob(result)
        if (result?.result?.harmony.status === 'completed' && result.result.harmony.root && result.result.harmony.mode) {
          onKeyDetected?.(result.result.harmony.root, result.result.harmony.mode)
        }
      })
      .catch(() => { if (!controller.signal.aborted) setJob(null) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [project.id])

  useEffect(() => {
    if (job?.status !== 'queued' && job?.status !== 'running') return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void getAnalysis(project.id, controller.signal).then((next) => {
        if (controller.signal.aborted || !next || next.project_id !== project.id) return
        setJob(next)
        if (next.result?.tempo.status === 'completed' && next.result.tempo.bpm) onSyncBpm(next.result.tempo.bpm)
        if (next.result?.harmony.status === 'completed' && next.result.harmony.root && next.result.harmony.mode) {
          onKeyDetected?.(next.result.harmony.root, next.result.harmony.mode)
        }
      }).catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not check analysis progress.')
      })
    }, 800)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [job?.status, project.id])

  const handleAnalyze = async () => {
    setAnalyzing(true)
    setError(undefined)
    try {
      const result = await runAnalysis(project.id)
      if (result.project_id === project.id) setJob(result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Local analysis failed.')
    } finally {
      setAnalyzing(false)
    }
  }

  const analysis = job?.result ?? null
  const analysisActive = job?.status === 'queued' || job?.status === 'running'

  const handleDownloadPractice = () => {
    const blob = new Blob([exportPracticeJson(practiceState)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${project.title}-practice.json`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section aria-label="Song map" className="rounded-3xl border border-foreground/10 bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Song map</p>
            <StatusBadge status={analyzing || analysisActive ? 'processing-locally' : 'ready-locally'} />
          </div>
          <h2 className="mt-1 text-lg font-black text-foreground">Tempo, key, sections, chords, and practice markers</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={analyzing || analysisActive || loading}
            onClick={() => void handleAnalyze()}
            className="rounded-full bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary disabled:opacity-50"
          >
            {analyzing || analysisActive ? 'Analyzing locally…' : analysis ? 'Re-analyze song' : 'Analyze tempo, key & chords'}
          </button>
          <button
            type="button"
            onClick={handleDownloadPractice}
            className="rounded-full border border-foreground/15 px-3 py-2 text-xs font-bold text-foreground/70 transition hover:border-primary hover:text-primary"
          >
            Export markers JSON
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          {error}
        </p>
      )}

      {job && (analysisActive || job.status === 'failed' || job.status === 'interrupted') && (
        <p className="mt-3 rounded-xl border border-foreground/10 bg-background/50 px-4 py-2.5 text-xs text-foreground/65" aria-live="polite">
          {job.stage}{job.error_message ? ` — ${job.error_message}` : ''}
        </p>
      )}

      {analysis && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-foreground/10 bg-background/60 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">Detected tempo</p>
              {analysis.tempo.status === 'completed' && analysis.tempo.bpm ? (
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="font-mono text-xl font-black text-primary">
                    {analysis.tempo.bpm} BPM{' '}
                    <span className="text-xs font-semibold text-foreground/50">
                      ({Math.round(analysis.tempo.confidence * 100)}% conf)
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => onSyncBpm(analysis.tempo.bpm!)}
                    className="rounded-full border border-primary/40 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary hover:text-background"
                  >
                    Sync click
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-xs text-foreground/55">{analysis.tempo.error_message ?? 'Tempo not detected.'}</p>
              )}
            </div>

            <div className="rounded-2xl border border-foreground/10 bg-background/60 p-3.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/45">Detected key</p>
              {analysis.harmony.status === 'completed' && analysis.harmony.key ? (
                <p className="mt-1 font-display text-xl font-black text-foreground">
                  {analysis.harmony.key}{' '}
                  <span className="font-mono text-xs font-semibold text-foreground/50">
                    ({Math.round(analysis.harmony.confidence * 100)}% conf)
                  </span>
                </p>
              ) : (
                <p className="mt-1 text-xs text-foreground/55">{analysis.harmony.error_message ?? 'Key not detected.'}</p>
              )}
            </div>
          </div>

          {analysis.sections.status === 'completed' && analysis.sections.sections.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-foreground/45">
                Sections <span className="font-normal normal-case text-foreground/35">(click to jump or loop)</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {analysis.sections.sections.map((section) => {
                  const active = currentTime >= section.start_seconds && currentTime < section.end_seconds
                  return (
                    <div
                      key={section.id}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs transition ${
                        active
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-foreground/15 bg-background/60 text-foreground/75'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSeek(section.start_seconds)}
                        className="px-1.5 font-bold hover:text-primary"
                      >
                        {section.label} <span className="font-mono text-[10px] opacity-60">{formatTime(section.start_seconds)}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Loop ${section.label}`}
                        onClick={() => {
                          onSelectLoop({
                            enabled: true,
                            startSeconds: section.start_seconds,
                            endSeconds: section.end_seconds,
                          })
                          onSeek(section.start_seconds)
                        }}
                        className="rounded-full border border-foreground/15 px-2 py-0.5 text-[10px] font-black uppercase hover:border-primary hover:text-primary"
                      >
                        Loop
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {analysis.harmony.status === 'completed' && analysis.harmony.chords.length > 0 && (
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-foreground/45">
                Chord timeline <span className="font-normal normal-case text-foreground/35">(provisional local estimate — click to seek)</span>
              </p>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {analysis.harmony.chords.map((chord, index) => {
                  const active = currentTime >= chord.start_seconds && currentTime < chord.end_seconds
                  return (
                    <button
                      key={`${chord.start_seconds}-${index}`}
                      type="button"
                      onClick={() => onSeek(chord.start_seconds)}
                      title={`${chord.label} · ${Math.round(chord.confidence * 100)}% confidence`}
                      className={`shrink-0 rounded-xl border px-3 py-1.5 text-left transition ${
                        active
                          ? 'border-primary bg-primary text-background'
                          : 'border-foreground/10 bg-background/60 text-foreground/80 hover:border-primary'
                      }`}
                    >
                      <span className="block font-display text-sm font-black">{chord.label}</span>
                      <span className={`block font-mono text-[10px] ${active ? 'text-background/75' : 'text-foreground/45'}`}>
                        {formatTime(chord.start_seconds)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 border-t border-foreground/10 pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-foreground/45">Practice markers</span>
          <input
            type="text"
            aria-label="New practice marker label"
            value={markerLabel}
            onChange={(event) => setMarkerLabel(event.target.value)}
            placeholder="e.g. Solo entry, Bridge riff"
            className="min-w-[160px] flex-1 rounded-full border border-foreground/15 bg-background px-3 py-1 text-xs text-foreground placeholder:text-foreground/35"
          />
          <button
            type="button"
            onClick={() => {
              onAddMarker(currentTime, markerLabel)
              setMarkerLabel('')
            }}
            className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-bold text-primary transition hover:bg-primary hover:text-background"
          >
            + Mark {formatTime(currentTime)}
          </button>
        </div>

        {practiceState.markers.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {practiceState.markers.map((marker: PracticeMarker) => (
              <span
                key={marker.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-foreground/15 bg-background/70 px-3 py-1 text-xs"
              >
                <button
                  type="button"
                  onClick={() => onSeek(marker.timeSeconds)}
                  className="font-semibold text-foreground hover:text-primary"
                >
                  {marker.label} <span className="font-mono text-[10px] text-foreground/45">{formatTime(marker.timeSeconds)}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Remove marker ${marker.label}`}
                  onClick={() => onRemoveMarker(marker.id)}
                  className="text-foreground/40 hover:text-red-300"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
