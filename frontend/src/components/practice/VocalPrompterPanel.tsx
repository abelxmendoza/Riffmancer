import { VisualSelect } from '../ui/VisualSelect'
import { useEffect, useState } from 'react'
import { formatTime } from '../../lib/format'
import type { LoopRegion } from '../../practice/types'
import { extractLyrics, getLyrics, saveLyrics } from '../../services/api'
import type { LyricLine, Project, ProjectLyrics } from '../../types'
import { StatusBadge } from './StatusBadge'

interface VocalPrompterPanelProps {
  project: Project
  currentTime: number
  extractTrigger?: number
  /** Bump to read the lyrics again after something else saved them. */
  reloadKey?: number
  onSeek: (seconds: number) => void
  onLoopPhrase: (loop: LoopRegion) => void
}

export function VocalPrompterPanel({
  project,
  currentTime,
  extractTrigger = 0,
  reloadKey = 0,
  onSeek,
  onLoopPhrase,
}: VocalPrompterPanelProps) {
  const [lyrics, setLyrics] = useState<ProjectLyrics | null>(null)
  const [loading, setLoading] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [model, setModel] = useState<'base' | 'small' | 'tiny'>('base')
  const [error, setError] = useState<string>()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftText, setDraftText] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(undefined)
    setEditingId(null)
    getLyrics(project.id)
      .then((result) => { if (!cancelled) setLyrics(result) })
      .catch(() => { if (!cancelled) setLyrics(null) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [project.id, reloadKey])

  const handleExtract = async () => {
    setExtracting(true)
    setError(undefined)
    try {
      const result = await extractLyrics(project.id, model)
      setLyrics(result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Local lyrics extraction failed.')
    } finally {
      setExtracting(false)
    }
  }

  useEffect(() => {
    if (extractTrigger > 0 && !extracting) {
      void handleExtract()
    }
  }, [extractTrigger])

  const startEdit = (line: LyricLine) => {
    setEditingId(line.id)
    setDraftText(line.text)
  }

  const commitEdit = async (line: LyricLine) => {
    if (!lyrics) return
    const cleaned = draftText.trim()
    setEditingId(null)
    if (!cleaned || cleaned === line.text) return
    const nextLines = lyrics.lines.map((item) => (
      item.id === line.id ? { ...item, text: cleaned, edited: true } : item
    ))
    setSaving(true)
    setError(undefined)
    try {
      const saved = await saveLyrics(project.id, nextLines)
      setLyrics(saved)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save lyric edit.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-label="Vocal lyrics prompter" className="rounded-3xl border border-foreground/10 bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Vocal lyrics prompter</p>
            <StatusBadge status={extracting ? 'processing-locally' : 'ready-locally'} />
            {lyrics && (
              <span className="rounded-full border border-foreground/15 bg-background/70 px-2.5 py-0.5 font-mono text-[10px] text-foreground/60">
                {lyrics.source_audio === 'vocals_stem' ? 'From isolated vocals stem' : 'From full mix'}
                {lyrics.edited ? ' · Edited' : ''}
              </span>
            )}
          </div>
          <h2 className="mt-1 text-lg font-black text-foreground">Editable synced lyrics &amp; phrase looping</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-foreground/60">
            <span>Model</span>
            <VisualSelect art="general"
              aria-label="Whisper model size"
              value={model}
              onChange={(event) => setModel(event.target.value as 'base' | 'small' | 'tiny')}
              className="rounded-full border border-foreground/15 bg-background px-2.5 py-1 text-xs text-foreground"
            >
              <option value="tiny">tiny (fastest)</option>
              <option value="base">base (balanced)</option>
              <option value="small">small (higher accuracy)</option>
            </VisualSelect>
          </label>
          <button
            type="button"
            disabled={extracting || loading}
            onClick={() => void handleExtract()}
            className="rounded-full bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary disabled:opacity-50"
          >
            {extracting ? 'Extracting locally…' : lyrics ? 'Re-extract lyrics' : 'Extract lyrics locally'}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          {error}
        </p>
      )}

      {!lyrics && !extracting && (
        <p className="mt-3 text-xs leading-5 text-foreground/55">
          Runs local faster-whisper on the isolated Demucs vocals stem when available (or the full mix otherwise). Every extracted line remains editable, clickable to seek, and loopable for vocal rehearsal.
        </p>
      )}

      {lyrics && lyrics.lines.length === 0 && (
        <p className="mt-3 text-xs text-foreground/55">No sung lyrics were detected in this audio.</p>
      )}

      {lyrics && lyrics.lines.length > 0 && (
        <div className="mt-4 max-h-72 space-y-2 overflow-y-auto pr-1">
          {lyrics.lines.map((line) => {
            const active = currentTime >= line.start_seconds && currentTime < line.end_seconds
            const lowConfidence = !line.edited && line.confidence < 0.65
            return (
              <div
                key={line.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 transition ${
                  active
                    ? 'border-primary bg-primary/15'
                    : 'border-foreground/10 bg-background/60 hover:border-foreground/25'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {editingId === line.id ? (
                    <input
                      type="text"
                      aria-label="Edit lyric line"
                      value={draftText}
                      autoFocus
                      onChange={(event) => setDraftText(event.target.value)}
                      onBlur={() => void commitEdit(line)}
                      onKeyDown={(event) => {
                        event.stopPropagation()
                        if (event.key === 'Enter') void commitEdit(line)
                        if (event.key === 'Escape') setEditingId(null)
                      }}
                      onKeyUp={(event) => event.stopPropagation()}
                      className="w-full rounded-lg border border-primary bg-surface px-2.5 py-1 text-sm font-semibold text-foreground focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSeek(line.start_seconds)}
                      className={`block w-full text-left text-sm font-semibold leading-6 ${
                        active ? 'text-primary' : 'text-foreground/90 hover:text-primary'
                      }`}
                    >
                      {line.text}
                    </button>
                  )}
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-foreground/45">
                    <span>{formatTime(line.start_seconds)} → {formatTime(line.end_seconds)}</span>
                    {line.edited ? (
                      <span className="text-secondary">Edited</span>
                    ) : (
                      <span className={lowConfidence ? 'text-amber-300' : ''}>
                        {Math.round(line.confidence * 100)}% conf{lowConfidence ? ' (verify)' : ''}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Loop phrase ${line.id}`}
                    onClick={() => {
                      onLoopPhrase({
                        enabled: true,
                        startSeconds: line.start_seconds,
                        endSeconds: line.end_seconds,
                      })
                      onSeek(line.start_seconds)
                    }}
                    className="rounded-full border border-foreground/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-foreground/75 hover:border-primary hover:text-primary"
                  >
                    Loop phrase
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    aria-label={`Edit phrase ${line.id}`}
                    onClick={() => startEdit(line)}
                    className="rounded-full border border-foreground/15 px-2.5 py-1 text-[10px] font-bold text-foreground/60 hover:border-foreground/35 hover:text-foreground"
                  >
                    Edit
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
