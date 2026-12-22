import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { publishBeatStatus, registerBeatHandler, type BeatAction } from '../../assistant/bus'
import {
  addSection,
  duplicateSection,
  moveSection,
  removeSection,
  SECTION_KINDS,
  summarizeArrangementDiff,
  totalArrangementBars,
  updateSection,
} from '../../beatmaker/arrangement/editor'
import type { Arrangement, ArrangementPart, SectionKind } from '../../beatmaker/arrangement/types'
import type { BandSong, Tick } from '../../beatmaker/conductor'
import type { AudioEngine } from '../../beatmaker/engine/AudioEngine'
import type { MixPart, SynthPart } from '../../beatmaker/engine/types'
import { GENRES, getGenre, variationLibraryFor } from '../../beatmaker/genres'
import {
  activatePending,
  applyEditedArrangement,
  discardPending,
  loadSession,
  previewPartVariation,
  previewSongVariation,
  previousArrangement,
  restoreHistoryAt,
  saveSession,
  sessionForGenre,
  type Session,
} from '../../beatmaker/session'
import { NOTE_NAMES, SCALE_LABELS } from '../../beatmaker/theory'
import { projectTransport } from '../../workstation/transport'
import { PauseIcon, PlayIcon } from '../Icons'
import { StatusBadge } from './StatusBadge'

interface ArrangementPanelProps {
  onBackToBand?: () => void
}

const PART_BUTTONS: ReadonlyArray<{ id: ArrangementPart; label: string }> = [
  { id: 'drums', label: 'Vary drums' },
  { id: 'bass', label: 'Vary bass' },
  { id: 'riff', label: 'Vary riff' },
  { id: 'chords', label: 'Vary chords' },
]

const BAR_OPTIONS = [2, 4, 8] as const

function sectionLabel(kind: SectionKind): string {
  return kind.charAt(0).toUpperCase() + kind.slice(1)
}

