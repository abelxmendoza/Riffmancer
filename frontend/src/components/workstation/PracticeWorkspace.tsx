import { useEffect, useRef, useState } from 'react'
import { PracticeMetronome } from '../../audio/Metronome'
import type { StemLoopRange } from '../../audio/SharedStemTransport'
import { getTuning, TUNINGS, type TuningId } from '../../beatmaker/fretboard'
import { isFeatureEnabled } from '../../lib/features'
import {
  addPracticeMarker,
  clampLoopRegion,
  defaultPracticeState,
  loadPracticeState,
  removePracticeMarker,
  savePracticeState,
} from '../../practice/store'
import type { LoopRegion, PracticeProjectState } from '../../practice/types'
import type { Project } from '../../types'
import { InstrumentTuner } from '../beatmaker/InstrumentTuner'
import { ProjectLibrary } from '../ProjectLibrary'
import { SeparationWorkspace } from '../SeparationWorkspace'
import { UploadPanel } from '../UploadPanel'
import { PracticeControlsBar } from './PracticeControlsBar'
import { SongMapPanel } from './SongMapPanel'
import { StatusBadge } from './StatusBadge'
import { TakeComparisonPanel } from './TakeComparisonPanel'

interface PracticeWorkspaceProps {
  projects: Project[]
  selected?: Project
  loading: boolean
  uploading: boolean
  progress: number
  error?: string
  onSelect: (project: Project) => void
  onUpload: (file: File) => void
}

