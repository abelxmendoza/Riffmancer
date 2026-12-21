import { useEffect, useRef, useState } from 'react'
import { dispatchBeat, type BeatStatus } from '../../assistant/bus'
import { MicRecorder } from '../../audio/micRecorder'
import { normalizeRecordedBlob } from '../../audio/wavEncoder'
import { getGenre } from '../../beatmaker/genres'
import { formatBytes, formatTime } from '../../lib/format'
import { hrefFor, isBeatRoute, type Route } from '../../lib/route'
import {
  addTake,
  deleteTake,
  getAutoIngest,
  getTakes,
  ingestTake,
  openProjectInStemLab,
  renameTake,
  setAutoIngest,
  startTakeSeparation,
  subscribeTakes,
  type RecordedTake,
  type TakeSource,
} from '../../takes/store'
import { DownloadIcon, PauseIcon, PlayIcon } from '../Icons'

interface FretRecorderProps {
  route: Route
  beat: BeatStatus
  takesOpen: boolean
  onTakesOpenChange: (open: boolean) => void
}

function pipelineBadge(take: RecordedTake): { label: string; tone: string } {
  switch (take.ingest.status) {
    case 'local':
      return { label: 'Saved locally', tone: 'border-foreground/15 text-foreground/60' }
    case 'uploading':
      return { label: `Ingesting ${take.ingest.progress}%`, tone: 'border-primary/40 bg-primary/10 text-primary' }
    case 'ingested':
      return { label: 'In Stem Lab', tone: 'border-secondary/40 bg-secondary/10 text-secondary' }
    case 'separating':
      return { label: take.ingest.job.stage || 'Separating stems…', tone: 'border-primary/40 bg-primary/10 text-primary' }
    case 'separated':
      return { label: 'Stems ready', tone: 'border-primary bg-primary/15 text-primary' }
    case 'error':
      return { label: 'Pipeline error', tone: 'border-red-500/40 bg-red-500/10 text-red-200' }
  }
}

/**
 * Compact music sound recorder docked directly above Fret.
 * Records either the Beat Maker band mix or a live microphone, saves takes across pages,
 * and sends takes directly into Riffmancer's local ingestion & stem-separation pipeline.
 */