export function ArrangementPanel({ onBackToBand }: ArrangementPanelProps) {
  const [session, setSession] = useState<Session>(() => loadSession())
  const sessionRef = useRef(session)
  sessionRef.current = session

  const [selectedIndex, setSelectedIndex] = useState(0)
  const [loopSectionIndex, setLoopSectionIndex] = useState<number | undefined>(undefined)
  const [autoTransitions, setAutoTransitions] = useState(true)
  const [auditionTarget, setAuditionTarget] = useState<'active' | 'preview'>('active')
  const [playing, setPlaying] = useState(false)
  const [tick, setTick] = useState<Tick>()
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)

  const auditionTargetRef = useRef(auditionTarget)
  auditionTargetRef.current = auditionTarget
  const loopSectionRef = useRef(loopSectionIndex)
  loopSectionRef.current = loopSectionIndex
  const autoTransitionsRef = useRef(autoTransitions)
  autoTransitionsRef.current = autoTransitions

  const engineRef = useRef<AudioEngine | undefined>(undefined)
  const enginePromise = useRef<Promise<AudioEngine> | undefined>(undefined)

  const genre = getGenre(session.genreId)
  const library = useMemo(() => variationLibraryFor(genre), [genre])
  const activeArrangement = session.arrangement
  const pendingArrangement = session.pendingArrangement

  useEffect(() => { saveSession(session) }, [session])

  // Keep selected section index within bounds when sections change.
  useEffect(() => {
    if (selectedIndex >= activeArrangement.sections.length) {
      setSelectedIndex(Math.max(0, activeArrangement.sections.length - 1))
    }
    if (loopSectionIndex !== undefined && loopSectionIndex >= activeArrangement.sections.length) {
      setLoopSectionIndex(undefined)
    }
  }, [activeArrangement.sections.length, selectedIndex, loopSectionIndex])

  // Publish live beat status so Fret knows our genre, BPM, key, and playback state.
  useEffect(() => {
    publishBeatStatus({
      ready: true,
      playing,
      genreId: session.genreId,
      bpm: session.bpm,
      root: session.root,
      scale: session.scale,
      patches: {
        lead: session.patches.lead.name,
        chords: session.patches.chords.name,
        bass: session.patches.bass.name,
      },
    })
  }, [playing, session.genreId, session.bpm, session.root, session.scale, session.patches])

  const bandSong = useCallback((): BandSong => {
    const current = sessionRef.current
    const targetArr: Arrangement = auditionTargetRef.current === 'preview' && current.pendingArrangement
      ? current.pendingArrangement
      : current.arrangement
    const activeGenre = getGenre(targetArr.genreId)
    return {
      genre: activeGenre,
      grids: current.grids,
      variation: current.variation,
      progression: targetArr.progression,
      root: targetArr.root,
      scale: targetArr.scale,
      parts: { ...current.parts, riff: true },
      arrangement: targetArr,
      arrangementMode: true,
      loopSectionIndex: auditionTargetRef.current === 'preview' ? undefined : loopSectionRef.current,
      autoTransitions: autoTransitionsRef.current,
    }
  }, [])

  const ensureEngine = useCallback(async (): Promise<AudioEngine> => {
    if (engineRef.current) return engineRef.current
    if (!enginePromise.current) {
      enginePromise.current = (async () => {
        const { AudioEngine } = await import('../../beatmaker/engine/AudioEngine')
        const current = sessionRef.current
        const currentGenre = getGenre(current.genreId)
        const engine = await AudioEngine.create(bandSong, current.patches, currentGenre.sounds.kit, (next) => setTick(next))
        engine.setTempo(current.bpm, current.swing)
        for (const [part, level] of Object.entries(current.levels)) engine.setLevel(part as MixPart, level)
        if (currentGenre.sounds.riff) engine.applyRiffPatch(currentGenre.sounds.riff)
        engineRef.current = engine
        return engine
      })().catch((reason: unknown) => {
        enginePromise.current = undefined
        setError(reason instanceof Error ? reason.message : 'Audio could not start in this browser.')
        throw reason
      })
    }
    return enginePromise.current
  }, [bandSong])

  const stopPlayback = useCallback(() => {
    if (engineRef.current?.playing) {
      engineRef.current.stop()
    }
    setPlaying(false)
    setTick(undefined)
    projectTransport.notifySourceStopped('band')
  }, [])

  const startPlayback = useCallback(async (target: 'active' | 'preview') => {
    setError(undefined)
    auditionTargetRef.current = target
    setAuditionTarget(target)
    try {
      const engine = await ensureEngine()
      const current = sessionRef.current
      const arr = target === 'preview' && current.pendingArrangement ? current.pendingArrangement : current.arrangement
      engine.setTempo(arr.bpm, current.swing)
      const activeGenre = getGenre(arr.genreId)
      engine.applyKit(activeGenre.sounds.kit)
      if (activeGenre.sounds.riff) engine.applyRiffPatch(activeGenre.sounds.riff)
      for (const part of ['bass', 'chords', 'lead'] as SynthPart[]) engine.applyPatch(part, current.patches[part])
      if (engine.playing) engine.stop()
      projectTransport.notifySourcePlaying('band')
      engine.play()
      setPlaying(true)
    } catch {
      // ensureEngine sets error
    }
  }, [ensureEngine])

  const togglePlayback = useCallback((target: 'active' | 'preview') => {
    if (playing && auditionTarget === target) {
      stopPlayback()
    } else {
      void startPlayback(target)
    }
  }, [playing, auditionTarget, startPlayback, stopPlayback])

  // Keep engine tempo/genre synced while playing.
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    const arr = auditionTarget === 'preview' && pendingArrangement ? pendingArrangement : activeArrangement
    engine.setTempo(arr.bpm, session.swing)
    engine.applyKit(genre.sounds.kit)
    if (genre.sounds.riff) engine.applyRiffPatch(genre.sounds.riff)
  }, [activeArrangement, pendingArrangement, auditionTarget, session.swing, genre])

  // Subscribe to Global Transport play/stop controls so there is strictly one clock.
  useEffect(() => projectTransport.registerSource('band', {
    play: () => void startPlayback(auditionTargetRef.current),
    stop: () => stopPlayback(),
  }), [startPlayback, stopPlayback])

  useEffect(() => () => {
    engineRef.current?.dispose()
    engineRef.current = undefined
    projectTransport.notifySourceStopped('band')
  }, [])

  // Variation & history actions (always preview before replacing active arrangement!)
  const handlePreviewSong = useCallback(() => {
    setError(undefined)
    const result = previewSongVariation(sessionRef.current)
    if (result.error) {
      setError(result.error)
      return
    }
    setSession(result.session)
    setNotice('Generated a song variation preview — audition it or apply to replace the active arrangement.')
  }, [])

  const handlePreviewPart = useCallback((part: ArrangementPart) => {
    setError(undefined)
    const result = previewPartVariation(sessionRef.current, part)
    if (result.error) {
      setError(result.error)
      return
    }
    setSession(result.session)
    setNotice(`Generated a ${part} variation preview — audition it or apply when ready.`)
  }, [])

  const handleApplyPreview = useCallback(() => {
    if (!sessionRef.current.pendingArrangement) return
    setSession((cur) => activatePending(cur))
    if (auditionTargetRef.current === 'preview') {
      auditionTargetRef.current = 'active'
      setAuditionTarget('active')
    }
    setError(undefined)
    setNotice('Applied variation to active arrangement (previous version saved in Undo history).')
  }, [])

  const handleDiscardPreview = useCallback(() => {
    if (playing && auditionTargetRef.current === 'preview') stopPlayback()
    setSession((cur) => discardPending(cur))
    auditionTargetRef.current = 'active'
    setAuditionTarget('active')
    setNotice('Discarded preview — active arrangement unchanged.')
  }, [playing, stopPlayback])

  const handleUndo = useCallback(() => {
    if (sessionRef.current.history.length === 0) return
    setSession((cur) => previousArrangement(cur))
    setError(undefined)
    setNotice('Restored previous arrangement from history.')
  }, [])

  const handleGenreChange = useCallback((genreId: string) => {
    const next = sessionForGenre(getGenre(genreId), sessionRef.current)
    setSession(next)
    setSelectedIndex(0)
    setLoopSectionIndex(undefined)
    setError(undefined)
    setNotice(`Switched arrangement to ${getGenre(genreId).name}.`)
  }, [])

  const commitSectionEdit = useCallback((nextArrangement: Arrangement, message: string) => {
    if (nextArrangement === sessionRef.current.arrangement) return
    setSession((cur) => applyEditedArrangement(cur, nextArrangement))
    setError(undefined)
    setNotice(message)
  }, [])

  // Wire Fret BeatActions while Arrangement view is active.
  const actionRef = useRef<(action: BeatAction) => void>(() => undefined)
  actionRef.current = (action: BeatAction) => {
    switch (action.type) {
      case 'play': if (!playing) void startPlayback('active'); break
      case 'stop': if (playing) stopPlayback(); break
      case 'genre': handleGenreChange(action.id); break
      case 'tempo': {
        const nextBpm = Math.max(60, Math.min(240, Math.round(action.bpm ?? sessionRef.current.bpm + (action.delta ?? 0))))
        setSession((cur) => ({ ...cur, bpm: nextBpm, arrangement: { ...cur.arrangement, bpm: nextBpm } }))
        break
      }
      case 'key':
        setSession((cur) => ({
          ...cur,
          root: action.root ?? cur.root,
          scale: action.scale ?? cur.scale,
          arrangement: { ...cur.arrangement, root: action.root ?? cur.root, scale: action.scale ?? cur.scale },
        }))
        break
      case 'previewArrangement':
        if (action.scope === 'song') handlePreviewSong()
        else handlePreviewPart(action.scope)
        break
      case 'applyArrangement':
        handleApplyPreview()
        break
      case 'discardArrangement':
        handleDiscardPreview()
        break
      case 'undoArrangement':
        handleUndo()
        break
      case 'reset':
        handleGenreChange(sessionRef.current.genreId)
        break
    }
  }
  useEffect(() => registerBeatHandler((action) => actionRef.current(action)), [])

  const diffLines = useMemo(
    () => (pendingArrangement ? summarizeArrangementDiff(activeArrangement, pendingArrangement) : []),
    [activeArrangement, pendingArrangement],
  )

  const selectedSection = activeArrangement.sections[selectedIndex]
  const totalBars = totalArrangementBars(activeArrangement)
  const keyLabel = `${NOTE_NAMES[activeArrangement.root]} ${SCALE_LABELS[activeArrangement.scale].toLowerCase()}`

  return (
    <div className="space-y-5">
      {/* Header & Transport Controls */}
      <section aria-label="Arrangement overview" className="rounded-3xl border border-foreground/10 bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Song sections &amp; variations</p>
              <StatusBadge status="ready-locally" />
              <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                Compatibility {activeArrangement.compatibility.score}/100
              </span>
            </div>
            <h2 className="mt-1 text-2xl font-black text-foreground">Arrangement editor</h2>
            <p className="mt-1 text-xs leading-5 text-foreground/60">
              {genre.name} · {activeArrangement.bpm} BPM · {keyLabel} · Chords {activeArrangement.progression.join('-')} · {activeArrangement.sections.length} sections ({totalBars} bars)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-foreground/65">
              <span className="sr-only">Arrangement genre</span>
              <select
                aria-label="Arrangement genre"
                value={session.genreId}
                onChange={(event) => handleGenreChange(event.target.value)}
                className="rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-xs font-bold text-foreground"
              >
                {GENRES.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() => togglePlayback('active')}
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
            >
              {playing && auditionTarget === 'active' ? <PauseIcon className="h-3.5 w-3.5" /> : <PlayIcon className="h-3.5 w-3.5" />}
              {playing && auditionTarget === 'active' ? 'Stop arrangement' : 'Play arrangement'}
            </button>

            <button
              type="button"
              disabled={session.history.length === 0}
              onClick={handleUndo}
              className="rounded-full border border-foreground/20 px-3.5 py-1.5 text-xs font-bold text-foreground/85 transition hover:border-primary hover:text-primary disabled:opacity-40"
            >
              Undo ({session.history.length})
            </button>

            {onBackToBand && (
              <button
                type="button"
                onClick={onBackToBand}
                className="rounded-full border border-foreground/15 px-3.5 py-1.5 text-xs font-bold text-foreground/75 transition hover:border-primary hover:text-primary"
              >
                Back to Backing Band
              </button>
            )}
          </div>
        </div>

        {/* Variation generator bar */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-4">
          <button
            type="button"
            onClick={handlePreviewSong}
            className="rounded-full border border-primary/40 bg-primary/10 px-3.5 py-1.5 text-xs font-black uppercase tracking-wider text-primary transition hover:bg-primary hover:text-background"
          >
            Generate new song
          </button>

          {PART_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => handlePreviewPart(btn.id)}
              className="rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-xs font-bold text-foreground/85 transition hover:border-primary hover:text-primary"
            >
              {btn.label}
            </button>
          ))}

          <label className="ml-auto flex cursor-pointer items-center gap-2 text-xs text-foreground/70">
            <input
              type="checkbox"
              checked={autoTransitions}
              onChange={(event) => setAutoTransitions(event.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            <span>Auto transition fills</span>
          </label>
        </div>

        {playing && tick?.sectionKind && (
          <p className="mt-3 text-xs font-semibold text-primary">
            {auditionTarget === 'preview' ? 'Auditioning preview' : 'Playing active'}: {sectionLabel(tick.sectionKind)} · bar {(tick.barInSection ?? 0) + 1}/{tick.sectionBars ?? 1}{tick.fill ? ' · Transition fill' : ''}
          </p>
        )}

        {error && (
          <div role="alert" className="mt-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        {notice && !error && (
          <p role="status" className="mt-3 text-xs text-primary/90">
            {notice}
          </p>
        )}
      </section>

      {/* Preview-Before-Apply Card */}
      {pendingArrangement && (
        <section
          role="region"
          aria-label="Arrangement variation preview"
          className="rounded-3xl border border-primary/40 bg-primary/[0.07] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-black uppercase tracking-[0.2em] text-primary">Previewing generated variation</p>
                <span className="rounded-full border border-primary/40 bg-background px-2.5 py-0.5 text-[11px] font-bold text-primary">
                  Score {pendingArrangement.compatibility.score}/100
                </span>
              </div>
              <p className="mt-1 text-xs text-foreground/75">
                Your active arrangement stays untouched until you click Apply variation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => togglePlayback('preview')}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/50 bg-background px-3.5 py-1.5 text-xs font-bold text-primary transition hover:bg-primary hover:text-background"
              >
                {playing && auditionTarget === 'preview' ? 'Stop audition' : 'Audition preview'}
              </button>
              <button
                type="button"
                onClick={handleApplyPreview}
                className="rounded-full bg-primary px-4 py-1.5 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
              >
                Apply variation
              </button>
              <button
                type="button"
                onClick={handleDiscardPreview}
                className="rounded-full border border-foreground/20 px-3.5 py-1.5 text-xs font-bold text-foreground/75 transition hover:border-red-400 hover:text-red-200"
              >
                Discard preview
              </button>
            </div>
          </div>

          <ul className="mt-3 flex flex-wrap gap-2">
            {diffLines.map((line) => (
              <li
                key={line}
                className="rounded-full border border-primary/25 bg-background/80 px-3 py-1 text-[11px] font-semibold text-foreground/85"
              >
                {line}
              </li>
            ))}
          </ul>

          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-foreground/70">
            <span className="font-bold uppercase tracking-wider text-foreground/50">Preview form:</span>
            {pendingArrangement.sections.map((sec, idx) => (
              <span
                key={`preview-${idx}-${sec.kind}`}
                className="rounded-lg border border-foreground/15 bg-background/70 px-2 py-0.5 font-semibold"
              >
                {sectionLabel(sec.kind)} ({sec.bars}b)
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Section Timeline */}
      <section aria-label="Song sections" className="space-y-4 rounded-3xl border border-foreground/10 bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-foreground">Song sections</h3>
            <p className="text-xs text-foreground/55">Click any section to edit its phrases, bar count, breakdown, or order.</p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {SECTION_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  const next = addSection(genre, activeArrangement, kind)
                  commitSectionEdit(next, `Added ${sectionLabel(kind)} section.`)
                  setSelectedIndex(next.sections.length - 1)
                }}
                className="rounded-full border border-foreground/15 bg-background px-2.5 py-1 text-[11px] font-bold text-foreground/75 transition hover:border-primary hover:text-primary"
              >
                + {sectionLabel(kind)}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {activeArrangement.sections.map((section, idx) => {
            const isSelected = idx === selectedIndex
            const isPlayingThis = playing && auditionTarget === 'active' && tick?.sectionIndex === idx
            const isLooped = loopSectionIndex === idx
            return (
              <div
                key={`sec-${idx}-${section.kind}`}
                className={`flex flex-col justify-between rounded-2xl border p-3.5 transition ${
                  isPlayingThis
                    ? 'border-primary bg-primary/15 ring-2 ring-primary/30'
                    : isSelected
                      ? 'border-primary/60 bg-primary/[0.06]'
                      : 'border-foreground/10 bg-background/60 hover:border-foreground/25'
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedIndex(idx)}
                  className="text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-foreground">
                      {idx + 1}. {sectionLabel(section.kind)}
                    </span>
                    <span className="rounded-full border border-foreground/15 bg-surface px-2 py-0.5 text-[10px] font-bold tabular-nums text-foreground/70">
                      {section.bars} bars
                    </span>
                  </div>
                  <p className="mt-2 truncate text-[11px] text-foreground/60">
                    Drums: {library.drums.find((d) => d.id === section.drums)?.label ?? section.drums}
                  </p>
                  <p className="truncate text-[11px] text-foreground/60">
                    Bass: {library.bass.find((b) => b.id === section.bass)?.label ?? section.bass}
                  </p>
                  <p className="truncate text-[11px] text-foreground/60">
                    Riff: {library.riffs.find((r) => r.id === section.riff)?.label ?? section.riff}
                  </p>
                  {section.breakdown && (
                    <span className="mt-1.5 inline-block rounded-full border border-amber-400/40 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      Breakdown
                    </span>
                  )}
                </button>

                <div className="mt-3 flex items-center justify-between gap-1 border-t border-foreground/10 pt-2">
                  <button
                    type="button"
                    aria-pressed={isLooped}
                    onClick={() => setLoopSectionIndex((cur) => (cur === idx ? undefined : idx))}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider transition ${
                      isLooped
                        ? 'bg-primary text-background'
                        : 'border border-foreground/15 text-foreground/65 hover:border-primary hover:text-primary'
                    }`}
                  >
                    {isLooped ? 'Looping' : 'Loop'}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Move section ${idx + 1} left`}
                      disabled={idx === 0}
                      onClick={() => {
                        const next = moveSection(genre, activeArrangement, idx, -1)
                        commitSectionEdit(next, `Moved ${sectionLabel(section.kind)} earlier.`)
                        setSelectedIndex(Math.max(0, idx - 1))
                      }}
                      className="rounded border border-foreground/15 px-1.5 py-0.5 text-[10px] font-bold text-foreground/70 hover:border-primary disabled:opacity-35"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      aria-label={`Move section ${idx + 1} right`}
                      disabled={idx === activeArrangement.sections.length - 1}
                      onClick={() => {
                        const next = moveSection(genre, activeArrangement, idx, 1)
                        commitSectionEdit(next, `Moved ${sectionLabel(section.kind)} later.`)
                        setSelectedIndex(Math.min(next.sections.length - 1, idx + 1))
                      }}
                      className="rounded border border-foreground/15 px-1.5 py-0.5 text-[10px] font-bold text-foreground/70 hover:border-primary disabled:opacity-35"
                    >
                      →
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Selected Section Detail Inspector */}
        {selectedSection && (
          <div
            role="region"
            aria-label="Edit selected section"
            className="space-y-3 rounded-2xl border border-foreground/15 bg-background/75 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                Editing section #{selectedIndex + 1}: {sectionLabel(selectedSection.kind)}
              </h4>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = duplicateSection(genre, activeArrangement, selectedIndex)
                    commitSectionEdit(next, `Duplicated ${sectionLabel(selectedSection.kind)}.`)
                    setSelectedIndex(selectedIndex + 1)
                  }}
                  className="rounded-lg border border-foreground/15 bg-surface px-2.5 py-1 text-xs font-bold text-foreground/80 hover:border-primary hover:text-primary"
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  disabled={activeArrangement.sections.length <= 1}
                  onClick={() => {
                    const next = removeSection(genre, activeArrangement, selectedIndex)
                    commitSectionEdit(next, `Removed ${sectionLabel(selectedSection.kind)}.`)
                    setSelectedIndex(Math.max(0, selectedIndex - 1))
                  }}
                  className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-500/20 disabled:opacity-40"
                >
                  Remove
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs text-foreground/70">
                <span className="font-bold">Section type</span>
                <select
                  aria-label="Section type"
                  value={selectedSection.kind}
                  onChange={(event) => {
                    const kind = event.target.value as SectionKind
                    commitSectionEdit(updateSection(genre, activeArrangement, selectedIndex, { kind }), `Changed section #${selectedIndex + 1} to ${sectionLabel(kind)}.`)
                  }}
                  className="rounded-lg border border-foreground/15 bg-surface px-2.5 py-1.5 text-xs text-foreground"
                >
                  {SECTION_KINDS.map((kind) => (
                    <option key={kind} value={kind}>{sectionLabel(kind)}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-foreground/70">
                <span className="font-bold">Length (bars)</span>
                <select
                  aria-label="Section bars"
                  value={selectedSection.bars}
                  onChange={(event) => {
                    const bars = Number(event.target.value)
                    commitSectionEdit(updateSection(genre, activeArrangement, selectedIndex, { bars }), `Set section #${selectedIndex + 1} to ${bars} bars.`)
                  }}
                  className="rounded-lg border border-foreground/15 bg-surface px-2.5 py-1.5 text-xs text-foreground"
                >
                  {BAR_OPTIONS.map((bars) => (
                    <option key={bars} value={bars}>{bars} bars</option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-foreground/80">
                <input
                  type="checkbox"
                  checked={Boolean(selectedSection.breakdown)}
                  onChange={(event) => {
                    commitSectionEdit(
                      updateSection(genre, activeArrangement, selectedIndex, { breakdown: event.target.checked }),
                      event.target.checked ? `Marked section #${selectedIndex + 1} as breakdown.` : `Cleared breakdown on section #${selectedIndex + 1}.`,
                    )
                  }}
                  className="h-3.5 w-3.5 accent-primary"
                />
                <span>Breakdown (drop backing riff)</span>
              </label>

              <label className="flex flex-col gap-1 text-xs text-foreground/70">
                <span className="font-bold">Drums phrase</span>
                <select
                  aria-label="Section drums phrase"
                  value={selectedSection.drums}
                  onChange={(event) => {
                    commitSectionEdit(updateSection(genre, activeArrangement, selectedIndex, { drums: event.target.value }), 'Updated section drums phrase.')
                  }}
                  className="rounded-lg border border-foreground/15 bg-surface px-2.5 py-1.5 text-xs text-foreground"
                >
                  {library.drums.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-foreground/70">
                <span className="font-bold">Bass phrase</span>
                <select
                  aria-label="Section bass phrase"
                  value={selectedSection.bass}
                  onChange={(event) => {
                    commitSectionEdit(updateSection(genre, activeArrangement, selectedIndex, { bass: event.target.value }), 'Updated section bass phrase.')
                  }}
                  className="rounded-lg border border-foreground/15 bg-surface px-2.5 py-1.5 text-xs text-foreground"
                >
                  {library.bass.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-foreground/70">
                <span className="font-bold">Riff phrase</span>
                <select
                  aria-label="Section riff phrase"
                  value={selectedSection.riff}
                  onChange={(event) => {
                    commitSectionEdit(updateSection(genre, activeArrangement, selectedIndex, { riff: event.target.value }), 'Updated section riff phrase.')
                  }}
                  className="rounded-lg border border-foreground/15 bg-surface px-2.5 py-1.5 text-xs text-foreground"
                >
                  {library.riffs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs text-foreground/70">
                <span className="font-bold">Chords phrase</span>
                <select
                  aria-label="Section chords phrase"
                  value={selectedSection.chords}
                  onChange={(event) => {
                    commitSectionEdit(updateSection(genre, activeArrangement, selectedIndex, { chords: event.target.value }), 'Updated section chords phrase.')
                  }}
                  className="rounded-lg border border-foreground/15 bg-surface px-2.5 py-1.5 text-xs text-foreground"
                >
                  {library.chords.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
            </div>
          </div>
        )}
      </section>

      {/* Compatibility Findings & Undoable History */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Arrangement compatibility" className="rounded-2xl border border-foreground/10 bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-foreground">Groove &amp; mix compatibility</h3>
            <span className="text-xs font-bold tabular-nums text-primary">{activeArrangement.compatibility.score}/100</span>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs">
            {activeArrangement.compatibility.findings.map((finding, idx) => (
              <li
                key={`${finding.severity}-${idx}`}
                className={
                  finding.severity === 'error'
                    ? 'text-red-300'
                    : finding.severity === 'warning'
                      ? 'text-amber-200'
                      : 'text-foreground/70'
                }
              >
                {finding.severity === 'positive' ? '✓ ' : finding.severity === 'warning' ? '⚠ ' : '✕ '}
                {finding.message}
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Arrangement history" className="rounded-2xl border border-foreground/10 bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-foreground">Undo history</h3>
            <span className="text-xs text-foreground/55">{session.history.length}/10 saved</span>
          </div>
          {session.history.length === 0 ? (
            <p className="mt-2 text-xs text-foreground/55">
              Apply a generated variation or edit sections above to build an undoable arrangement history.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {[...session.history].reverse().map((snapshot, revIdx) => {
                const originalIndex = session.history.length - 1 - revIdx
                return (
                  <li
                    key={`${snapshot.id}-${originalIndex}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-foreground/10 bg-background/60 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-foreground">
                        {snapshot.bpm} BPM · {NOTE_NAMES[snapshot.root]} {SCALE_LABELS[snapshot.scale].toLowerCase()} · {snapshot.sections.length} sections
                      </p>
                      <p className="truncate text-[11px] text-foreground/55">
                        Chords {snapshot.progression.join('-')} · Score {snapshot.compatibility.score}/100
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSession((cur) => restoreHistoryAt(cur, originalIndex))
                        setNotice('Restored arrangement snapshot from history.')
                      }}
                      className="shrink-0 rounded-full border border-foreground/20 px-2.5 py-1 text-[11px] font-bold text-foreground/80 hover:border-primary hover:text-primary"
                    >
                      Restore
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
