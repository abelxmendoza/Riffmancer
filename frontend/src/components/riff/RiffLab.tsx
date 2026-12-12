import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dispatchSongRiff, registerRiffPromptHandler } from '../../assistant/bus'
import { GENRES, getGenre } from '../../beatmaker/genres'
import { NOTE_NAMES, SCALES } from '../../beatmaker/theory'
import { cleanUp, keyName, pickLine, regrid, sortNotes, soundsLikeBass, type RawNote, type Riff } from '../../riff/notes'
import { makeBetter, nextParts, riffProgression, variations, type NextPart, type Variation } from '../../riff/improve'
import { respondRiff, type RiffCommand } from '../../riff/riffBrain'
import { fingerRiff, getTuning, noteNames, renderTab, suggestTuning, TUNINGS } from '../../riff/tab'
import { instrumentsFor } from '../../song/instruments'
import { newSeed, seededRandom } from '../../song/random'
import { FretBot } from '../assistant/FretBot'
import { PianoRoll } from './PianoRoll'
import type { RiffPreview } from '../../riff/riffPlayer'

const MAX_RECORD = 60
const SAVE_KEY = 'riffmancer:riff-lab'

type Line = 'all' | 'top' | 'bottom'
type Stage =
  | { kind: 'idle' }
  | { kind: 'recording'; seconds: number }
  | { kind: 'working'; text: string; progress?: number }
  | { kind: 'error'; message: string }

interface Source { raw: RawNote[]; label: string; url?: string }
interface Chat { id: number; from: 'you' | 'fret'; text: string; list?: string[] }
type Idea = { id: string; name: string; description: string; riff: Riff; kind: 'variation' | 'next' }

const PREVIEW_INSTRUMENTS = [...instrumentsFor('lead', true), ...instrumentsFor('bass', true)].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index)

