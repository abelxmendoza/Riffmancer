import { useCallback, useEffect, useRef, useState } from 'react'
import { dispatchBeat, dispatchWorkstation, getBeatStatus, OPEN_ASSISTANT_EVENT, OPEN_RECORDER_EVENT, openCreateSubview, subscribeBeatStatus, type BeatStatus } from '../../assistant/bus'
import { chipsFor, respond, type FretSuggestion, type Mood } from '../../assistant/engine'
import { askLive, probeLive, type LiveState } from '../../assistant/live'
import { ASSISTANT_NAME, GREETING } from '../../assistant/persona'
import { getGenre } from '../../beatmaker/genres'
import { presetCatalog } from '../../beatmaker/presets/catalog'
import { NOTE_NAMES } from '../../beatmaker/theory'
import { isFeatureEnabled } from '../../lib/features'
import { hrefFor, type Route } from '../../lib/route'
import { findVocalFxPreset } from '../../practice/vocalFx'
import { analyzeStoredTake, getTakes, ingestTake, subscribeTakes, updateTakeSettings } from '../../takes/store'
import { StatusBadge } from '../workstation/StatusBadge'
import { FretBot } from './FretBot'
import { FretRecorder } from './FretRecorder'

interface ChatMessage {
  id: number
  from: 'user' | 'bot'
  text: string
  live?: boolean
  pending?: boolean
  suggestions?: FretSuggestion[]
}

const STORAGE_KEY = 'riffmancer.assistant.messages'

function loadMessages(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as ChatMessage[]).filter((message) => !message.pending).slice(-40) : []
  } catch {
    return []
  }
}

const SUBTITLE: Record<LiveState, string> = {
  checking: 'Tuning up…',
  live: 'Live AI available · text only when needed',
  offline: 'Built-in brain · runs locally with no network',
}

/**
 * Collapsible Fret + Recorder dock tray.
 * In Workstation Shell mode both collapse to one compact dock button each so they never obscure primary controls.
 */
