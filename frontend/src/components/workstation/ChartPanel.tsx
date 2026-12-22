import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultTuningFor, getTuning, tuningsFor, type TuningId } from '../../beatmaker/fretboard'
import { NOTE_NAMES } from '../../beatmaker/theory'
import { encodeNotesToMidi } from '../../practice/midiExport'
import {
  candidateTabPositions,
  cycleNoteStringPosition,
  remapChartNotes,
  shiftChartNotePitch,
} from '../../practice/tablature'
import type { LoopRegion } from '../../practice/types'
import { getChart, saveChart, transcribeChart } from '../../services/api'
import type { ChartTarget, Project, ProjectChart, TranscribedNote } from '../../types'
import { StatusBadge } from './StatusBadge'

interface ChartPanelProps {
  project?: Project
  currentTime?: number
  bpm?: number
  transcribeTrigger?: { seq: number; target?: ChartTarget }
  onSeek?: (seconds: number) => void
  onLoopSelection?: (loop: LoopRegion) => void
}

function midiToLabel(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12]
  const octave = Math.floor(midi / 12) - 1
  return `${name}${octave}`
}

function formatSec(sec: number): string {
  const s = Math.max(0, sec)
  const mins = Math.floor(s / 60)
  const rem = s - mins * 60
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`
}

function makeStarterNotes(target: ChartTarget, tuningId: TuningId): TranscribedNote[] {
  const midiSeq = target === 'bass'
    ? [28, 28, 31, 33, 35, 33, 31, 28]
    : [40, 43, 45, 47, 45, 43, 40, 38]
  const step = 0.5
  const raw: TranscribedNote[] = midiSeq.map((pitch_midi, idx) => ({
    id: `starter-${target}-${idx}`,
    start_seconds: Number((idx * step).toFixed(3)),
    end_seconds: Number((idx * step + 0.42).toFixed(3)),
    pitch_midi,
    confidence: 1,
    edited: true,
    string_index: null,
    fret: null,
  }))
  return remapChartNotes(raw, tuningId, true)
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

const SOURCE_LABELS: Record<ProjectChart['source_audio'], string> = {
  bass_stem: 'From bass stem',
  other_stem: 'From guitar/other stem',
  original_mix: 'From full mix',
}

export function ChartPanel({
  project,
  currentTime = 0,
  bpm = 120,
  transcribeTrigger,
  onSeek,
  onLoopSelection,
}: ChartPanelProps) {
  const [target, setTarget] = useState<ChartTarget>('bass')
  const [tuningId, setTuningId] = useState<TuningId>('bass-standard')
  const [chart, setChart] = useState<ProjectChart | null>(null)
  const [notes, setNotes] = useState<TranscribedNote[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [statusMessage, setStatusMessage] = useState<string | undefined>(undefined)
  const handledTriggerSeq = useRef(0)

  const tuning = useMemo(() => getTuning(tuningId), [tuningId])
  const availableTunings = useMemo(() => tuningsFor(target), [target])

  // Load any saved chart for the active project + target.
  useEffect(() => {
    let cancelled = false
    setError(undefined)
    setStatusMessage(undefined)
    setSelectedIndex(null)
    setDirty(false)

    if (!project) {
      setChart(null)
      setNotes([])
      setLoading(false)
      return () => { cancelled = true }
    }

    setLoading(true)
    getChart(project.id, target)
      .then((loaded) => {
        if (cancelled) return
        setChart(loaded)
        if (loaded) {
          const validTuning = tuningsFor(target).some((t) => t.id === loaded.tuning_id)
            ? (loaded.tuning_id as TuningId)
            : defaultTuningFor(target)
          setTuningId(validTuning)
          setNotes(remapChartNotes(loaded.notes, validTuning, false))
        } else {
          setNotes([])
        }
      })
      .catch((err) => {
        if (cancelled) return
        setChart(null)
        setNotes([])
        setError(err instanceof Error ? err.message : 'Could not load chart.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [project?.id, target])

  const handleTargetChange = (nextTarget: ChartTarget) => {
    if (nextTarget === target) return
    setTarget(nextTarget)
    setTuningId(defaultTuningFor(nextTarget))
    setSelectedIndex(null)
    if (!project) {
      setNotes([])
      setDirty(false)
    }
  }

  const handleTuningChange = (nextTuningId: TuningId) => {
    setTuningId(nextTuningId)
    if (notes.length > 0) {
      setNotes((current) => remapChartNotes(current, nextTuningId, true))
      setDirty(true)
      setStatusMessage(`Remapped ${notes.length} notes to ${getTuning(nextTuningId).name}.`)
    }
  }

  const handleTranscribe = useCallback(async (overrideTarget?: ChartTarget) => {
    const activeTarget = overrideTarget ?? target
    const activeTuning = overrideTarget && overrideTarget !== target ? defaultTuningFor(overrideTarget) : tuningId
    if (overrideTarget && overrideTarget !== target) {
      setTarget(overrideTarget)
      setTuningId(activeTuning)
    }
    if (!project) {
      const starter = makeStarterNotes(activeTarget, activeTuning)
      setNotes(starter)
      setSelectedIndex(0)
      setDirty(true)
      setStatusMessage('Loaded an editable starter riff tab. Import a song above to transcribe real audio locally.')
      return
    }

    setTranscribing(true)
    setError(undefined)
    setStatusMessage(undefined)
    try {
      const result = await transcribeChart(project.id, activeTarget, activeTuning)
      setChart(result)
      const resolvedTuning = tuningsFor(activeTarget).some((t) => t.id === result.tuning_id)
        ? (result.tuning_id as TuningId)
        : activeTuning
      setTuningId(resolvedTuning)
      setNotes(remapChartNotes(result.notes, resolvedTuning, false))
      setSelectedIndex(result.notes.length > 0 ? 0 : null)
      setDirty(false)
      setStatusMessage(
        result.notes.length > 0
          ? `Transcribed ${result.notes.length} ${activeTarget} note${result.notes.length === 1 ? '' : 's'} locally.`
          : `No pitched ${activeTarget} notes detected. Try separating stems first or add notes manually.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Local transcription failed.')
    } finally {
      setTranscribing(false)
    }
  }, [project, target, tuningId])

  // Triggered by Fret commands ("transcribe bass", "make guitar tab").
  useEffect(() => {
    if (!transcribeTrigger || transcribeTrigger.seq <= handledTriggerSeq.current) return
    handledTriggerSeq.current = transcribeTrigger.seq
    void handleTranscribe(transcribeTrigger.target)
  }, [transcribeTrigger, handleTranscribe])

  const handleSave = async () => {
    if (!project) return
    setSaving(true)
    setError(undefined)
    try {
      const saved = await saveChart(project.id, target, notes, tuningId)
      setChart(saved)
      setNotes(remapChartNotes(saved.notes, tuningId, false))
      setDirty(false)
      setStatusMessage(`Saved ${saved.notes.length} chart note${saved.notes.length === 1 ? '' : 's'} to local project.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save chart edits.')
    } finally {
      setSaving(false)
    }
  }

  const handleExportMidi = () => {
    if (notes.length === 0) return
    const safeTitle = (project?.title ?? 'riffmancer-tab')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'riffmancer-tab'
    const bytes = encodeNotesToMidi(notes, {
      bpm,
      channel: target === 'bass' ? 1 : 0,
      trackName: `${project?.title ?? 'Riffmancer'} (${target})`,
    })
    const copy = new Uint8Array(bytes.byteLength)
    copy.set(bytes)
    downloadBlob(new Blob([copy.buffer], { type: 'audio/midi' }), `${safeTitle}-${target}.mid`)
    setStatusMessage(`Exported ${notes.length} note${notes.length === 1 ? '' : 's'} as ${safeTitle}-${target}.mid.`)
  }

  const handleAddNote = () => {
    const startSec = notes.length > 0
      ? Number((notes[notes.length - 1].end_seconds + 0.08).toFixed(3))
      : Number(Math.max(0, currentTime).toFixed(3))
    const openLowMidi = tuning.strings[tuning.strings.length - 1]
    const raw: TranscribedNote = {
      id: `manual-${Date.now()}-${notes.length}`,
      start_seconds: startSec,
      end_seconds: Number((startSec + 0.45).toFixed(3)),
      pitch_midi: openLowMidi,
      confidence: 1,
      edited: true,
      string_index: tuning.strings.length - 1,
      fret: 0,
    }
    const next = [...notes, raw].sort((a, b) => a.start_seconds - b.start_seconds)
    setNotes(next)
    setSelectedIndex(next.indexOf(raw))
    setDirty(true)
  }

  const handleLoadStarter = () => {
    const starter = makeStarterNotes(target, tuningId)
    setNotes(starter)
    setSelectedIndex(0)
    setDirty(true)
    setStatusMessage(`Loaded editable ${target} starter tab (${starter.length} notes).`)
  }

  const updateSelectedNote = (updater: (note: TranscribedNote) => TranscribedNote) => {
    if (selectedIndex === null || !notes[selectedIndex]) return
    setNotes((current) => current.map((n, i) => (i === selectedIndex ? updater(n) : n)))
    setDirty(true)
  }

  const deleteSelectedNote = () => {
    if (selectedIndex === null || !notes[selectedIndex]) return
    setNotes((current) => current.filter((_, i) => i !== selectedIndex))
    setSelectedIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : null))
    setDirty(true)
  }

  const activeNoteIndex = useMemo(() => {
    if (notes.length === 0) return -1
    return notes.findIndex(
      (n) => currentTime >= n.start_seconds && currentTime < Math.max(n.end_seconds, n.start_seconds + 0.12),
    )
  }, [notes, currentTime])

  const selectedNote = selectedIndex !== null ? notes[selectedIndex] : undefined
  const selectedCandidates = useMemo(
    () => (selectedNote ? candidateTabPositions(selectedNote.pitch_midi, tuning) : []),
    [selectedNote, tuning],
  )

  const editedCount = useMemo(() => notes.filter((n) => n.edited).length, [notes])
  const lowConfidenceCount = useMemo(() => notes.filter((n) => !n.edited && n.confidence < 0.6).length, [notes])

  return (
    <section aria-label="Charts and interactive tablature" className="space-y-4 rounded-2xl border border-foreground/10 bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-black text-foreground">Charts &amp; Interactive Tab</h3>
            <StatusBadge status={transcribing ? 'processing-locally' : 'ready-locally'} />
            {chart && (
              <span className="rounded-full border border-foreground/15 bg-background px-2.5 py-0.5 text-[11px] font-semibold text-foreground/75">
                {chart.provider === 'basic-pitch' ? 'Basic Pitch' : 'Local spectral tracker'}
              </span>
            )}
            {chart && (
              <span className="rounded-full border border-foreground/15 bg-background px-2.5 py-0.5 text-[11px] text-foreground/65">
                {SOURCE_LABELS[chart.source_audio]}
              </span>
            )}
            {editedCount > 0 && (
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                {editedCount} edited
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-5 text-foreground/55">
            Transcribe bass or guitar notes locally, fix pitch or string/fret positions, remap tunings, and export Standard MIDI (.mid).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" aria-label="Chart instrument" className="inline-flex rounded-full border border-foreground/15 bg-background p-0.5">
            {(['bass', 'guitar'] as const).map((item) => (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={target === item}
                onClick={() => handleTargetChange(item)}
                className={`rounded-full px-3 py-1 text-xs font-bold capitalize transition ${
                  target === item ? 'bg-primary text-background' : 'text-foreground/65 hover:text-foreground'
                }`}
              >
                {item}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 text-xs text-foreground/65">
            <span className="sr-only">Chart tuning</span>
            <select
              aria-label="Chart tuning"
              value={tuningId}
              onChange={(event) => handleTuningChange(event.target.value as TuningId)}
              className="rounded-lg border border-foreground/15 bg-background px-2.5 py-1.5 text-xs text-foreground"
            >
              {availableTunings.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Action toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        {project && (
          <button
            type="button"
            disabled={transcribing || loading}
            onClick={() => void handleTranscribe()}
            className="rounded-full bg-primary px-4 py-1.5 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary disabled:opacity-50"
          >
            {transcribing ? 'Transcribing…' : chart ? `Re-transcribe ${target}` : `Transcribe ${target} locally`}
          </button>
        )}

        <button
          type="button"
          onClick={handleAddNote}
          className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/80 transition hover:border-primary hover:text-primary"
        >
          + Add note
        </button>

        {notes.length === 0 && (
          <button
            type="button"
            onClick={handleLoadStarter}
            className="rounded-full border border-primary/35 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-background"
          >
            Load editable starter tab
          </button>
        )}

        {project && dirty && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-full border border-primary bg-primary/15 px-3.5 py-1.5 text-xs font-black uppercase tracking-wider text-primary transition hover:bg-primary hover:text-background disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save edits'}
          </button>
        )}

        <button
          type="button"
          disabled={notes.length === 0}
          onClick={handleExportMidi}
          className="ml-auto rounded-full border border-foreground/20 px-3.5 py-1.5 text-xs font-bold text-foreground/85 transition hover:border-primary hover:text-primary disabled:opacity-40"
        >
          Export MIDI (.mid)
        </button>
      </div>

      {/* Honest provider note when Basic Pitch is not installed */}
      {chart && !chart.basic_pitch_available && (
        <p className="rounded-xl border border-foreground/10 bg-background/60 px-3 py-2 text-[11px] leading-5 text-foreground/65">
          Optional Basic Pitch model is not installed (<code className="text-foreground/85">pip install -e &apos;.[transcription]&apos;</code>). Using Riffmancer&apos;s local monophonic spectral tracker — verify low-confidence notes and edit any fret below.
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      {statusMessage && !error && (
        <p role="status" className="text-xs text-primary/90">
          {statusMessage}
        </p>
      )}

      {/* Synchronized Interactive Tablature */}
      {loading ? (
        <div className="rounded-xl border border-foreground/10 bg-background/50 p-6 text-center text-xs text-foreground/55">
          Loading saved chart…
        </div>
      ) : notes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-foreground/15 bg-background/40 p-5 text-xs leading-5 text-foreground/55">
          {project
            ? `No ${target} chart yet for "${project.title}". Click "Transcribe ${target} locally" (separating stems first gives cleaner bass/guitar tracking) or click "+ Add note" to build a tab manually.`
            : 'Import a song above to transcribe real audio locally, or click "Load editable starter tab" to edit tablature, test tuning remaps, and export MIDI offline.'}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-foreground/60">
            <span>
              {notes.length} note{notes.length === 1 ? '' : 's'} · {tuning.name}
              {lowConfidenceCount > 0 ? ` · ${lowConfidenceCount} low-confidence (amber)` : ''}
            </span>
            <span>Click any fret to seek &amp; edit</span>
          </div>

          <div
            role="region"
            aria-label="Synchronized tablature"
            className="overflow-x-auto rounded-xl border border-foreground/10 bg-background/85 p-3 font-mono text-xs"
          >
            <div className="min-w-max">
              {/* Time header row */}
              <div className="mb-1.5 flex items-center">
                <span className="w-8 shrink-0 text-[10px] font-bold uppercase text-foreground/40">Time</span>
                <div className="flex gap-1">
                  {notes.map((note, idx) => {
                    const isActive = idx === activeNoteIndex
                    const isSelected = idx === selectedIndex
                    return (
                      <button
                        key={`t-${idx}-${note.start_seconds}`}
                        type="button"
                        onClick={() => {
                          setSelectedIndex(idx)
                          onSeek?.(note.start_seconds)
                        }}
                        className={`w-11 shrink-0 rounded px-1 py-0.5 text-center text-[10px] tabular-nums transition ${
                          isActive
                            ? 'bg-primary font-black text-background'
                            : isSelected
                              ? 'bg-primary/20 font-bold text-primary'
                              : 'text-foreground/45 hover:text-foreground'
                        }`}
                      >
                        {formatSec(note.start_seconds)}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* String lines */}
              {tuning.labels.map((label, stringIndex) => (
                <div key={`${tuning.id}-${stringIndex}-${label}`} className="flex items-center py-0.5">
                  <span className="w-8 shrink-0 font-bold text-foreground/75">{label}│</span>
                  <div className="flex items-center gap-1">
                    {notes.map((note, idx) => {
                      const onThisString = note.string_index === stringIndex && note.fret !== null
                      const isActive = idx === activeNoteIndex
                      const isSelected = idx === selectedIndex
                      const isLowConf = !note.edited && note.confidence < 0.6

                      if (!onThisString) {
                        return (
                          <span
                            key={`s-${stringIndex}-${idx}`}
                            aria-hidden="true"
                            className={`w-11 shrink-0 text-center ${
                              isActive ? 'text-primary/70' : 'text-foreground/20'
                            }`}
                          >
                            ───
                          </span>
                        )
                      }

                      return (
                        <button
                          key={`n-${stringIndex}-${idx}`}
                          type="button"
                          aria-label={`Note ${idx + 1}: ${midiToLabel(note.pitch_midi)} on string ${label} fret ${note.fret} at ${formatSec(note.start_seconds)}`}
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedIndex(idx)
                            onSeek?.(note.start_seconds)
                          }}
                          className={`relative w-11 shrink-0 rounded px-1 py-0.5 text-center font-black tabular-nums transition ${
                            isActive
                              ? 'bg-primary text-background ring-2 ring-primary/40'
                              : isSelected
                                ? 'border border-primary bg-primary/20 text-primary'
                                : isLowConf
                                  ? 'border border-amber-400/50 bg-amber-400/15 text-amber-200 hover:border-amber-300'
                                  : 'border border-foreground/15 bg-surface text-foreground hover:border-primary/60'
                          }`}
                        >
                          {note.fret}
                          {note.edited && (
                            <span
                              aria-hidden="true"
                              className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-primary"
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Inline note editor bar */}
          {selectedNote && selectedIndex !== null && (
            <div
              role="region"
              aria-label="Edit selected tab note"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/[0.06] px-3 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-black text-foreground">
                  #{selectedIndex + 1} · {midiToLabel(selectedNote.pitch_midi)}
                </span>
                <span className="tabular-nums text-foreground/65">
                  {selectedNote.string_index !== null && selectedNote.fret !== null
                    ? `${tuning.labels[selectedNote.string_index]} string, fret ${selectedNote.fret}`
                    : 'Out of tuning range'}
                </span>
                <span className="tabular-nums text-foreground/55">
                  {formatSec(selectedNote.start_seconds)}–{formatSec(selectedNote.end_seconds)}
                </span>
                <span className="rounded-full border border-foreground/15 bg-background px-2 py-0.5 text-[11px] text-foreground/70">
                  {selectedNote.edited ? 'Edited' : `Conf ${Math.round(selectedNote.confidence * 100)}%`}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateSelectedNote((n) => shiftChartNotePitch(n, -1, tuningId))}
                  className="rounded-lg border border-foreground/15 bg-background px-2.5 py-1 text-xs font-bold text-foreground hover:border-primary hover:text-primary"
                >
                  Pitch -1 st
                </button>
                <button
                  type="button"
                  onClick={() => updateSelectedNote((n) => shiftChartNotePitch(n, 1, tuningId))}
                  className="rounded-lg border border-foreground/15 bg-background px-2.5 py-1 text-xs font-bold text-foreground hover:border-primary hover:text-primary"
                >
                  Pitch +1 st
                </button>
                <button
                  type="button"
                  disabled={selectedCandidates.length <= 1}
                  onClick={() => updateSelectedNote((n) => cycleNoteStringPosition(n, tuningId))}
                  className="rounded-lg border border-foreground/15 bg-background px-2.5 py-1 text-xs font-bold text-foreground hover:border-primary hover:text-primary disabled:opacity-40"
                >
                  Switch string
                </button>
                {onLoopSelection && (
                  <button
                    type="button"
                    onClick={() =>
                      onLoopSelection({
                        startSeconds: Math.max(0, selectedNote.start_seconds - 0.1),
                        endSeconds: Math.max(selectedNote.end_seconds + 0.5, selectedNote.start_seconds + 1.0),
                        enabled: true,
                      })
                    }
                    className="rounded-lg border border-foreground/15 bg-background px-2.5 py-1 text-xs font-bold text-foreground hover:border-primary hover:text-primary"
                  >
                    Loop note
                  </button>
                )}
                <button
                  type="button"
                  onClick={deleteSelectedNote}
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-500/20"
                >
                  Delete note
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
