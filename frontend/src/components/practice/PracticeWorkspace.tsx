import { VisualSelect } from '../ui/VisualSelect'
import { useEffect, useRef, useState } from 'react'
import { registerPracticeHandler } from '../../assistant/bus'
import { PracticeMetronome } from '../../audio/Metronome'
import type { StemLoopRange } from '../../audio/SharedStemTransport'
import { getTuning, TUNINGS, type TuningId } from '../../beatmaker/fretboard'
import { isFeatureEnabled } from '../../lib/features'
import { getCurrentGenre } from '../../lib/currentGenre'
import {
  addPracticeMarker,
  clampLoopRegion,
  clampPitch,
  clampSpeed,
  removePracticeMarker,
} from '../../practice/store'
import type { LoopRegion, StemFocusPresetId } from '../../practice/types'
import { usePracticeProject } from '../../practice/usePracticeProject'
import type { ChartTarget, Project, SeparationJob } from '../../types'
import { InstrumentTuner, type TunerMode, type VocalSongKey } from '../beatmaker/InstrumentTuner'
import { ProjectLibrary } from '../ProjectLibrary'
import { SeparationWorkspace } from '../SeparationWorkspace'
import { UploadPanel } from '../UploadPanel'
import { PracticeControlsBar } from './PracticeControlsBar'
import { SongMapPanel } from './SongMapPanel'
import { ChartPanel } from './ChartPanel'
import { SingOverGuide } from './SingOverGuide'
import { TakeComparisonPanel } from './TakeComparisonPanel'
import { VocalPrompterPanel } from './VocalPrompterPanel'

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

type PracticeView = 'play' | 'tab'
const VIEW_KEY = 'riffmancer.practice.view'