export function ChatBar({ route, collapsible = false }: { route: Route; collapsible?: boolean }) {
  const [open, setOpen] = useState(false)
  const [recorderOpen, setRecorderOpen] = useState(false)
  const [takesOpen, setTakesOpen] = useState(false)
  const [takeCount, setTakeCount] = useState(() => getTakes().length)
  const [messages, setMessages] = useState<ChatMessage[]>(loadMessages)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState<{ mood: Mood; until: number }>()
  const [beat, setBeat] = useState<BeatStatus>(getBeatStatus)
  const [live, setLive] = useState<LiveState>('checking')
  const nextId = useRef(Date.now())
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const recorderEnabled = isFeatureEnabled('fretRecorder')

  const setChatOpen = useCallback((next: boolean | ((current: boolean) => boolean)) => {
    setOpen((current) => {
      const value = typeof next === 'function' ? next(current) : next
      if (value) {
        setTakesOpen(false)
        setRecorderOpen(false)
      }
      return value
    })
  }, [])

  const setRecorderDockOpen = useCallback((next: boolean | ((current: boolean) => boolean)) => {
    setRecorderOpen((current) => {
      const value = typeof next === 'function' ? next(current) : next
      if (value) setOpen(false)
      return value
    })
  }, [])

  const handleTakesOpen = useCallback((next: boolean) => {
    setTakesOpen(next)
    if (next) setOpen(false)
  }, [])

  const [appliedKey, setAppliedKey] = useState<string | null>(null)
  const sendRef = useRef<(raw: string) => Promise<void>>(async () => undefined)

  useEffect(() => subscribeBeatStatus(setBeat), [])
  useEffect(() => subscribeTakes(() => setTakeCount(getTakes().length)), [])
  useEffect(() => {
    const onOpen = (event: Event) => {
      const prompt = (event as CustomEvent<string | undefined>).detail
      setChatOpen(true)
      if (typeof prompt === 'string' && prompt.trim()) {
        void sendRef.current(prompt)
      } else {
        requestAnimationFrame(() => inputRef.current?.focus())
      }
    }
    const onOpenRecorder = () => {
      if (collapsible) setRecorderDockOpen(true)
      else handleTakesOpen(true)
    }
    window.addEventListener(OPEN_ASSISTANT_EVENT, onOpen)
    window.addEventListener(OPEN_RECORDER_EVENT, onOpenRecorder)
    return () => {
      window.removeEventListener(OPEN_ASSISTANT_EVENT, onOpen)
      window.removeEventListener(OPEN_RECORDER_EVENT, onOpenRecorder)
    }
  }, [collapsible, handleTakesOpen, setChatOpen, setRecorderDockOpen])
  useEffect(() => { void probeLive().then((ok) => setLive(ok ? 'live' : 'offline')) }, [])
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(messages.filter((message) => !message.pending).slice(-40))) } catch { /* storage blocked */ }
  }, [messages])
  useEffect(() => { listRef.current?.scrollTo?.({ top: listRef.current.scrollHeight, behavior: 'smooth' }) }, [messages, open])
  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(undefined), Math.max(0, flash.until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [flash])

  const mood: Mood = busy ? 'thinking' : flash ? flash.mood : draft.trim() ? 'listening' : beat.playing ? 'rocking' : 'idle'

  const send = useCallback(async (raw: string) => {
    const text = raw.trim()
    if (!text || busy) return
    setChatOpen(true)
    setDraft('')
    const userMessage: ChatMessage = { id: nextId.current++, from: 'user', text }
    setMessages((current) => [...current, userMessage])
    const status = getBeatStatus()
    const reply = respond(text, { route, beat: status })

    if (reply.unknown && live === 'live') {
      const pendingId = nextId.current++
      setMessages((current) => [...current, { id: pendingId, from: 'bot', text: 'Thinking…', pending: true }])
      setBusy(true)
      try {
        const history = [...messages, userMessage].filter((message) => !message.pending).map((message) => ({ role: message.from === 'user' ? 'user' as const : 'assistant' as const, text: message.text }))
        const genre = getGenre(status.genreId)
        const answer = await askLive(history, {
          page: route,
          genre: genre.name,
          bpm: status.bpm,
          key: `${NOTE_NAMES[status.root]} ${status.scale}`,
          playing: status.playing,
          availablePresets: presetCatalog().map((p) => p.name).slice(0, 24),
        })
        setMessages((current) => current.map((message) => (message.id === pendingId ? { id: pendingId, from: 'bot', text: answer, live: true } : message)))
        setFlash({ mood: 'ready', until: Date.now() + 2400 })
      } catch {
        setMessages((current) => current.map((message) => (message.id === pendingId ? { id: pendingId, from: 'bot', text: reply.text } : message)))
        setFlash({ mood: 'confused', until: Date.now() + 3000 })
      } finally {
        setBusy(false)
      }
      return
    }

    if (reply.navigate && reply.navigate !== route) window.location.hash = hrefFor(reply.navigate)
    if (reply.createSubview) openCreateSubview(reply.createSubview)
    let botText = reply.text
    let botSuggestions = reply.suggestions
    for (const action of reply.actions) {
      if (action.type === 'ingestTake') {
        const latest = getTakes()[0]
        if (!latest) {
          botText = 'No saved takes yet — open the Recorder dock (or say "start recording") first.'
        } else {
          void ingestTake(latest.id, { separate: action.separate })
        }
      } else {
        dispatchBeat(action)
      }
    }

    const wantsVocalAnalysis = (reply.workstationActions ?? []).some((action) => action.type === 'analyzeVocalTake')
    for (const action of reply.workstationActions ?? []) {
      if (action.type === 'applyVocalFx') {
        const targetTake = getTakes().find((t) => t.source === 'mic') ?? getTakes()[0]
        if (targetTake) {
          updateTakeSettings(targetTake.id, { vocalFx: action.recipe })
        }
      }
      dispatchWorkstation(action)
    }

    if (wantsVocalAnalysis) {
      const targetTake = getTakes().find((t) => t.source === 'mic') ?? getTakes()[0]
      if (!targetTake) {
        botText = 'No vocal take recorded yet — hit "Record vocal overdub" in Practice (or open the Recorder dock), sing a phrase, and ask me again!'
      } else {
        try {
          const report = await analyzeStoredTake(targetTake.id, { genreId: status.genreId })
          const pitchLine = report.pitch.lowNote && report.pitch.highNote
            ? `Pitch: ${report.pitch.lowNote}–${report.pitch.highNote} (${report.pitch.meanCentsOffset > 0 ? '+' : ''}${report.pitch.meanCentsOffset}¢ avg)`
            : `Pitch: ${report.pitch.registerLabel}`
          const tips = report.coachingTips.slice(0, 2).map((tip) => `• ${tip}`).join('\n')
          botText = `Analyzed "${targetTake.name}" locally:\n${pitchLine} · Tone: ${report.tone.profile} · Delivery: ${report.delivery.profile} · ${report.phrasing.phraseCount} phrase(s)\n${tips}`
          botSuggestions = report.recommendedFx.map((recipe) => ({ kind: 'vocalFx' as const, recipe }))
        } catch (reason) {
          botText = reason instanceof Error ? `Could not analyze "${targetTake.name}": ${reason.message}` : 'Could not analyze vocal take.'
        }
      }
    }

    setMessages((current) => [...current, { id: nextId.current++, from: 'bot', text: botText, suggestions: botSuggestions }])
    setFlash({ mood: reply.mood, until: Date.now() + (reply.mood === 'confused' ? 3000 : 2400) })
  }, [busy, live, messages, route, setChatOpen])
  sendRef.current = send

  const applySuggestion = (suggestion: FretSuggestion) => {
    if (suggestion.kind === 'preset') {
      dispatchBeat({ type: 'preset', part: suggestion.part, patchName: suggestion.patchName })
      setAppliedKey(`${suggestion.part}:${suggestion.patchName}`)
    } else if (suggestion.kind === 'vocalFx') {
      const targetTake = getTakes().find((t) => t.source === 'mic') ?? getTakes()[0]
      if (targetTake) updateTakeSettings(targetTake.id, { vocalFx: suggestion.recipe })
      dispatchWorkstation({ type: 'applyVocalFx', recipe: suggestion.recipe, takeId: targetTake?.id })
      setAppliedKey(`fx:${suggestion.recipe.id}`)
    } else {
      dispatchWorkstation({ type: 'stemPreset', presetId: suggestion.presetId })
      setAppliedKey(`stem:${suggestion.presetId}`)
    }
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation()
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(draft) }
    if (event.key === 'Escape') { setChatOpen(false); inputRef.current?.blur() }
  }

  const chips = chipsFor(route, beat)

  const chatPanel = (
    <section aria-label={`Chat with ${ASSISTANT_NAME}`} className="flex max-h-[min(52dvh,500px)] flex-col overflow-hidden rounded-[20px] border border-foreground/15 bg-surface shadow-[0_24px_64px_rgba(0,0,0,0.65)]">
      <header className="flex flex-wrap items-center gap-2.5 border-b border-foreground/10 px-4 py-3">
        <FretBot mood={mood} size={36} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-sm font-black uppercase tracking-wider text-foreground">{ASSISTANT_NAME}</p>
            {live !== 'checking' && <StatusBadge status={live === 'live' ? 'cloud-assisted' : 'ready-locally'} />}
          </div>
          <p className="truncate text-[11px] text-foreground/50">{SUBTITLE[live]}</p>
        </div>
        <button type="button" onClick={() => setMessages([])} className="rounded-full px-3 py-1.5 text-[11px] font-bold text-foreground/55 hover:bg-foreground/5 hover:text-foreground">New chat</button>
        <button type="button" aria-label="Collapse chat" onClick={() => setChatOpen(false)} className="grid h-8 w-8 place-items-center rounded-full text-foreground/60 hover:bg-foreground/5 hover:text-foreground">▾</button>
      </header>
      {live === 'live' && (
        <p className="border-b border-foreground/10 bg-sky-500/5 px-4 py-1.5 text-[11px] text-sky-200/80">
          Deterministic band commands stay local. Cloud fallback sends chat text only — project audio never leaves this device.
        </p>
      )}
      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex gap-3">
            <FretBot mood="ready" size={28} still />
            <p className="max-w-[85%] rounded-xl rounded-bl-sm border border-foreground/10 bg-background/60 px-3 py-2 text-sm leading-6 text-foreground/85">{GREETING}</p>
          </div>
        )}
        {messages.map((message) => message.from === 'user' ? (
          <div key={message.id} className="flex justify-end">
            <p className="max-w-[85%] whitespace-pre-wrap rounded-xl rounded-br-sm bg-primary px-3 py-2 text-sm font-semibold leading-6 text-background">{message.text}</p>
          </div>
        ) : (
          <div key={message.id} className="flex gap-3">
            <FretBot mood={message.pending ? 'thinking' : 'idle'} size={28} still />
            <div className={`max-w-[88%] rounded-xl rounded-bl-sm border border-foreground/10 bg-background/60 px-3 py-2 text-sm leading-6 ${message.pending ? 'text-foreground/45' : 'text-foreground/85'}`}>
              {message.live && <span className="mb-1 inline-block rounded-full border border-sky-400/40 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-sky-200">Cloud-assisted</span>}
              <p className="whitespace-pre-wrap">{message.text}</p>
              {message.suggestions && message.suggestions.length > 0 && (
                <div className="mt-2.5 space-y-1.5" aria-label="Preset suggestions">
                  {message.suggestions.map((suggestion, idx) => {
                    if (suggestion.kind === 'preset') {
                      const key = `${suggestion.part}:${suggestion.patchName}`
                      const isApplied = appliedKey === key
                      return (
                        <div key={`${key}-${idx}`} className="flex items-center justify-between gap-2 rounded-xl border border-foreground/15 bg-surface px-2.5 py-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-black text-foreground">{suggestion.patchName}</span>
                              <span className="rounded-full bg-primary/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-primary">{suggestion.part}</span>
                            </div>
                            <p className="truncate text-[11px] text-foreground/55">{suggestion.summary}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => applySuggestion(suggestion)}
                              className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                                isApplied
                                  ? 'bg-secondary text-background'
                                  : 'bg-primary text-background hover:bg-secondary'
                              }`}
                            >
                              {isApplied ? 'Applied ✓' : 'Apply'}
                            </button>
                            <button
                              type="button"
                              aria-label={`Undo ${suggestion.part} preset`}
                              onClick={() => { dispatchBeat({ type: 'undoPreset', part: suggestion.part }); setAppliedKey(null) }}
                              className="rounded-full border border-foreground/15 px-2 py-1 text-[10px] font-bold text-foreground/60 hover:text-foreground"
                            >
                              Undo
                            </button>
                          </div>
                        </div>
                      )
                    }
                    if (suggestion.kind === 'vocalFx') {
                      const key = `fx:${suggestion.recipe.id}`
                      const isApplied = appliedKey === key
                      return (
                        <div key={`${key}-${idx}`} className="flex items-center justify-between gap-2 rounded-xl border border-foreground/15 bg-surface px-2.5 py-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-black text-foreground">{suggestion.recipe.label}</span>
                              <span className="rounded-full bg-secondary/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-secondary">Vocal FX</span>
                            </div>
                            <p className="truncate text-[11px] text-foreground/55">{suggestion.recipe.description}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => applySuggestion(suggestion)}
                              className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                                isApplied ? 'bg-secondary text-background' : 'bg-primary text-background hover:bg-secondary'
                              }`}
                            >
                              {isApplied ? 'Applied ✓' : 'Apply FX'}
                            </button>
                            <button
                              type="button"
                              aria-label="Reset vocal FX to raw"
                              onClick={() => {
                                const raw = findVocalFxPreset('raw')
                                const targetTake = getTakes().find((t) => t.source === 'mic') ?? getTakes()[0]
                                if (targetTake) updateTakeSettings(targetTake.id, { vocalFx: raw })
                                dispatchWorkstation({ type: 'applyVocalFx', recipe: raw, takeId: targetTake?.id })
                                setAppliedKey(null)
                              }}
                              className="rounded-full border border-foreground/15 px-2 py-1 text-[10px] font-bold text-foreground/60 hover:text-foreground"
                            >
                              Dry
                            </button>
                          </div>
                        </div>
                      )
                    }
                    const key = `stem:${suggestion.presetId}`
                    const isApplied = appliedKey === key
                    return (
                      <div key={`${key}-${idx}`} className="flex items-center justify-between gap-2 rounded-xl border border-foreground/15 bg-surface px-2.5 py-2">
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-black text-foreground">{suggestion.label}</span>
                          <p className="truncate text-[11px] text-foreground/55">{suggestion.description}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => applySuggestion(suggestion)}
                          className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                            isApplied ? 'bg-secondary text-background' : 'bg-primary text-background hover:bg-secondary'
                          }`}
                        >
                          {isApplied ? 'Applied ✓' : 'Apply'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 gap-2 overflow-x-auto border-t border-foreground/10 px-4 py-2.5">
        {chips.map((chip) => (
          <button key={chip} type="button" onClick={() => void send(chip)} className="shrink-0 rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/70 hover:border-primary hover:bg-primary hover:text-background">{chip}</button>
        ))}
      </div>
      {collapsible && (
        <div className="flex items-end gap-2 border-t border-foreground/10 bg-background/70 px-3 py-2">
          <label className="sr-only" htmlFor="fret-input">Message {ASSISTANT_NAME}</label>
          <textarea
            id="fret-input"
            ref={inputRef}
            rows={1}
            value={draft}
            placeholder={`Ask ${ASSISTANT_NAME}: "make a metal beat", "faster", "add a fill"…`}
            onChange={(event) => { setDraft(event.target.value); event.target.style.height = 'auto'; event.target.style.height = `${Math.min(120, event.target.scrollHeight)}px` }}
            onKeyDown={onKeyDown}
            onKeyUp={(event) => event.stopPropagation()}
            className="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-2 text-base text-foreground placeholder:text-foreground/35 focus:outline-none sm:text-sm"
          />
          <button type="button" onClick={() => void send(draft)} disabled={!draft.trim() || busy} aria-label="Send" className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-primary text-lg font-black text-background transition hover:bg-secondary disabled:opacity-40">↑</button>
        </div>
      )}
    </section>
  )

  if (collapsible) {
    return (
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-[calc(100vw-24px)] flex-col items-end gap-2" aria-label="Workstation docks">
        {open && (
          <div className="pointer-events-auto w-[min(460px,calc(100vw-24px))]">
            {chatPanel}
          </div>
        )}

        {recorderEnabled && (
          <div
            className={recorderOpen ? 'pointer-events-auto w-[min(460px,calc(100vw-24px))]' : 'hidden'}
            aria-hidden={!recorderOpen}
          >
            <div className="mb-1 flex items-center justify-between rounded-t-[20px] border border-b-0 border-foreground/15 bg-surface px-4 py-2">
              <span className="font-display text-xs font-black uppercase tracking-wider text-foreground">Recorder dock</span>
              <button
                type="button"
                aria-label="Close recorder panel"
                onClick={() => setRecorderDockOpen(false)}
                className="grid h-7 w-7 place-items-center rounded-full text-foreground/60 hover:bg-foreground/5 hover:text-foreground"
              >
                ▾
              </button>
            </div>
            <FretRecorder route={route} beat={beat} takesOpen={takesOpen} onTakesOpenChange={handleTakesOpen} />
          </div>
        )}

        <div className="pointer-events-auto flex items-center gap-2">
          {recorderEnabled && (
            <button
              type="button"
              onClick={() => setRecorderDockOpen((value) => !value)}
              aria-expanded={recorderOpen}
              aria-label={recorderOpen ? 'Collapse Recorder dock' : 'Open Recorder dock'}
              className={`inline-flex h-11 items-center gap-2 rounded-full border px-4 text-xs font-black uppercase tracking-wider shadow-[0_12px_30px_rgba(0,0,0,0.55)] backdrop-blur transition ${
                beat.recording
                  ? 'border-red-500/60 bg-red-500 text-white'
                  : recorderOpen
                    ? 'border-primary bg-primary text-background'
                    : 'border-foreground/20 bg-surface/95 text-foreground hover:border-primary hover:text-primary'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${beat.recording ? 'animate-pulse bg-white motion-reduce:animate-none' : recorderOpen ? 'bg-background' : 'bg-red-400'}`} />
              <span>{beat.recording ? 'Recording' : 'Recorder'}</span>
              {takeCount > 0 && (
                <span className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${recorderOpen || beat.recording ? 'bg-black/20 text-current' : 'bg-foreground/10 text-foreground/75'}`}>
                  {takeCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setChatOpen((value) => {
                const next = !value
                if (next) requestAnimationFrame(() => inputRef.current?.focus())
                return next
              })
            }}
            aria-expanded={open}
            aria-label={open ? `Collapse ${ASSISTANT_NAME} dock` : `Open ${ASSISTANT_NAME} dock`}
            className={`inline-flex h-11 items-center gap-2 rounded-full border pl-2 pr-4 text-xs font-black uppercase tracking-wider shadow-[0_12px_30px_rgba(0,0,0,0.55)] backdrop-blur transition ${
              open
                ? 'border-primary bg-primary text-background'
                : 'border-primary/40 bg-surface/95 text-foreground hover:border-primary hover:text-primary'
            }`}
          >
            <FretBot mood={mood} size={28} />
            <span>{ASSISTANT_NAME}</span>
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="chat-bar fixed bottom-4 left-1/2 z-50 w-[min(760px,calc(100vw-24px))] -translate-x-1/2">
      {open && <div className="mb-2.5">{chatPanel}</div>}
      {recorderEnabled && (
        <FretRecorder route={route} beat={beat} takesOpen={takesOpen} onTakesOpenChange={handleTakesOpen} />
      )}
      <div className="flex items-end gap-2 rounded-[28px] border border-foreground/20 bg-surface px-3 py-2 shadow-[0_18px_48px_rgba(0,0,0,0.55)] focus-within:border-primary">
        <button type="button" onClick={() => setChatOpen((value) => !value)} aria-label={open ? `Hide ${ASSISTANT_NAME}` : `Talk to ${ASSISTANT_NAME}`} aria-expanded={open} className="-mt-4 shrink-0 drop-shadow-[0_6px_10px_rgba(0,0,0,0.5)]">
          <FretBot mood={mood} size={42} />
        </button>
        <button type="button" onClick={() => setChatOpen((value) => !value)} aria-hidden="true" tabIndex={-1} className="hidden h-9 w-6 shrink-0 text-foreground/45 hover:text-foreground sm:block">{open ? '▾' : '▴'}</button>
        <label className="sr-only" htmlFor="fret-input">Message {ASSISTANT_NAME}</label>
        <textarea
          id="fret-input"
          ref={inputRef}
          rows={1}
          value={draft}
          placeholder={`Ask ${ASSISTANT_NAME}: "make a metal beat", "faster", "add a fill"…`}
          onChange={(event) => { setDraft(event.target.value); event.target.style.height = 'auto'; event.target.style.height = `${Math.min(160, event.target.scrollHeight)}px` }}
          onKeyDown={onKeyDown}
          onKeyUp={(event) => event.stopPropagation()}
          onFocus={() => { if (messages.length === 0) setChatOpen(true) }}
          className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-2 text-base text-foreground placeholder:text-foreground/35 focus:outline-none sm:text-sm"
        />
        <button type="button" onClick={() => void send(draft)} disabled={!draft.trim() || busy} aria-label="Send" className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-primary text-lg font-black text-background transition hover:bg-secondary disabled:opacity-40">↑</button>
      </div>
    </div>
  )
}