export function PracticeWorkspace({
  projects,
  selected,
  loading,
  uploading,
  progress,
  error,
  onSelect,
  onUpload,
}: PracticeWorkspaceProps) {
  const tunerEnabled = isFeatureEnabled('micTuner')
  const chartsEnabled = isFeatureEnabled('charts')
  const [tuningId, setTuningId] = useState<TuningId>('guitar-standard')
  const [currentTime, setCurrentTime] = useState(0)
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | undefined>(undefined)
  const [practice, setPractice] = useState<PracticeProjectState>(() =>
    selected ? loadPracticeState(selected.id, selected.audio.duration_seconds) : defaultPracticeState('none'),
  )
  const metronomeRef = useRef<PracticeMetronome | null>(null)

  useEffect(() => {
    setCurrentTime(0)
    setSeekRequest(undefined)
    if (selected) {
      setPractice(loadPracticeState(selected.id, selected.audio.duration_seconds))
    } else {
      setPractice(defaultPracticeState('none'))
    }
  }, [selected?.id, selected?.audio.duration_seconds])

  useEffect(() => {
    if (!selected || practice.projectId !== selected.id) return
    savePracticeState(practice)
  }, [practice, selected])

  useEffect(() => {
    const metronome = metronomeRef.current ?? new PracticeMetronome()
    metronomeRef.current = metronome
    metronome.setBpm(practice.metronomeBpm)
    if (practice.metronomeEnabled) metronome.start(practice.metronomeBpm)
    else metronome.stop()
  }, [practice.metronomeEnabled, practice.metronomeBpm])

  useEffect(() => () => {
    metronomeRef.current?.dispose()
    metronomeRef.current = null
  }, [])

  const durationSeconds = selected?.audio.duration_seconds ?? 0
  const activeLoopRange: StemLoopRange | null = practice.loop?.enabled
    ? { start: practice.loop.startSeconds, end: practice.loop.endSeconds }
    : null

  const seekTo = (seconds: number) => {
    setCurrentTime(seconds)
    setSeekRequest((prev) => ({ time: seconds, seq: (prev?.seq ?? 0) + 1 }))
  }

  const setLoopA = () => {
    if (durationSeconds <= 0) return
    setPractice((current) => {
      const end = current.loop && current.loop.endSeconds > currentTime + 0.25
        ? current.loop.endSeconds
        : Math.min(durationSeconds, currentTime + Math.min(8, durationSeconds))
      const next = clampLoopRegion(currentTime, end, durationSeconds, true)
      return { ...current, loop: next }
    })
  }

  const setLoopB = () => {
    if (durationSeconds <= 0) return
    setPractice((current) => {
      const start = current.loop && current.loop.startSeconds < currentTime - 0.25
        ? current.loop.startSeconds
        : Math.max(0, currentTime - 8)
      const next = clampLoopRegion(start, currentTime, durationSeconds, true)
      return { ...current, loop: next }
    })
  }

  const selectLoop = (loop: LoopRegion) => {
    setPractice((current) => ({
      ...current,
      loop: clampLoopRegion(loop.startSeconds, loop.endSeconds, durationSeconds || loop.endSeconds, loop.enabled),
    }))
  }

  return (
    <div id="workspace-panel-practice" role="tabpanel" aria-labelledby="workspace-tab-practice" className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <ProjectLibrary projects={projects} selectedId={selected?.id} onSelect={onSelect} />

      <main className="min-w-0 space-y-6">
        <UploadPanel busy={uploading} progress={progress} onFile={onUpload} />

        {error && (
          <div role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-4 text-sm text-red-200">
            <strong className="mr-2">Import failed.</strong>{error}
          </div>
        )}

        {loading && (
          <div className="rounded-3xl border border-foreground/10 bg-surface p-16 text-center text-sm text-foreground/50">
            Opening local library…
          </div>
        )}

        {!loading && selected && (
          <>
            <PracticeControlsBar
              currentTime={currentTime}
              durationSeconds={durationSeconds}
              state={practice}
              onSetLoopA={setLoopA}
              onSetLoopB={setLoopB}
              onToggleLoop={() => setPractice((cur) => (cur.loop ? { ...cur, loop: { ...cur.loop, enabled: !cur.loop.enabled } } : cur))}
              onClearLoop={() => setPractice((cur) => ({ ...cur, loop: null }))}
              onSpeedChange={(playbackRate) => setPractice((cur) => ({ ...cur, playbackRate }))}
              onPitchChange={(pitchSemitones) => setPractice((cur) => ({ ...cur, pitchSemitones }))}
              onToggleMetronome={() => setPractice((cur) => ({ ...cur, metronomeEnabled: !cur.metronomeEnabled }))}
              onMetronomeBpmChange={(metronomeBpm) => setPractice((cur) => ({ ...cur, metronomeBpm }))}
            />

            <SeparationWorkspace
              project={selected}
              loopRegion={activeLoopRange}
              playbackRate={practice.playbackRate}
              pitchSemitones={practice.pitchSemitones}
              seekRequest={seekRequest}
              onTimeChange={setCurrentTime}
            />

            <SongMapPanel
              project={selected}
              currentTime={currentTime}
              practiceState={practice}
              onSeek={seekTo}
              onSelectLoop={selectLoop}
              onAddMarker={(timeSeconds, label) => setPractice((cur) => ({ ...cur, markers: addPracticeMarker(cur.markers, timeSeconds, label) }))}
              onRemoveMarker={(id) => setPractice((cur) => ({ ...cur, markers: removePracticeMarker(cur.markers, id) }))}
              onSyncBpm={(bpm) => setPractice((cur) => ({ ...cur, metronomeBpm: Math.round(bpm) }))}
            />
          </>
        )}

        {!loading && !selected && (
          <section className="grid min-h-64 place-items-center rounded-3xl border border-dashed border-foreground/10 bg-foreground/[0.015] p-8 text-center">
            <div>
              <img src="/riffmancer-emblem.webp" width={128} height={128} alt="" className="mx-auto mb-4 w-32 rounded-2xl" />
              <p className="text-2xl font-black text-foreground">Your rehearsal workspace starts here.</p>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-foreground/55">
                Import a song above (including audio downloaded from Suno or any local WAV/MP3/FLAC/M4A/WEBM). Riffmancer keeps the original immutable and unlocks tempo/key analysis, A/B loops, speed/pitch practice, and stem focus presets.
              </p>
            </div>
          </section>
        )}

        {/* Instrument setup (Tuner) & Take comparison are always usable locally */}
        <div className="grid gap-5 xl:grid-cols-2">
          <section aria-label="Instrument setup" className="space-y-3 rounded-2xl border border-foreground/10 bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-foreground">Instrument setup</h3>
              <label className="flex items-center gap-2 text-xs text-foreground/60">
                <span>Tuning</span>
                <select
                  aria-label="Practice tuner tuning"
                  value={tuningId}
                  onChange={(event) => setTuningId(event.target.value as TuningId)}
                  className="rounded-lg border border-foreground/15 bg-background px-2.5 py-1 text-xs text-foreground"
                >
                  {TUNINGS.map((option) => (
                    <option key={option.id} value={option.id}>{option.name}</option>
                  ))}
                </select>
              </label>
            </div>
            {tunerEnabled && <InstrumentTuner tuning={getTuning(tuningId)} />}
          </section>

          <div className="space-y-5">
            <TakeComparisonPanel />

            <section className="rounded-2xl border border-foreground/10 bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-black text-foreground">Charts &amp; Tab</h3>
                <StatusBadge status={chartsEnabled ? 'experimental' : 'optional-not-installed'} />
              </div>
              <p className="mt-2 text-xs leading-5 text-foreground/55">
                Synchronized note transcription, fretboard mapping, MIDI export, and editable bass/guitar tablature arrive in Slice 3 (Basic Pitch optional component).
              </p>
            </section>
          </div>
        </div>
      </main>
    </div>
  )
}