const ROOT_INDEX: Record<string, number> = {
  C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11,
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
  const durationSeconds = selected?.audio.duration_seconds ?? 0
  const [tuningId, setTuningId] = useState<TuningId>('guitar-standard')
  const [tunerMode, setTunerMode] = useState<TunerMode>('instrument')
  const [detectedKey, setDetectedKey] = useState<VocalSongKey | undefined>(undefined)
  const [currentTime, setCurrentTime] = useState(0)
  const [seekRequest, setSeekRequest] = useState<{ time: number; seq: number } | undefined>(undefined)
  const [stemPresetRequest, setStemPresetRequest] = useState<{ presetId: StemFocusPresetId; seq: number } | undefined>(undefined)
  const [lyricsTrigger, setLyricsTrigger] = useState(0)
  const [overdubTrigger, setOverdubTrigger] = useState(0)
  const [splitTrigger, setSplitTrigger] = useState(0)
  const [separationJob, setSeparationJob] = useState<SeparationJob | null | undefined>(undefined)
  const [lyricsVersion, setLyricsVersion] = useState(0)
  const [analyzeTrigger, setAnalyzeTrigger] = useState(0)
  const [chartTrigger, setChartTrigger] = useState<{ seq: number; target?: ChartTarget }>({ seq: 0 })
  const [view, setViewState] = useState<PracticeView>(() => {
    try { return window.localStorage.getItem(VIEW_KEY) === 'tab' ? 'tab' : 'play' } catch { return 'play' }
  })
  const setView = (next: PracticeView) => {
    setViewState(next)
    try { window.localStorage.setItem(VIEW_KEY, next) } catch { /* private mode */ }
  }
  const {
    state: practice,
    setState: setPractice,
    saveStatus,
    conflict,
    reload: reloadPractice,
  } = usePracticeProject(selected?.id, durationSeconds)
  const metronomeRef = useRef<PracticeMetronome | null>(null)

  useEffect(() => {
    setCurrentTime(0)
    setSeekRequest(undefined)
    setDetectedKey(undefined)
  }, [selected?.id, selected?.audio.duration_seconds])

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

  // Wire Fret workstation commands (vocal presets, pitch/speed, lyrics, vocal pitch guide, overdub).
  useEffect(() => registerPracticeHandler((action) => {
    switch (action.type) {
      case 'stemPreset':
        setStemPresetRequest((prev) => ({ presetId: action.presetId, seq: (prev?.seq ?? 0) + 1 }))
        break
      case 'pitchShift':
        setPractice((cur) => ({
          ...cur,
          pitchSemitones: clampPitch(action.semitones ?? cur.pitchSemitones + (action.delta ?? 0)),
        }))
        break
      case 'speed':
        setPractice((cur) => ({
          ...cur,
          playbackRate: clampSpeed(action.rate ?? cur.playbackRate + (action.delta ?? 0)),
        }))
        break
      case 'splitSong':
        setSplitTrigger((n) => n + 1)
        break
      case 'extractLyrics':
        setLyricsTrigger((n) => n + 1)
        break
      case 'openVocalTuner':
        setTunerMode('vocal')
        break
      case 'startVocalOverdub':
        setOverdubTrigger((n) => n + 1)
        break
      case 'analyzeVocalTake':
        setView('play')
        setAnalyzeTrigger((n) => n + 1)
        break
      case 'transcribeChart':
        setView('tab')
        setChartTrigger((prev) => ({ seq: prev.seq + 1, target: action.target }))
        break
    }
  }), [])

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
        <SingOverGuide
          project={selected}
          separationJob={selected ? separationJob : undefined}
          uploading={uploading}
          onImport={onUpload}
          onSplit={() => setSplitTrigger((n) => n + 1)}
          onMuteVocals={() => setStemPresetRequest((prev) => ({ presetId: 'mute-vocals', seq: (prev?.seq ?? 0) + 1 }))}
          onHearLyrics={() => { setView('play'); setLyricsTrigger((n) => n + 1) }}
          onLyricsSaved={() => { setView('play'); setLyricsVersion((n) => n + 1) }}
          onRecord={() => { setView('play'); setOverdubTrigger((n) => n + 1) }}
          lyricsVersion={lyricsVersion}
        />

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
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-foreground/10 bg-surface px-4 py-3" aria-label="Practice workspace status">
              <div>
                <h2 className="font-black text-foreground">Practice</h2>
                <p className="text-xs text-foreground/55" aria-live="polite">
                  {conflict
                    ? 'Changed in another tab'
                    : saveStatus === 'saving'
                      ? 'Saving…'
                      : saveStatus === 'error'
                        ? 'Could not save'
                        : 'Saved locally'}
                </p>
              </div>
              {conflict && (
                <button
                  type="button"
                  className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-400/20"
                  onClick={() => {
                    if (window.confirm('Reload the latest saved practice settings? Your unsaved changes will be replaced.')) {
                      reloadPractice()
                    }
                  }}
                >
                  Reload saved settings
                </button>
              )}
            </section>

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
              stemPresetRequest={stemPresetRequest}
              onTimeChange={setCurrentTime}
              startTrigger={splitTrigger}
              onJobChange={setSeparationJob}
            />

            {chartsEnabled && (
              <div role="tablist" aria-label="Practice view" className="inline-flex rounded-full border border-foreground/10 bg-surface p-1">
                {([['play', 'Play along'], ['tab', 'Tab']] as const).map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)}
                    className={`rounded-full px-4 py-1.5 text-xs font-black uppercase tracking-wider ${view === id ? 'bg-primary text-background' : 'text-foreground/55 hover:text-foreground'}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}

            {chartsEnabled && view === 'tab' ? (
              <ChartPanel
                project={selected}
                currentTime={currentTime}
                bpm={practice.metronomeBpm}
                transcribeTrigger={chartTrigger}
                onSeek={seekTo}
                onLoopSelection={selectLoop}
              />
            ) : (
              <>
                <SongMapPanel
                  project={selected}
                  currentTime={currentTime}
                  practiceState={practice}
                  onSeek={seekTo}
                  onSelectLoop={selectLoop}
                  onAddMarker={(timeSeconds, label) => setPractice((cur) => ({ ...cur, markers: addPracticeMarker(cur.markers, timeSeconds, label) }))}
                  onRemoveMarker={(id) => setPractice((cur) => ({ ...cur, markers: removePracticeMarker(cur.markers, id) }))}
                  onSyncBpm={(bpm) => setPractice((cur) => ({ ...cur, metronomeBpm: Math.round(bpm) }))}
                  onKeyDetected={(root, mode) => {
                    const index = ROOT_INDEX[root]
                    if (index !== undefined) setDetectedKey({ root: index, scale: mode })
                  }}
                />

                <VocalPrompterPanel
                  project={selected}
                  currentTime={currentTime}
                  extractTrigger={lyricsTrigger}
                  reloadKey={lyricsVersion}
                  onSeek={seekTo}
                  onLoopPhrase={selectLoop}
                />
              </>
            )}
          </>
        )}

        {!loading && !selected && (
          <section className="grid min-h-64 place-items-center rounded-3xl border border-dashed border-foreground/10 bg-foreground/[0.015] p-8 text-center">
            <div>
              <img src="/riffmancer-emblem.webp" width={128} height={128} alt="" className="emblem mx-auto mb-4 w-32 rounded-2xl" />
              <p className="text-2xl font-black text-foreground">Your rehearsal workspace starts here.</p>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-foreground/55">
                Import a song above (including audio downloaded from Suno or any local WAV/MP3/FLAC/M4A/WEBM). Riffmancer keeps the original immutable and unlocks tempo/key analysis, local synced lyrics, A/B loops, speed/pitch practice, and vocal overdubbing.
              </p>
            </div>
          </section>
        )}

        {/* Instrument & Vocal Setup (Tuner + Pitch Guide) & Take Overdub / Comparison */}
        {(view === 'play' || !chartsEnabled || !selected) && <div className="grid gap-5 xl:grid-cols-2">
          <section aria-label="Instrument and vocal setup" className="space-y-3 rounded-2xl border border-foreground/10 bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-foreground">Instrument &amp; vocal setup</h3>
              {tunerMode === 'instrument' && (
                <label className="flex items-center gap-2 text-xs text-foreground/60">
                  <span>Tuning</span>
                  <VisualSelect art="instrument"
                    aria-label="Practice tuner tuning"
                    value={tuningId}
                    onChange={(event) => setTuningId(event.target.value as TuningId)}
                    className="rounded-lg border border-foreground/15 bg-background px-2.5 py-1 text-xs text-foreground"
                  >
                    {TUNINGS.map((option) => (
                      <option key={option.id} value={option.id}>{option.name}</option>
                    ))}
                  </VisualSelect>
                </label>
              )}
            </div>
            {tunerEnabled && (
              <InstrumentTuner
                tuning={getTuning(tuningId)}
                allowVocalMode
                mode={tunerMode}
                onModeChange={setTunerMode}
                songKey={detectedKey}
              />
            )}
          </section>

          <div className="space-y-5">
            <TakeComparisonPanel
              project={selected}
              currentTime={currentTime}
              metronomeBpm={practice.metronomeBpm}
              overdubTrigger={overdubTrigger}
              analyzeTrigger={analyzeTrigger}
              songKey={detectedKey}
              genreId={getCurrentGenre()}
              onSeekProject={seekTo}
            />

          </div>
        </div>}
      </main>
    </div>
  )
}
