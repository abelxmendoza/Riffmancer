import { VisualSelect } from '../ui/VisualSelect'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { STEM_NAMES } from '../../audio/SharedStemTransport'
import { formatTime } from '../../lib/format'
import { hrefFor } from '../../lib/route'
import { publishLiveStatus, registerLiveHandler, type LiveAction } from '../../live/bus'
import { LiveEngine } from '../../live/engine/LiveEngine'
import {
  addEntry, advance, clampBpm, currentEntry, goBack, goTo, loadSetlist, makeEntry, moveEntry,
  mutedStems, nextEntry, normalizeLoop, removeEntry, saveSetlist, updateEntry,
  type Setlist, type SetlistEntry,
} from '../../live/setlist'
import { getSeparation, listProjects } from '../../services/api'
import type { Project, StemName } from '../../types'
import { PauseIcon, PlayIcon } from '../Icons'
import { InputPanel } from './InputPanel'
import { LiveBand } from './LiveBand'
import { LIVE_TAB_EVENT, TAB_KEY, type LiveTab } from '../../live/tabs'
import { BringYourSong, ImportProgress, LIVE_IMPORT_API, loadImportParts } from './BringYourSong'
import { entryFor, splitAndWait, type ImportStage } from '../../live/importSong'

const STEM_LABELS: Record<StemName, string> = { vocals: 'Vocals', drums: 'Drums', bass: 'Bass', other: 'Other' }

interface LibrarySong {
  project: Project
  stemsReady: boolean
}

/**
 * Live Mode: the garage rehearsal screen. Abel's songs as a setlist, his part
 * muted, count-in before each song, section loop for drilling, big type he can
 * read across the room. Space plays, arrows change song, L toggles the loop.
 */