function load(): { riff?: Riff; instrument?: string; tuning?: string } {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

const defaultInstrument = (riff: Riff) => (soundsLikeBass(riff) ? 'electric_bass_finger' : 'overdriven_guitar')

/**
 * The Riff Lab: play or upload a riff (or any song or sound), get it back as notes and tabs,
 * then ask Fret to clean it up, make it better, vary it, or suggest the next part of the song.
 */
export function RiffLab() {
  const saved = useMemo(load, [])
  const [stage, setStage] = useState<Stage>({ kind: 'idle' })
  const [source, setSource] = useState<Source>()
  const [line, setLine] = useState<Line>('all')
  const [riff, setRiff] = useState<Riff | undefined>(saved.riff)
  const [undo, setUndo] = useState<Riff[]>([])
  const [instrument, setInstrument] = useState(saved.instrument ?? 'overdriven_guitar')
  const [tuningId, setTuningId] = useState(saved.tuning ?? 'standard')
  const [genre, setGenre] = useState<string>('')
  const [ideas, setIdeas] = useState<Idea[]>([])
  const [ideasTitle, setIdeasTitle] = useState('')
  const [playing, setPlaying] = useState<string>()
  const [playhead, setPlayhead] = useState<number>()
  const [click, setClick] = useState(false)
  const [chat, setChat] = useState<Chat[]>([])
  const [draft, setDraft] = useState('')
  const [copied, setCopied] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const recorder = useRef<{ media: MediaRecorder; stream: MediaStream; timer: number } | undefined>(undefined)
  const preview = useRef<RiffPreview | undefined>(undefined)
  const nextId = useRef(1)
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify({ riff, instrument, tuning: tuningId })) } catch { /* private mode */ }
  }, [riff, instrument, tuningId])

  useEffect(() => () => {
    preview.current?.dispose()
    const current = recorder.current
    if (current) { window.clearInterval(current.timer); current.stream.getTracks().forEach((track) => track.stop()) }
  }, [])

  const say = useCallback((text: string, list?: string[]) => setChat((current) => [...current.slice(-30), { id: nextId.current++, from: 'fret', text, list }]), [])

  const player = useCallback(async () => {
    if (!preview.current) {
      const { RiffPreview } = await import('../../riff/riffPlayer')
      preview.current = new RiffPreview()
    }
    return preview.current
  }, [])

  const stop = useCallback(() => {
    preview.current?.stop()
    setPlaying(undefined)
    setPlayhead(undefined)
  }, [])

  const play = useCallback(async (target: Riff, id: string, loop = true) => {
    try {
      const engine = await player()
      setPlaying(id)
      await engine.play(target, instrument, {
        loop,
        click,
        onStep: (step) => { if (id === 'main') setPlayhead(step) },
        onEnd: () => { setPlaying(undefined); setPlayhead(undefined) },
      })
    } catch (reason) {
      setPlaying(undefined)
      say(reason instanceof Error ? reason.message : 'The preview could not play.')
    }
  }, [click, instrument, player, say])

  /** Replaces the riff, keeping the old one for undo. */
  const commit = useCallback((next: Riff, keepIdeas = false) => {
    stop()
    setRiff((current) => {
      if (current) setUndo((stack) => [...stack.slice(-20), current])
      return next
    })
    if (!keepIdeas) setIdeas([])
  }, [stop])

  const fromRaw = useCallback((raw: RawNote[], which: Line, label: string) => {
    const result = cleanUp(pickLine(raw, which))
    const bass = soundsLikeBass(result.riff)
    const tuning = suggestTuning(result.riff, bass ? 'bass' : 'guitar')
    commit(result.riff)
    setTuningId(tuning.id)
    setInstrument(defaultInstrument(result.riff))
    const tempoNote = result.tempoConfidence < 0.3 ? ' The tempo is a guess: if it feels twice too fast or slow, hit ½× or 2×.' : ''
    say(`🎸 Got it from ${label}: ${result.riff.notes.length} notes, ${result.riff.bars} ${result.riff.bars === 1 ? 'bar' : 'bars'}, about ${result.riff.bpm} BPM in ${keyName(result.riff.root, result.riff.scale)}. Tab is for ${tuning.name.toLowerCase()}.${tempoNote}`, result.changes)
  }, [commit, say])

  const transcribe = useCallback(async (blob: Blob, label: string) => {
    stop()
    setStage({ kind: 'working', text: 'Loading the note finder (first time only)…' })
    try {
      const { transcribeAudio } = await import('../../riff/transcribe')
      setStage({ kind: 'working', text: `Listening to ${label}…`, progress: 0 })
      const result = await transcribeAudio(blob, { onProgress: (progress) => setStage({ kind: 'working', text: `Listening to ${label}…`, progress }) })
      if (source?.url) URL.revokeObjectURL(source.url)
      const url = URL.createObjectURL(blob)
      setSource({ raw: result.notes, label, url })
      // A full song has many instruments: start with the tune on top, which is usually what people want.
      const busy = result.notes.length / Math.max(1, result.seconds) > 9
      const which: Line = busy ? 'top' : 'all'
      setLine(which)
      fromRaw(result.notes, which, label)
      if (busy) say('That sounds like a full song with lots going on, so I kept just the tune on top. Switch to "Bass line" or "Everything" above the notes.')
      setStage({ kind: 'idle' })
    } catch (reason) {
      const message = reason instanceof Error && /hear any notes|short/.test(reason.message)
        ? reason.message
        : "I couldn't read that audio. Try an MP3, WAV or M4A, or record again a little louder."
      setStage({ kind: 'error', message })
    }
  }, [fromRaw, say, source?.url, stop])

  const stopRecording = useCallback(() => {
    const current = recorder.current
    if (!current) return
    recorder.current = undefined
    window.clearInterval(current.timer)
    if (current.media.state !== 'inactive') current.media.stop()
  }, [])

  const startRecording = useCallback(async () => {
    stop()
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStage({ kind: 'error', message: "This browser can't record. Try Chrome, Edge, Firefox or Safari, or upload a file." })
      return
    }
    try {
      // Voice clean-up would smear the notes, so the browser's processing is off.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      const media = new MediaRecorder(stream)
      const chunks: Blob[] = []
      let seconds = 0
      const started = performance.now()
      media.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        if ((performance.now() - started) / 1000 < 1.5) { setStage({ kind: 'error', message: 'That was too short. Play at least a couple of seconds.' }); return }
        void transcribe(new Blob(chunks, { type: media.mimeType }), 'your recording')
      }
      const timer = window.setInterval(() => {
        seconds += 1
        setStage({ kind: 'recording', seconds })
        if (seconds >= MAX_RECORD) stopRecording()
      }, 1000)
      recorder.current = { media, stream, timer }
      media.start()
      setStage({ kind: 'recording', seconds: 0 })
    } catch {
      setStage({ kind: 'error', message: 'Microphone access was blocked. Allow the mic for this site, or upload a file instead.' })
    }
  }, [stop, stopRecording, transcribe])

  const showVariations = useCallback((base: Riff) => {
    const list = variations(base, seededRandom(newSeed()), 4)
    setIdeas(list.map((item: Variation) => ({ ...item, kind: 'variation' })))
    setIdeasTitle('Variations of your riff')
  }, [])

  const showNext = useCallback((base: Riff, kind?: NextPart['kind']) => {
    const parts = nextParts(base, seededRandom(newSeed()), genre || undefined)
    const chosen = kind ? parts.filter((part) => part.kind === kind) : parts
    setIdeas(chosen.map((part) => ({ id: `next-${part.kind}`, name: part.name, description: part.why, riff: part.riff, kind: 'next' })))
    setIdeasTitle(kind ? 'An idea for the next part' : 'What could come next')
  }, [genre])

  const buildSong = useCallback((base: Riff, genreId?: string) => {
    stop()
    const pickGenre = genreId || genre || undefined
    const part = soundsLikeBass(base) ? 'bass' : 'lead'
    dispatchSongRiff({
      genre: pickGenre,
      bpm: Math.max(60, Math.min(240, base.bpm)),
      root: base.root,
      scale: base.scale,
      instrument,
      progression: riffProgression(base),
      riff: { part, steps: base.bars * 16, notes: base.notes.map((note) => ({ step: note.step, length: note.length, midi: note.midi, velocity: Math.max(0.05, Math.min(1, note.velocity)) })) },
    })
    window.location.hash = '#/create'
  }, [genre, instrument, stop])

  const run = useCallback((command: RiffCommand) => {
    const current = riff
    switch (command.type) {
      case 'record': void startRecording(); return
      case 'upload': fileInput.current?.click(); return
      case 'play': if (current) void play(current, 'main'); return
      case 'stop': stop(); return
      case 'midi':
        if (current) void import('../../riff/midi').then(({ riffToMidi }) => download('riffmancer-riff.mid', riffToMidi(current) as BlobPart, 'audio/midi'))
        return
      case 'undo': {
        const previous = undo[undo.length - 1]
        if (!previous) { say('Nothing to undo yet.'); return }
        stop()
        setUndo((stack) => stack.slice(0, -1))
        setRiff(previous)
        return
      }
      default: break
    }
    if (!current) return
    switch (command.type) {
      case 'clean': {
        if (!source) { say('This riff is already on the grid. Record it again and I can clean up the new take.'); return }
        const result = cleanUp(pickLine(source.raw, line))
        commit(result.riff)
        say('🧹 Cleaned up the take:', result.changes.length ? result.changes : ['It was already tight. Nothing to fix.'])
        return
      }
      case 'better': {
        const genreId = command.genre ?? (genre || undefined)
        if (command.genre) setGenre(command.genre)
        const result = makeBetter(current, genreId)
        commit(result.riff)
        say(`✨ Made it better${genreId ? ` for ${getGenre(genreId).name}` : ''}. Undo if you liked yours more:`, result.changes)
        void play(result.riff, 'main')
        return
      }
      case 'variations': showVariations(current); return
      case 'next': showNext(current, command.kind); return
      case 'tempo': {
        const bpm = Math.max(40, Math.min(300, Math.round(command.bpm ?? current.bpm + (command.delta ?? 0))))
        commit({ ...current, bpm }, true)
        return
      }
      case 'regrid': commit(regrid(current, command.factor), true); return
      case 'transpose': {
        const shift = command.semitones ?? (() => {
          const up = (((command.root ?? current.root) - current.root) % 12 + 12) % 12
          return up > 6 ? up - 12 : up
        })()
        commit({ ...current, root: (((current.root + shift) % 12) + 12) % 12, notes: current.notes.map((note) => ({ ...note, midi: note.midi + shift })) }, true)
        return
      }
      case 'tuning': setTuningId(command.id); return
      case 'instrument': setInstrument(command.id); return
      case 'song': buildSong(current, command.genre); return
      case 'line': {
        if (!source) { say('That works on a recording. Record or upload one first.'); return }
        setLine(command.which)
        const result = cleanUp(pickLine(source.raw, command.which))
        commit(result.riff)
        return
      }
      default: break
    }
  }, [buildSong, commit, genre, line, play, riff, say, showNext, showVariations, source, startRecording, stop, undo])

  const ask = useCallback((text: string) => {
    const trimmed = text.trim()
    if (!trimmed) return
    setChat((current) => [...current.slice(-30), { id: nextId.current++, from: 'you', text: trimmed }])
    const reply = respondRiff(trimmed, Boolean(riff))
    const quiet = reply.commands.some((command) => command.type === 'better' || command.type === 'clean')
    if (!quiet) say(reply.text)
    reply.commands.forEach(run)
  }, [riff, run, say])

  const askRef = useRef(ask)
  askRef.current = ask
  useEffect(() => registerRiffPromptHandler((text) => askRef.current(text)), [])

  const tuning = getTuning(tuningId)
  const tab = useMemo(() => (riff ? fingerRiff(riff, tuning) : undefined), [riff, tuning])
  const tabText = useMemo(() => (riff && tab ? renderTab(tab, riff.bars) : ''), [riff, tab])
  const busy = stage.kind === 'working' || stage.kind === 'recording'

  const quickAsks = riff
    ? ['Clean it up', 'Make it better', 'Make it heavier', 'Give me variations', 'What should I play after this?', 'Build a song around it']
    : ['Record my guitar', 'Upload a song and tab it']

  return (
    <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <main className="min-w-0 space-y-5">
        <section className="rounded-3xl border border-foreground/10 bg-surface p-5">
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-primary">Riff Lab</p>
          <h1 className="mt-1 font-display text-2xl font-black text-foreground sm:text-3xl">Play it. Fret writes it down.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/65">
            Record your guitar, bass, keys or voice, or upload any recording or song. You get the notes and tabs back, cleaned up, plus ideas for what to play next. It all runs in this browser.
          </p>
          {stage.kind === 'error' && <p role="alert" className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-200">{stage.message}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {stage.kind === 'recording' ? (
              <>
                <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
                <span className="font-mono text-sm text-foreground/75">Recording… {stage.seconds}s</span>
                <button type="button" onClick={stopRecording} className="rounded-full bg-primary px-4 py-2 text-sm font-black text-background hover:brightness-110">■ Done</button>
              </>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => void startRecording()} className="rounded-full bg-primary px-5 py-2.5 text-sm font-black text-background hover:brightness-110 disabled:opacity-40">● Record</button>
                <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="rounded-full border border-primary/60 px-5 py-2.5 text-sm font-black text-primary hover:bg-primary hover:text-background disabled:opacity-40">Upload audio</button>
                <span className="text-xs text-foreground/50">Up to {MAX_RECORD} s. One instrument at a time works best.</span>
              </>
            )}
          </div>
          {stage.kind === 'working' && (
            <div className="mt-4" role="status">
              <p className="text-sm text-foreground/75">{stage.text}</p>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-foreground/10">
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.round((stage.progress ?? 0.05) * 100)}%` }} />
              </div>
            </div>
          )}
          <input ref={fileInput} type="file" accept="audio/*,video/mp4" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void transcribe(file, `"${file.name.replace(/\.[a-z0-9]+$/i, '')}"`) }} />
        </section>

        {riff && (
          <section aria-label="Your riff" className="space-y-4 rounded-3xl border border-foreground/10 bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black text-foreground">Your riff</h2>
                <p className="text-xs text-foreground/60">{keyName(riff.root, riff.scale)} · {riff.bpm} BPM · {riff.bars} {riff.bars === 1 ? 'bar' : 'bars'} · {riff.notes.length} notes</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {playing === 'main'
                  ? <button type="button" onClick={stop} className="rounded-full bg-secondary px-4 py-2 text-xs font-black text-background">■ Stop</button>
                  : <button type="button" onClick={() => void play(riff, 'main')} className="rounded-full bg-primary px-4 py-2 text-xs font-black text-background hover:brightness-110">▶ Play</button>}
                {source?.url && <button type="button" onClick={() => { stop(); const element = audio.current; if (element) { element.currentTime = 0; void element.play() } }} className="rounded-full border border-foreground/15 px-3 py-2 text-xs font-bold text-foreground/75 hover:bg-foreground/5">Hear the original</button>}
                <label className="flex items-center gap-1.5 text-xs text-foreground/70"><input type="checkbox" checked={click} onChange={(event) => setClick(event.target.checked)} className="accent-[var(--color-primary)]" /> Click</label>
                <button type="button" disabled={!undo.length} onClick={() => run({ type: 'undo' })} className="rounded-full border border-foreground/15 px-3 py-2 text-xs font-bold text-foreground/75 hover:bg-foreground/5 disabled:opacity-35">↩ Undo</button>
              </div>
            </div>
            {source?.url && <audio ref={audio} src={source.url} className="hidden" />}

            <PianoRoll riff={riff} playhead={playing === 'main' ? playhead : undefined} />

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-foreground/70">Sound
                <select value={instrument} onChange={(event) => setInstrument(event.target.value)} className="rounded-lg border border-foreground/15 bg-background px-2 py-1.5 text-foreground">
                  {PREVIEW_INSTRUMENTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <span className="text-foreground/40">|</span>
              <span className="text-foreground/70">Tempo</span>
              <button type="button" onClick={() => run({ type: 'tempo', delta: -5 })} className="rounded-lg border border-foreground/15 px-2 py-1 font-bold" aria-label="Slower">−</button>
              <span className="w-14 text-center font-mono">{riff.bpm}</span>
              <button type="button" onClick={() => run({ type: 'tempo', delta: 5 })} className="rounded-lg border border-foreground/15 px-2 py-1 font-bold" aria-label="Faster">+</button>
              <button type="button" onClick={() => run({ type: 'regrid', factor: 0.5 })} className="rounded-lg border border-foreground/15 px-2 py-1 font-bold" title="Count it half as fast">½×</button>
              <button type="button" onClick={() => run({ type: 'regrid', factor: 2 })} className="rounded-lg border border-foreground/15 px-2 py-1 font-bold" title="Count it twice as fast">2×</button>
              {source && (
                <>
                  <span className="text-foreground/40">|</span>
                  <label className="flex items-center gap-1.5 text-foreground/70">Hear
                    <select value={line} onChange={(event) => run({ type: 'line', which: event.target.value as Line })} className="rounded-lg border border-foreground/15 bg-background px-2 py-1.5 text-foreground">
                      <option value="all">Everything</option>
                      <option value="top">Just the tune</option>
                      <option value="bottom">Just the bass line</option>
                    </select>
                  </label>
                </>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={!source} onClick={() => ask('Clean it up')} title={source ? '' : 'Works on a new recording'} className="rounded-full bg-foreground/10 px-4 py-2 text-xs font-black text-foreground hover:bg-foreground/15 disabled:opacity-40">🧹 Clean it up</button>
              <div className="flex items-center overflow-hidden rounded-full border border-primary/50">
                <button type="button" onClick={() => run({ type: 'better' })} className="bg-primary/15 px-4 py-2 text-xs font-black text-primary hover:bg-primary/25">✨ Make it better</button>
                <label className="sr-only" htmlFor="riff-genre">Style for make it better</label>
                <select id="riff-genre" value={genre} onChange={(event) => setGenre(event.target.value)} className="bg-transparent px-2 py-2 text-xs text-foreground/80">
                  <option value="">any style</option>
                  {GENRES.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </div>
              <button type="button" onClick={() => run({ type: 'variations' })} className="rounded-full bg-foreground/10 px-4 py-2 text-xs font-black text-foreground hover:bg-foreground/15">🎲 Variations</button>
              <button type="button" onClick={() => run({ type: 'next' })} className="rounded-full bg-foreground/10 px-4 py-2 text-xs font-black text-foreground hover:bg-foreground/15">💡 What comes next?</button>
              <button type="button" onClick={() => buildSong(riff)} className="rounded-full bg-secondary px-4 py-2 text-xs font-black text-background hover:brightness-110">🎛️ Build a song around it</button>
            </div>
          </section>
        )}

        {riff && ideas.length > 0 && (
          <section aria-label={ideasTitle} className="rounded-3xl border border-foreground/10 bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-black text-foreground">{ideasTitle}</h2>
              <button type="button" onClick={() => (ideas[0]?.kind === 'next' ? showNext(riff) : showVariations(riff))} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/75 hover:bg-foreground/5">🎲 New ideas</button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {ideas.map((idea) => (
                <article key={idea.id} className="rounded-2xl border border-foreground/10 bg-background/40 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-foreground">{idea.name}</h3>
                      <p className="mt-0.5 text-xs leading-5 text-foreground/60">{idea.description}</p>
                    </div>
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-foreground/45">{idea.riff.bars} {idea.riff.bars === 1 ? 'bar' : 'bars'}</span>
                  </div>
                  <div className="mt-2"><PianoRoll riff={idea.riff} compact label={`${idea.name}: notes`} /></div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {playing === idea.id
                      ? <button type="button" onClick={stop} className="rounded-full bg-secondary px-3 py-1.5 text-xs font-black text-background">■ Stop</button>
                      : <button type="button" onClick={() => void play(idea.riff, idea.id)} className="rounded-full bg-primary px-3 py-1.5 text-xs font-black text-background">▶ Preview</button>}
                    <button type="button" onClick={() => { commit({ ...idea.riff, notes: sortNotes(idea.riff.notes) }); say(idea.kind === 'next' ? `Loaded the ${idea.name.toLowerCase()} as your riff. Undo goes back.` : `Kept "${idea.name}". Undo goes back.`) }} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/80 hover:bg-foreground/5">{idea.kind === 'next' ? 'Open it' : 'Use this'}</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {riff && tab && (
          <section aria-label="Tab and notes" className="rounded-3xl border border-foreground/10 bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-black text-foreground">Tab</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="sr-only" htmlFor="riff-tuning">Tuning</label>
                <select id="riff-tuning" value={tuningId} onChange={(event) => setTuningId(event.target.value)} className="rounded-lg border border-foreground/15 bg-background px-2 py-1.5 text-foreground">
                  {TUNINGS.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                </select>
                <button type="button" onClick={() => { void navigator.clipboard?.writeText(tabText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }} className="rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/80 hover:bg-foreground/5">{copied ? 'Copied' : 'Copy tab'}</button>
                <button type="button" onClick={() => download('riffmancer-tab.txt', `${keyName(riff.root, riff.scale)}, ${riff.bpm} BPM, ${tuning.name}\n\n${tabText}\n\nNotes: ${noteNames(riff)}\n`, 'text/plain')} className="rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/80 hover:bg-foreground/5">Save tab</button>
                <button type="button" onClick={() => run({ type: 'midi' })} className="rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/80 hover:bg-foreground/5">MIDI file</button>
              </div>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-background/70 p-3 font-mono text-[12px] leading-[1.35] text-foreground/90" aria-label={`Tab for ${tuning.name}`}>{tabText}</pre>
            {tab.moved > 0 && <p className="mt-2 text-xs text-foreground/55">{tab.moved} {tab.moved === 1 ? 'note was' : 'notes were'} out of reach for this tuning and moved by an octave.</p>}
            <p className="mt-3 text-xs leading-5 text-foreground/65"><span className="font-bold text-foreground/80">Notes:</span> {noteNames(riff)}</p>
            <p className="mt-1 text-xs text-foreground/50">Chords under the riff: {riffProgression(riff).map((degree) => NOTE_NAMES[(riff.root + SCALES[riff.scale][degree - 1]) % 12]).join(' → ')} (roots)</p>
          </section>
        )}

        {!riff && stage.kind !== 'working' && (
          <section className="grid gap-3 rounded-3xl border border-dashed border-foreground/15 p-6 text-sm text-foreground/65 sm:grid-cols-3">
            <div><p className="font-black text-foreground">1. Play</p><p className="mt-1 text-xs leading-5">A riff on guitar or bass, a melody on keys, or hum it. Or upload a song you're learning.</p></div>
            <div><p className="font-black text-foreground">2. Get it back</p><p className="mt-1 text-xs leading-5">Notes on a grid, tabs for your tuning, a MIDI file for your DAW.</p></div>
            <div><p className="font-black text-foreground">3. Make it more</p><p className="mt-1 text-xs leading-5">Clean it up, make it better, hear variations, and get a chorus, bridge or breakdown built from it.</p></div>
          </section>
        )}
      </main>

      <aside aria-label="Fret" className="flex max-h-[80vh] flex-col rounded-3xl border border-foreground/10 bg-surface p-4 lg:sticky lg:top-24">
        <div className="flex items-center gap-2">
          <FretBot size={36} mood={stage.kind === 'working' ? 'thinking' : 'ready'} />
          <div>
            <p className="text-sm font-black text-foreground">Fret</p>
            <p className="text-[11px] text-foreground/50">Tell me what to do with it</p>
          </div>
        </div>
        <div className="mt-3 min-h-24 flex-1 space-y-2 overflow-y-auto pr-1 text-sm" aria-live="polite">
          {!chat.length && <p className="text-xs leading-5 text-foreground/55">Try "clean it up", "make it heavier", "give me a chorus", "tab it in drop D", "play it on piano" or "build a song around it".</p>}
          {chat.map((message) => (
            <div key={message.id} className={message.from === 'you' ? 'ml-6 rounded-2xl bg-primary/15 px-3 py-2 text-foreground' : 'mr-4 rounded-2xl bg-foreground/[0.06] px-3 py-2 text-foreground/85'}>
              <p className="text-[13px] leading-5">{message.text}</p>
              {message.list && message.list.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs leading-5 text-foreground/70">{message.list.map((item) => <li key={item}>{item}</li>)}</ul>}
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {quickAsks.map((text) => <button key={text} type="button" disabled={busy} onClick={() => ask(text)} className="rounded-full border border-foreground/15 px-2.5 py-1 text-[11px] font-bold text-foreground/70 hover:bg-foreground/5 disabled:opacity-40">{text}</button>)}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); ask(draft); setDraft('') }}>
          <label htmlFor="riff-ask" className="sr-only">Ask Fret</label>
          <input id="riff-ask" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask Fret…" className="min-w-0 flex-1 rounded-full border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground placeholder:text-foreground/40" />
          <button type="submit" className="rounded-full bg-primary px-4 py-2 text-xs font-black text-background">Send</button>
        </form>
      </aside>
    </div>
  )
}