export function FretRecorder({ route, beat, takesOpen, onTakesOpenChange }: FretRecorderProps) {
  const [source, setSource] = useState<TakeSource>(() => (isBeatRoute(route) ? 'band' : 'mic'))
  const [takes, setTakes] = useState<RecordedTake[]>(getTakes)
  const [autoIngest, setAutoIngestState] = useState<boolean>(getAutoIngest)
  const [micRecording, setMicRecording] = useState(false)
  const [micStartedAt, setMicStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string>()
  const [playingTakeId, setPlayingTakeId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingDraft, setEditingDraft] = useState('')

  const micRef = useRef<MicRecorder | undefined>(undefined)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const bandRecording = Boolean(beat.recording)
  const isRecording = bandRecording || micRecording
  const activeSource: TakeSource = bandRecording ? 'band' : micRecording ? 'mic' : source
  const startedAt = bandRecording ? (beat.recordingStartedAt ?? null) : micStartedAt

  useEffect(() => subscribeTakes(() => {
    setTakes(getTakes())
    setAutoIngestState(getAutoIngest())
  }), [])

  // Keep default source aligned with workspace when idle.
  useEffect(() => {
    if (isRecording) return
    setSource(isBeatRoute(route) ? 'band' : 'mic')
  }, [route, isRecording])

  // Clean up mic and audition audio on unmount.
  useEffect(() => () => {
    micRef.current?.dispose()
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.src = ''
    }
  }, [])

  // Live recording timer.
  useEffect(() => {
    if (!isRecording) {
      setElapsed(0)
      return
    }
    const anchor = startedAt ?? Date.now()
    const updateTimer = () => setElapsed(Math.max(0, (Date.now() - anchor) / 1000))
    updateTimer()
    const timer = window.setInterval(updateTimer, 250)
    return () => window.clearInterval(timer)
  }, [isRecording, startedAt])

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.currentTime = 0
    }
    setPlayingTakeId(null)
  }

  const togglePreview = (take: RecordedTake) => {
    if (!take.url) return
    if (playingTakeId === take.id) {
      stopPreview()
      return
    }
    if (!audioRef.current) {
      const element = new Audio()
      element.addEventListener('ended', () => setPlayingTakeId(null))
      element.addEventListener('error', () => setPlayingTakeId(null))
      audioRef.current = element
    }
    audioRef.current.pause()
    audioRef.current.src = take.url
    audioRef.current.currentTime = 0
    setPlayingTakeId(take.id)
    void audioRef.current.play().catch(() => setPlayingTakeId(null))
  }

  const handleDelete = (take: RecordedTake) => {
    if (playingTakeId === take.id) stopPreview()
    if (editingId === take.id) setEditingId(null)
    deleteTake(take.id)
  }

  const toggleRecord = async () => {
    setError(undefined)

    if (bandRecording) {
      dispatchBeat({ type: 'record', on: false })
      return
    }

    if (micRecording) {
      try {
        const recorder = micRef.current
        if (!recorder) {
          setMicRecording(false)
          setMicStartedAt(null)
          return
        }
        const rawBlob = await recorder.stop()
        const duration = micStartedAt ? (Date.now() - micStartedAt) / 1000 : 0
        setMicRecording(false)
        setMicStartedAt(null)
        if (rawBlob.size === 0) {
          setError('Microphone recording was empty. Check your input level and try again.')
          return
        }
        const normalized = await normalizeRecordedBlob(rawBlob)
        addTake({
          blob: normalized.blob,
          extension: normalized.extension,
          mimeType: normalized.mimeType,
          durationSeconds: normalized.durationSeconds ?? duration,
          source: 'mic',
        })
      } catch (reason) {
        setMicRecording(false)
        setMicStartedAt(null)
        setError(reason instanceof Error ? reason.message : 'Could not finish microphone recording.')
      }
      return
    }

    if (source === 'band') {
      if (!isBeatRoute(route)) window.location.hash = hrefFor('beats')
      dispatchBeat({ type: 'record', on: true })
      return
    }

    try {
      const recorder = micRef.current ?? new MicRecorder()
      micRef.current = recorder
      await recorder.start()
      setMicStartedAt(Date.now())
      setMicRecording(true)
    } catch (reason) {
      setMicRecording(false)
      setMicStartedAt(null)
      setError(reason instanceof Error ? reason.message : 'Could not start microphone recording.')
    }
  }

  const startRename = (take: RecordedTake) => {
    setEditingId(take.id)
    setEditingDraft(take.name)
  }

  const commitRename = (take: RecordedTake) => {
    if (editingDraft.trim()) renameTake(take.id, editingDraft)
    setEditingId(null)
  }

  const latest = takes[0]
  const genreName = getGenre(beat.genreId).name

  return (
    <div className="mb-2" aria-label="Fret music recorder">
      {takesOpen && (
        <section
          aria-label="Saved takes"
          className="mb-2 flex max-h-[min(46dvh,420px)] flex-col overflow-hidden rounded-[20px] border border-foreground/15 bg-surface shadow-[0_20px_54px_rgba(0,0,0,0.6)]"
        >
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-foreground/10 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="font-display text-xs font-black uppercase tracking-wider text-foreground">Saved takes</span>
              <span className="rounded-full bg-foreground/10 px-2 py-0.5 font-mono text-[10px] font-bold text-foreground/70">{takes.length}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-pressed={autoIngest}
                onClick={() => setAutoIngest(!autoIngest)}
                title="Automatically upload new takes into the local Riffmancer ingestion pipeline"
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${autoIngest ? 'border-primary bg-primary/15 text-primary' : 'border-foreground/15 text-foreground/55 hover:border-foreground/30 hover:text-foreground'}`}
              >
                Auto-ingest: {autoIngest ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                aria-label="Collapse saved takes"
                onClick={() => onTakesOpenChange(false)}
                className="grid h-7 w-7 place-items-center rounded-full text-foreground/60 hover:bg-foreground/5 hover:text-foreground"
              >
                ▾
              </button>
            </div>
          </header>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {takes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-foreground/10 bg-background/40 px-4 py-6 text-center text-xs leading-5 text-foreground/50">
                No takes saved yet. Hit <strong className="text-foreground">Rec</strong> below while jamming with Fret or using your mic — every stop saves a take you can audition, download, or process through the Stem Lab ingestion pipeline.
              </p>
            ) : (
              takes.map((take) => {
                const badge = pipelineBadge(take)
                const playing = playingTakeId === take.id
                const project = 'project' in take.ingest ? take.ingest.project : undefined
                const busy = take.ingest.status === 'uploading' || take.ingest.status === 'separating'
                return (
                  <article
                    key={take.id}
                    className="rounded-2xl border border-foreground/10 bg-background/60 p-3 transition hover:border-foreground/20"
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => togglePreview(take)}
                        aria-label={playing ? `Pause ${take.name}` : `Play ${take.name}`}
                        className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full transition ${playing ? 'bg-primary text-background' : 'border border-foreground/15 bg-surface text-foreground hover:border-primary hover:text-primary'}`}
                      >
                        {playing ? <PauseIcon className="h-3.5 w-3.5" /> : <PlayIcon className="h-3.5 w-3.5" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {editingId === take.id ? (
                            <input
                              type="text"
                              aria-label="Rename take"
                              value={editingDraft}
                              autoFocus
                              onChange={(event) => setEditingDraft(event.target.value)}
                              onBlur={() => commitRename(take)}
                              onKeyDown={(event) => {
                                event.stopPropagation()
                                if (event.key === 'Enter') commitRename(take)
                                if (event.key === 'Escape') setEditingId(null)
                              }}
                              onKeyUp={(event) => event.stopPropagation()}
                              className="min-w-0 flex-1 rounded-lg border border-primary bg-surface px-2 py-0.5 text-xs font-bold text-foreground focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => startRename(take)}
                              title="Click to rename take"
                              className="truncate text-left text-xs font-bold text-foreground hover:text-primary"
                            >
                              {take.name}
                            </button>
                          )}
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${badge.tone}`}>
                            {badge.label}
                          </span>
                        </div>

                        <p className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-foreground/45">
                          <span className="uppercase">{take.source === 'band' ? 'Band mix' : 'Mic'}</span>
                          <span>·</span>
                          <span>{formatTime(take.durationSeconds)}</span>
                          <span>·</span>
                          <span className="uppercase">{take.extension}</span>
                          <span>·</span>
                          <span>{formatBytes(take.sizeBytes)}</span>
                        </p>

                        {take.ingest.status === 'uploading' && (
                          <div className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/10">
                            <div className="h-full bg-primary transition-all" style={{ width: `${take.ingest.progress}%` }} />
                          </div>
                        )}

                        {take.ingest.status === 'error' && (
                          <p role="alert" className="mt-2 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200">
                            {take.ingest.message}
                          </p>
                        )}

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {!project && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void ingestTake(take.id)}
                                className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-background transition hover:bg-secondary disabled:opacity-50"
                              >
                                {take.ingest.status === 'uploading' ? `Ingesting ${take.ingest.progress}%…` : take.ingest.status === 'error' ? 'Retry ingest' : 'Ingest'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void ingestTake(take.id, { separate: true })}
                                className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-background disabled:opacity-50"
                              >
                                Ingest &amp; split stems
                              </button>
                            </>
                          )}

                          {project && take.ingest.status !== 'separating' && take.ingest.status !== 'separated' && (
                            <button
                              type="button"
                              onClick={() => void startTakeSeparation(take.id)}
                              className="rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-[11px] font-bold text-primary transition hover:bg-primary hover:text-background"
                            >
                              Split stems
                            </button>
                          )}

                          {project && (
                            <button
                              type="button"
                              onClick={() => { onTakesOpenChange(false); openProjectInStemLab(project.id) }}
                              className="rounded-full bg-secondary px-3 py-1 text-[11px] font-bold text-background transition hover:bg-primary"
                            >
                              Open in Stem Lab →
                            </button>
                          )}

                          {take.url && (
                            <a
                              href={take.url}
                              download={take.filename}
                              className="inline-flex items-center gap-1 rounded-full border border-foreground/15 px-2.5 py-1 text-[11px] font-bold text-foreground/75 transition hover:border-foreground/40 hover:text-foreground"
                            >
                              <DownloadIcon className="h-3 w-3" />
                              Download
                            </a>
                          )}

                          <button
                            type="button"
                            aria-label={`Delete ${take.name}`}
                            onClick={() => handleDelete(take)}
                            className="ml-auto rounded-full px-2 py-1 text-[11px] font-bold text-foreground/40 transition hover:bg-red-500/10 hover:text-red-300"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })
            )}
          </div>
        </section>
      )}

      <div
        className={`flex flex-wrap items-center gap-2 rounded-[20px] border px-3 py-2 shadow-[0_12px_32px_rgba(0,0,0,0.45)] backdrop-blur transition ${
          isRecording ? 'border-red-500/50 bg-surface' : 'border-foreground/15 bg-surface/95'
        }`}
      >
        <button
          type="button"
          onClick={() => void toggleRecord()}
          aria-pressed={isRecording}
          aria-label={isRecording ? 'Stop recording take' : 'Start recording take'}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-xs font-black uppercase tracking-wider transition ${
            isRecording
              ? 'bg-red-500 text-white shadow-[0_0_20px_rgba(239,68,68,0.45)] hover:bg-red-400'
              : 'border border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500 hover:text-white'
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${isRecording ? 'animate-pulse bg-white' : 'bg-red-400'}`} />
          {isRecording ? `Stop · ${formatTime(elapsed)}` : 'Rec'}
        </button>

        <div className="inline-flex shrink-0 rounded-full border border-foreground/10 bg-background/70 p-0.5" role="group" aria-label="Recording source">
          {(['band', 'mic'] as TakeSource[]).map((option) => (
            <button
              key={option}
              type="button"
              disabled={isRecording}
              aria-pressed={activeSource === option}
              onClick={() => setSource(option)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition disabled:opacity-60 ${
                activeSource === option
                  ? 'bg-primary text-background'
                  : 'text-foreground/50 hover:text-foreground'
              }`}
            >
              {option === 'band' ? 'Band' : 'Mic'}
            </button>
          ))}
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          {isRecording ? (
            <p className="truncate font-mono text-[11px] font-semibold text-red-200">
              {activeSource === 'band' ? `Capturing ${genreName} · ${beat.bpm} BPM` : 'Capturing microphone input'}
            </p>
          ) : latest ? (
            <>
              <button
                type="button"
                onClick={() => togglePreview(latest)}
                aria-label={playingTakeId === latest.id ? 'Pause latest take' : 'Play latest take'}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full transition ${
                  playingTakeId === latest.id
                    ? 'bg-primary text-background'
                    : 'border border-foreground/15 bg-background/70 text-foreground/80 hover:border-primary hover:text-primary'
                }`}
              >
                {playingTakeId === latest.id ? <PauseIcon className="h-3 w-3" /> : <PlayIcon className="h-3 w-3" />}
              </button>
              <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground/80">
                {latest.name} <span className="font-mono text-[11px] text-foreground/45">({formatTime(latest.durationSeconds)})</span>
              </span>
              {latest.ingest.status === 'local' || latest.ingest.status === 'error' ? (
                <button
                  type="button"
                  onClick={() => void ingestTake(latest.id)}
                  className="hidden shrink-0 rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold text-background transition hover:bg-secondary sm:inline-block"
                >
                  Ingest
                </button>
              ) : latest.ingest.status === 'uploading' ? (
                <span className="hidden shrink-0 font-mono text-[11px] font-bold text-primary sm:inline-block">
                  {latest.ingest.progress}%
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const project = 'project' in latest.ingest ? latest.ingest.project : undefined
                    if (project) openProjectInStemLab(project.id)
                  }}
                  className="hidden shrink-0 rounded-full border border-secondary/50 bg-secondary/10 px-2.5 py-1 text-[11px] font-bold text-secondary transition hover:bg-secondary hover:text-background sm:inline-block"
                >
                  {latest.ingest.status === 'separating' ? 'Splitting…' : 'Stem Lab →'}
                </button>
              )}
            </>
          ) : (
            <p className="truncate text-xs text-foreground/45">
              {isBeatRoute(route) ? 'Record your jam to save takes & send to Stem Lab' : 'Record Band mix or Mic · saves takes for Stem Lab'}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onTakesOpenChange(!takesOpen)}
          aria-expanded={takesOpen}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
            takesOpen || takes.length > 0
              ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/20'
              : 'border-foreground/15 text-foreground/60 hover:border-foreground/30 hover:text-foreground'
          }`}
        >
          Takes{takes.length > 0 ? ` (${takes.length})` : ''} {takesOpen ? '▾' : '▴'}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-1.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs text-red-200">
          {error}
        </p>
      )}
    </div>
  )
}