function SetlistLive() {
  const [setlist, setSetlist] = useState<Setlist>(() => loadSetlist())
  const [library, setLibrary] = useState<LibrarySong[]>([])
  const [libraryError, setLibraryError] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [countInLeft, setCountInLeft] = useState(0)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [loadedId, setLoadedId] = useState<string>()
  const [loadError, setLoadError] = useState<string>()
  const engineRef = useRef<LiveEngine | null>(null)
  const setlistRef = useRef(setlist)
  setlistRef.current = setlist
  const playingRef = useRef(playing)
  playingRef.current = playing

  const entry = currentEntry(setlist)
  const upcoming = nextEntry(setlist)

  useEffect(() => { saveSetlist(setlist) }, [setlist])

  const [libraryTick, setLibraryTick] = useState(0)
  const [splitting, setSplitting] = useState<{ id: string; stage?: ImportStage }>()
  useEffect(() => {
    let cancelled = false
    listProjects()
      .then(async (projects) => {
        const songs = await Promise.all(projects.map(async (project) => {
          try {
            const job = await getSeparation(project.id)
            return { project, stemsReady: job?.status === 'completed' }
          } catch {
            return { project, stemsReady: false }
          }
        }))
        if (!cancelled) { setLibrary(songs); setLibraryError(undefined) }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setLibraryError(reason instanceof Error ? reason.message : 'Could not reach the local Riffmancer service.')
      })
    return () => { cancelled = true }
  }, [libraryTick])

  /** Splits a library song that isn't split yet, then adds it with the parts you play muted. */
  const splitSong = async (project: Project) => {
    if (splitting) return
    setSplitting({ id: project.id })
    try {
      const done = await splitAndWait(project.id, LIVE_IMPORT_API, (stage) => setSplitting({ id: project.id, stage }))
      if (done) {
        setSetlist((list) => addEntry(list, entryFor(project, loadImportParts())))
        setSplitting(undefined)
      }
    } catch (reason) {
      setSplitting({ id: project.id, stage: { step: 'error', message: reason instanceof Error ? reason.message : 'Splitting failed.' } })
    }
    setLibraryTick((tick) => tick + 1)
  }

  const engine = useCallback((): LiveEngine => {
    if (!engineRef.current) {
      engineRef.current = new LiveEngine({
        onPosition: (nextPosition, nextDuration) => { setPosition(nextPosition); setDuration(nextDuration) },
        onCountInBeat: setCountInLeft,
        onEnded: () => {
          const advanced = advance(setlistRef.current)
          if (advanced) {
            setSetlist(advanced)
            // The load effect below picks the new song up; autoplay flag rides along.
            autoplayRef.current = true
          } else {
            setPlaying(false)
          }
        },
      })
    }
    return engineRef.current
  }, [])
  const autoplayRef = useRef(false)

  useEffect(() => () => { void engineRef.current?.destroy(); engineRef.current = null }, [])

  // Load the current song's stems whenever the stage song changes.
  useEffect(() => {
    if (!entry) { setLoadedId(undefined); setDuration(0); setPosition(0); return }
    if (loadedId === entry.id) { engine().update(entry); return }
    let cancelled = false
    setLoadError(undefined)
    engine().load(entry)
      .then(async () => {
        if (cancelled) return
        setLoadedId(entry.id)
        setPosition(0)
        if (autoplayRef.current) {
          autoplayRef.current = false
          await engine().play()
          if (!cancelled) setPlaying(true)
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setLoadError(reason instanceof Error ? reason.message : 'Stems could not be loaded.')
      })
    return () => { cancelled = true }
    // entry identity changes on every settings edit; engine.update handles those above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.id, loadedId])

  // Settings edits (stem controls, loop, click, tempo) go straight to the engine.
  useEffect(() => {
    if (entry && loadedId === entry.id) engine().update(entry)
  }, [entry, loadedId, engine])

  useEffect(() => {
    publishLiveStatus({
      ready: Boolean(entry && loadedId === entry.id),
      playing,
      title: entry?.title ?? '',
      nextTitle: upcoming?.title,
      loopOn: entry?.loop.on ?? false,
      clickOn: entry?.click ?? false,
      songs: setlist.entries.length,
    })
  }, [entry, upcoming, playing, loadedId, setlist.entries.length])

  const play = useCallback(async () => {
    if (!entry) return
    try {
      await engine().play()
      setPlaying(true)
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : 'Playback could not start.')
    }
  }, [engine, entry])

  const pause = useCallback(() => {
    engine().pause()
    setPlaying(false)
  }, [engine])

  const toggle = useCallback(() => {
    if (playingRef.current) pause()
    else void play()
  }, [pause, play])

  const changeSong = useCallback((next: Setlist) => {
    const wasPlaying = playingRef.current
    engine().pause()
    setPlaying(false)
    autoplayRef.current = wasPlaying
    setLoadedId(undefined)
    setSetlist(next)
  }, [engine])

  const patchEntry = useCallback((patch: Partial<SetlistEntry>) => {
    const current = currentEntry(setlistRef.current)
    if (current) setSetlist((list) => updateEntry(list, current.id, patch))
  }, [])

  const handleAction = useCallback((action: LiveAction) => {
    const list = setlistRef.current
    const current = currentEntry(list)
    switch (action.type) {
      case 'play': void play(); break
      case 'pause': pause(); break
      case 'toggle': toggle(); break
      case 'next': { const advanced = advance(list); if (advanced) changeSong(advanced); break }
      case 'previous': changeSong(goBack(list)); break
      case 'loop': if (current) patchEntry({ loop: normalizeLoop({ ...current.loop, on: action.on ?? !current.loop.on }, duration) }); break
      case 'click': if (current) patchEntry({ click: action.on ?? !current.click }); break
      case 'countIn': patchEntry({ countInBeats: action.beats }); break
      case 'pedalboard': window.dispatchEvent(new CustomEvent('riffmancer:pedalboard', { detail: action.presetId })); break
      case 'muteStem':
        if (current) patchEntry({ controls: { ...current.controls, [action.stem]: { ...current.controls[action.stem], muted: action.muted } } })
        break
    }
  }, [changeSong, duration, patchEntry, pause, play, toggle])

  useEffect(() => registerLiveHandler(handleAction), [handleAction])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.code === 'Space') { event.preventDefault(); toggle() }
      else if (event.key === 'ArrowRight') { const advanced = advance(setlistRef.current); if (advanced) changeSong(advanced) }
      else if (event.key === 'ArrowLeft') changeSong(goBack(setlistRef.current))
      else if (event.key.toLowerCase() === 'l') handleAction({ type: 'loop' })
      else if (event.key.toLowerCase() === 'c') handleAction({ type: 'click' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [changeSong, handleAction, toggle])

  const seek = (seconds: number) => { void engine().seek(seconds).catch(() => undefined) }
  const myPart = entry ? mutedStems(entry) : []

  return (
    <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
      <aside className="space-y-6">
        <BringYourSong serverOk={!libraryError} onAdded={(added) => setSetlist((list) => addEntry(list, added))} onImported={() => setLibraryTick((tick) => tick + 1)} />
        <section className="rounded-3xl border border-foreground/10 bg-surface p-5">
          <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Setlist</h2>
          {setlist.entries.length === 0 && <p className="mt-3 text-sm leading-6 text-foreground/50">No songs yet. Upload one above, or add a split song from your library below.</p>}
          <ol className="mt-3 space-y-2">
            {setlist.entries.map((item, index) => (
              <li key={item.id} className={`rounded-2xl border px-4 py-3 ${index === setlist.current ? 'border-primary/60 bg-primary/10' : 'border-foreground/10 bg-background'}`}>
                <button type="button" onClick={() => changeSong(goTo(setlist, index))} className="block w-full text-left">
                  <span className="block truncate font-bold text-foreground">{index + 1}. {item.title}</span>
                  <span className="text-xs text-foreground/50">{item.bpm} BPM{item.keyLabel ? ` · ${item.keyLabel}` : ''}{mutedStems(item).length ? ` · you play ${mutedStems(item).map((stem) => STEM_LABELS[stem]).join(' + ')}` : ''}</span>
                </button>
                <div className="mt-2 flex gap-2 text-xs font-bold">
                  <button type="button" aria-label={`Move ${item.title} up`} onClick={() => setSetlist((list) => moveEntry(list, item.id, -1))} className="rounded-full border border-foreground/15 px-2.5 py-1 text-foreground/60 hover:text-foreground">↑</button>
                  <button type="button" aria-label={`Move ${item.title} down`} onClick={() => setSetlist((list) => moveEntry(list, item.id, 1))} className="rounded-full border border-foreground/15 px-2.5 py-1 text-foreground/60 hover:text-foreground">↓</button>
                  <button type="button" aria-label={`Remove ${item.title}`} onClick={() => setSetlist((list) => removeEntry(list, item.id))} className="rounded-full border border-foreground/15 px-2.5 py-1 text-foreground/60 hover:text-foreground">Remove</button>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-3xl border border-foreground/10 bg-surface p-5">
          <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Your song library</h2>
          {libraryError && (
            <div className="mt-3 space-y-2 text-sm leading-6 text-foreground/65">
              <p>Setlists play songs that were split into parts on your own computer, so this needs Riffmancer running there (the local server).</p>
              <p>On the website you can still <a href={hrefFor('learn')} className="font-bold text-primary underline underline-offset-4">play along to Fret's songs in Learn</a> or <a href={hrefFor('riff')} className="font-bold text-primary underline underline-offset-4">jam with Fret</a>.</p>
            </div>
          )}
          {!libraryError && library.length === 0 && <p className="mt-3 text-sm leading-6 text-foreground/50">No songs yet. Upload one above.</p>}
          <ul className="mt-3 space-y-2">
            {library.map(({ project, stemsReady }) => (
              <Fragment key={project.id}><li className="flex items-center justify-between gap-3 rounded-2xl border border-foreground/10 bg-background px-4 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-bold text-foreground">{project.title}</span>
                  <span className="text-xs text-foreground/50">{stemsReady ? 'Stems ready' : 'Not separated yet'}</span>
                </span>
                {stemsReady ? (
                  <button
                    type="button"
                    onClick={() => setSetlist((list) => addEntry(list, entryFor(project, loadImportParts())))}
                    className="shrink-0 rounded-full bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary"
                  >
                    Add
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={Boolean(splitting)}
                    onClick={() => void splitSong(project)}
                    className="shrink-0 rounded-full border border-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-primary transition hover:bg-primary hover:text-background disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {splitting?.id === project.id && !(splitting.stage?.step === 'error') ? 'Splitting…' : 'Split + add'}
                  </button>
                )}
              </li>
              {splitting?.id === project.id && splitting.stage && <li className="px-1"><ImportProgress stage={splitting.stage} /></li>}</Fragment>
            ))}
          </ul>
        </section>

        <InputPanel bpm={entry?.bpm ?? 120} />
      </aside>

      <main className="min-w-0 space-y-6">
        <section className="rounded-3xl border border-foreground/10 bg-surface p-6 sm:p-10">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Live Mode · garage rehearsal</p>
          {entry ? (
            <>
              <h1 className="mt-3 break-words font-display text-5xl font-black uppercase leading-[1.02] text-foreground sm:text-7xl">{entry.title}</h1>
              <p className="mt-4 text-2xl font-black text-foreground/80">
                {entry.bpm} BPM{entry.keyLabel ? ` · ${entry.keyLabel}` : ''}
                {myPart.length > 0 && <span className="text-primary"> · you play {myPart.map((stem) => STEM_LABELS[stem]).join(' + ')}</span>}
              </p>
              <p className="mt-2 text-lg font-bold text-foreground/45">{upcoming ? `Next: ${upcoming.title}` : 'Last song in the set'}</p>

              {countInLeft > 0 && <p aria-live="polite" className="mt-6 font-display text-8xl font-black text-primary">{countInLeft}</p>}
              {loadError && <p role="alert" className="mt-6 rounded-2xl border border-red-400/20 bg-red-400/10 px-5 py-4 text-sm text-red-200">{loadError}</p>}

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  aria-label={playing ? 'Pause' : 'Play with count-in'}
                  onClick={toggle}
                  className="grid h-20 w-20 place-items-center rounded-full bg-primary text-background transition hover:scale-105 hover:bg-secondary"
                >
                  {playing ? <PauseIcon className="h-9 w-9" /> : <PlayIcon className="ml-1 h-9 w-9" />}
                </button>
                <button type="button" onClick={() => changeSong(goBack(setlist))} className="rounded-full border border-foreground/15 px-5 py-3 font-black uppercase tracking-wider text-foreground/70 hover:text-foreground">← Prev</button>
                <button
                  type="button"
                  disabled={!upcoming}
                  onClick={() => { const advanced = advance(setlist); if (advanced) changeSong(advanced) }}
                  className="rounded-full border border-foreground/15 px-5 py-3 font-black uppercase tracking-wider text-foreground/70 hover:text-foreground disabled:opacity-40"
                >
                  Next →
                </button>
                <span className="font-display text-3xl font-black text-foreground">{formatTime(position)} <span className="text-foreground/40">/ {formatTime(duration)}</span></span>
              </div>

              <input
                type="range"
                aria-label="Song position"
                min={0}
                max={Math.max(0, duration)}
                step={0.1}
                value={Math.min(position, duration || 0)}
                onChange={(event) => seek(Number(event.target.value))}
                className="mt-6 w-full accent-[var(--color-primary)]"
              />
              <p className="mt-3 text-xs text-foreground/45">Space play/pause · ←/→ change song · L loop · C click</p>
            </>
          ) : (
            <>
              <h1 className="mt-3 font-display text-4xl font-black uppercase leading-tight text-foreground sm:text-6xl">Your band is waiting.</h1>
              <p className="mt-4 max-w-xl text-base leading-7 text-foreground/60">
                Add a separated song to the setlist, mute the part you play, and Riffmancer counts you in and plays the rest of the band while you perform over it.
              </p>
            </>
          )}
        </section>

        {entry && (
          <>
            <section className="rounded-3xl border border-foreground/10 bg-surface p-6">
              <h2 className="text-sm font-black uppercase tracking-wider text-foreground">The band — mute your part</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {STEM_NAMES.map((stem) => {
                  const control = entry.controls[stem]
                  return (
                    <div key={stem} className={`rounded-2xl border px-4 py-3 ${control.muted ? 'border-primary/50 bg-primary/5' : 'border-foreground/10 bg-background'}`}>
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-black uppercase tracking-wider text-foreground">{STEM_LABELS[stem]}</span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            aria-pressed={control.muted}
                            onClick={() => patchEntry({ controls: { ...entry.controls, [stem]: { ...control, muted: !control.muted } } })}
                            className={`rounded-full px-3 py-1.5 text-xs font-black uppercase ${control.muted ? 'bg-primary text-background' : 'border border-foreground/20 text-foreground/60'}`}
                          >
                            {control.muted ? 'You play this' : 'Mute'}
                          </button>
                          <button
                            type="button"
                            aria-pressed={control.soloed}
                            onClick={() => patchEntry({ controls: { ...entry.controls, [stem]: { ...control, soloed: !control.soloed } } })}
                            className={`rounded-full px-3 py-1.5 text-xs font-black uppercase ${control.soloed ? 'bg-secondary text-background' : 'border border-foreground/20 text-foreground/60'}`}
                          >
                            Solo
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        aria-label={`${STEM_LABELS[stem]} volume`}
                        min={0}
                        max={1.25}
                        step={0.01}
                        value={control.volume}
                        onChange={(event) => patchEntry({ controls: { ...entry.controls, [stem]: { ...control, volume: Number(event.target.value) } } })}
                        className="mt-3 w-full accent-[var(--color-primary)]"
                      />
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="grid gap-6 md:grid-cols-2">
              <div className="rounded-3xl border border-foreground/10 bg-surface p-6">
                <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Count-in & click</h2>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <label className="block">
                    <span className="mb-1 block font-bold text-foreground/60">Tempo (BPM, you set it)</span>
                    <input type="number" min={40} max={240} value={entry.bpm} onChange={(event) => patchEntry({ bpm: clampBpm(Number(event.target.value)) })} className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-foreground" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block font-bold text-foreground/60">Key label</span>
                    <input type="text" placeholder="A minor" value={entry.keyLabel} onChange={(event) => patchEntry({ keyLabel: event.target.value })} className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-foreground" />
                  </label>
                  <label className="block">
                    <span className="mb-1 block font-bold text-foreground/60">Count-in beats</span>
                    <VisualSelect art="rhythm" value={entry.countInBeats} onChange={(event) => patchEntry({ countInBeats: Number(event.target.value) })} className="w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-foreground">
                      <option value={0}>None</option>
                      <option value={2}>2</option>
                      <option value={4}>4 (one bar)</option>
                      <option value={8}>8 (two bars)</option>
                    </VisualSelect>
                  </label>
                  <label className="flex items-end gap-2 pb-2 font-bold text-foreground/70">
                    <input type="checkbox" checked={entry.click} onChange={(event) => patchEntry({ click: event.target.checked })} className="h-5 w-5 accent-[var(--color-primary)]" />
                    Click track
                  </label>
                </div>
                <p className="mt-3 text-xs leading-5 text-foreground/45">For songs you upload here, Riffmancer guesses the tempo and key. Guesses can be off (half or double speed is common), so fix them if the count-in feels wrong.</p>
              </div>

              <div className="rounded-3xl border border-foreground/10 bg-surface p-6">
                <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Section loop — drill it</h2>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" onClick={() => patchEntry({ loop: normalizeLoop({ ...entry.loop, start: position }, duration) })} className="rounded-full border border-foreground/20 px-4 py-2 text-sm font-black text-foreground/70 hover:text-foreground">Set A ({formatTime(entry.loop.start)})</button>
                  <button type="button" onClick={() => patchEntry({ loop: normalizeLoop({ ...entry.loop, end: position }, duration) })} className="rounded-full border border-foreground/20 px-4 py-2 text-sm font-black text-foreground/70 hover:text-foreground">Set B ({formatTime(entry.loop.end)})</button>
                  <button
                    type="button"
                    aria-pressed={entry.loop.on}
                    onClick={() => handleAction({ type: 'loop' })}
                    className={`rounded-full px-4 py-2 text-sm font-black uppercase ${entry.loop.on ? 'bg-primary text-background' : 'border border-foreground/20 text-foreground/70'}`}
                  >
                    Loop {entry.loop.on ? 'on' : 'off'}
                  </button>
                </div>
                <p className="mt-3 text-xs leading-5 text-foreground/45">Play to the section, tap Set A, play to its end, tap Set B, turn the loop on. It wraps until you turn it off. Press L anywhere.</p>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  )
}



/**
 * Live: play with Fret's band (your song from Create, on the website) or run a setlist of your
 * own split songs (needs the local server).
 */
export function LiveMode() {
  const [tab, setTab] = useState<LiveTab>(() => { try { return window.localStorage.getItem(TAB_KEY) === 'setlist' ? 'setlist' : 'band' } catch { return 'band' } })
  const pick = (next: LiveTab) => { setTab(next); try { window.localStorage.setItem(TAB_KEY, next) } catch { /* private mode */ } }
  // Fret can switch tabs ("upload my song so I can play along" opens My setlist).
  useEffect(() => {
    const onTab = (event: Event) => { const next = (event as CustomEvent<LiveTab>).detail; if (next === 'band' || next === 'setlist') setTab(next) }
    window.addEventListener(LIVE_TAB_EVENT, onTab)
    return () => window.removeEventListener(LIVE_TAB_EVENT, onTab)
  }, [])
  const tabClass = (on: boolean) => `rounded-full px-4 py-2 text-sm font-black transition ${on ? 'bg-primary text-background' : 'text-foreground/65 hover:text-foreground'}`
  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Live" className="inline-flex gap-1 rounded-full border border-foreground/10 bg-surface p-1">
        <button type="button" role="tab" aria-selected={tab === 'band'} onClick={() => pick('band')} className={tabClass(tab === 'band')}>Fret's band</button>
        <button type="button" role="tab" aria-selected={tab === 'setlist'} onClick={() => pick('setlist')} className={tabClass(tab === 'setlist')}>My setlist</button>
      </div>
      {tab === 'band' ? <LiveBand /> : <SetlistLive />}
    </div>
  )
}
