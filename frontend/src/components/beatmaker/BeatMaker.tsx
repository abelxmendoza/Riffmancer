import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BandSong, Tick } from '../../beatmaker/conductor'
import type { AudioEngine } from '../../beatmaker/engine/AudioEngine'
import type { MixPart, SynthPart } from '../../beatmaker/engine/types'
import {
  FRET_COUNT,
  getTuning,
  mapComputerKeyToFret,
  powerChordForFret,
  resolveFretMidi,
  tuningsFor,
  type FretboardPlayMode,
  type InstrumentView,
  type TuningId,
} from '../../beatmaker/fretboard'
import { getGenre, type DrumVoice, type SynthPatch } from '../../beatmaker/genres'
import { mapComputerKey, mapMidiNote, type KeyboardMode, type PlayAction } from '../../beatmaker/input/keymap'
import { MidiInput, type MidiStatus } from '../../beatmaker/input/midi'
import { ACCENT, chordNotesFor, cloneGrid, cycleVelocity, mutateGrid, NORMAL } from '../../beatmaker/pattern'
import { cyclePreset, findPresetByName } from '../../beatmaker/presets/catalog'
import {
  activatePending,
  discardPending,
  loadSession,
  previewPartVariation,
  previewSongVariation,
  previousArrangement,
  saveSession,
  sessionForGenre,
  type Session,
} from '../../beatmaker/session'
import { chordLabel, NOTE_NAMES, noteName, SCALE_LABELS, SCALES, type ScaleName } from '../../beatmaker/theory'
import { publishBeatStatus, registerBeatHandler, type BeatAction, type SynthTweak } from '../../assistant/bus'
import { normalizeRecordedBlob } from '../../audio/wavEncoder'
import { isFeatureEnabled } from '../../lib/features'
import { addTake, getTakes, ingestTake } from '../../takes/store'
import { projectTransport } from '../../workstation/transport'
import { PauseIcon, PlayIcon } from '../Icons'
import { DrumGrid } from './DrumGrid'
import { DrumPads } from './DrumPads'
import { FretboardView, fretKey } from './FretboardView'
import { GenrePicker } from './GenrePicker'
import { InstrumentTuner } from './InstrumentTuner'
import { KeyboardView } from './KeyboardView'
import { Panel, Slider, Toggle } from './Slider'
import { SynthPanel } from './SynthPanel'

type Held = { action: PlayAction; notes: number[] }
type HeldFret = { channel: 'lead' | 'chords' | 'bass'; notes: number[]; positions: string[]; stringIndex: number }

interface InstrumentPrefs {
  view: InstrumentView
  guitarTuning: TuningId
  bassTuning: TuningId
  playMode: FretboardPlayMode
  fretOffset: number
}

const INSTRUMENT_STORAGE_KEY = 'riffmancer.beatmaker.instrument'
const DEFAULT_INSTRUMENT: InstrumentPrefs = {
  view: 'keyboard',
  guitarTuning: 'guitar-standard',
  bassTuning: 'bass-standard',
  playMode: 'notes',
  fretOffset: 0,
}

function loadInstrumentPrefs(): InstrumentPrefs {
  try {
    const raw = window.localStorage.getItem(INSTRUMENT_STORAGE_KEY)
    if (!raw) return DEFAULT_INSTRUMENT
    const parsed = JSON.parse(raw) as Partial<InstrumentPrefs>
    const view: InstrumentView = parsed.view === 'guitar' || parsed.view === 'bass' || parsed.view === 'keyboard' ? parsed.view : 'keyboard'
    const playMode: FretboardPlayMode = parsed.playMode === 'power' ? 'power' : 'notes'
    const fretOffset = typeof parsed.fretOffset === 'number' ? Math.max(0, Math.min(FRET_COUNT - 9, Math.round(parsed.fretOffset))) : 0
    return {
      view,
      guitarTuning: parsed.guitarTuning?.startsWith('guitar-') ? parsed.guitarTuning : DEFAULT_INSTRUMENT.guitarTuning,
      bassTuning: parsed.bassTuning?.startsWith('bass-') ? parsed.bassTuning : DEFAULT_INSTRUMENT.bassTuning,
      playMode,
      fretOffset,
    }
  } catch {
    return DEFAULT_INSTRUMENT
  }
}

const SPLITS = [48, 60, 72]

export function BeatMaker({ progressiveDisclosure = false }: { progressiveDisclosure?: boolean } = {}) {
  const [session, setSession] = useState<Session>(() => applyPendingGenre(loadSession()))
  const [advancedOpen, setAdvancedOpen] = useState(!progressiveDisclosure)
  const sessionRef = useRef(session)
  sessionRef.current = session
  const genre = getGenre(session.genreId)

  const engineRef = useRef<AudioEngine | undefined>(undefined)
  const enginePromise = useRef<Promise<AudioEngine> | undefined>(undefined)
  const [audioReady, setAudioReady] = useState(false)
  const [audioError, setAudioError] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [tick, setTick] = useState<Tick>()
  const [liveDegree, setLiveDegree] = useState<number>()
  const [fillQueued, setFillQueued] = useState(false)
  const [capture, setCapture] = useState(false)
  const captureRef = useRef(capture)
  captureRef.current = capture
  const [recordingAudio, setRecordingAudio] = useState(false)
  const [recordingStartedAt, setRecordingStartedAt] = useState<number | null>(null)
  const recordingStartedAtRef = useRef<number | null>(null)
  const [synthPart, setSynthPart] = useState<SynthPart>('lead')
  const [midiStatus, setMidiStatus] = useState<MidiStatus>({ state: 'pending' })
  const [activeNotes, setActiveNotes] = useState<Set<number>>(new Set())
  const [activeFretPositions, setActiveFretPositions] = useState<Set<string>>(new Set())
  const [activePads, setActivePads] = useState<Set<DrumVoice>>(new Set())
  const fretboardEnabled = isFeatureEnabled('fretboard')
  const [instrument, setInstrument] = useState<InstrumentPrefs>(() => {
    const loaded = loadInstrumentPrefs()
    return fretboardEnabled ? loaded : { ...loaded, view: 'keyboard' }
  })
  const instrumentRef = useRef(instrument)
  instrumentRef.current = instrument
  const held = useRef(new Map<string, Held>())
  const heldFrets = useRef(new Map<string, HeldFret>())
  /** Keys currently down, including ones pressed before audio finished starting. */
  const pressed = useRef(new Set<string>())

  useEffect(() => { saveSession(session) }, [session])
  useEffect(() => {
    try { window.localStorage.setItem(INSTRUMENT_STORAGE_KEY, JSON.stringify(instrument)) } catch { /* storage blocked */ }
  }, [instrument])

  const updateInstrument = useCallback((changes: Partial<InstrumentPrefs> | ((current: InstrumentPrefs) => InstrumentPrefs)) => {
    setInstrument((current) => (typeof changes === 'function' ? changes(current) : { ...current, ...changes }))
  }, [])

  const update = useCallback((changes: Partial<Session> | ((current: Session) => Partial<Session>)) => {
    setSession((current) => ({ ...current, ...(typeof changes === 'function' ? changes(current) : changes) }))
  }, [])

  const bandSong = useCallback((): BandSong => {
    const current = sessionRef.current
    return { genre: getGenre(current.genreId), grids: current.grids, variation: current.variation, progression: current.progression, root: current.root, scale: current.scale, parts: current.parts }
  }, [])

  /** Audio can only start after a click or key press, so the engine is created on first use. */
  const ensureEngine = useCallback(async (): Promise<AudioEngine> => {
    if (engineRef.current) return engineRef.current
    if (!enginePromise.current) {
      enginePromise.current = (async () => {
        const { AudioEngine } = await import('../../beatmaker/engine/AudioEngine')
        const current = sessionRef.current
        const engine = await AudioEngine.create(bandSong, current.patches, getGenre(current.genreId).sounds.kit, (next) => setTick(next))
        engine.setTempo(current.bpm, current.swing)
        for (const [part, level] of Object.entries(current.levels)) engine.setLevel(part as MixPart, level)
        engineRef.current = engine
        setAudioReady(true)
        return engine
      })().catch((reason: unknown) => {
        enginePromise.current = undefined
        setAudioError(reason instanceof Error ? reason.message : 'Audio could not start in this browser.')
        throw reason
      })
    }
    return enginePromise.current
  }, [bandSong])

  useEffect(() => () => { engineRef.current?.dispose() }, [])

  // Keep the engine in sync with the session.
  useEffect(() => { engineRef.current?.setTempo(session.bpm, session.swing) }, [session.bpm, session.swing, audioReady])
  useEffect(() => {
    engineRef.current?.applyKit(genre.sounds.kit)
    if (genre.sounds.riff) engineRef.current?.applyRiffPatch(genre.sounds.riff)
  }, [genre, audioReady])
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    for (const part of ['bass', 'chords', 'lead'] as SynthPart[]) engine.applyPatch(part, session.patches[part])
  }, [session.patches, audioReady])
  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    for (const [part, level] of Object.entries(session.levels)) engine.setLevel(part as MixPart, level)
  }, [session.levels, audioReady])

  const togglePlay = useCallback(async () => {
    try {
      const engine = await ensureEngine()
      if (engine.playing) {
        engine.stop()
        setPlaying(false)
        setTick(undefined)
        setFillQueued(false)
        projectTransport.notifySourceStopped('band')
      } else {
        projectTransport.notifySourcePlaying('band')
        engine.play()
        setPlaying(true)
      }
    } catch {
      // ensureEngine already reported the error.
    }
  }, [ensureEngine])

  const setDegree = useCallback((degree: number | undefined) => {
    if (engineRef.current) engineRef.current.conductor.liveDegree = degree
    setLiveDegree(degree)
  }, [])

  const flash = useCallback((voice: DrumVoice) => {
    setActivePads((current) => new Set(current).add(voice))
    window.setTimeout(() => setActivePads((current) => { const next = new Set(current); next.delete(voice); return next }), 120)
  }, [])

  const start = useCallback(async (source: string, action: PlayAction, velocity: number) => {
    pressed.current.add(source)
    let engine: AudioEngine
    try { engine = await ensureEngine() } catch { return }
    // The key may have been let go while audio was still starting; don't leave a note stuck on.
    if (action.type !== 'drum' && !pressed.current.has(source)) return
    const current = sessionRef.current
    if (action.type === 'drum') {
      engine.hitDrum(action.voice, velocity)
      flash(action.voice)
      if (captureRef.current && engine.playing) {
        const step = engine.currentStep()
        setSession((now) => {
          const grids = { ...now.grids, [now.variation]: cloneGrid(now.grids[now.variation]) }
          grids[now.variation][action.voice][step] = velocity > 0.85 ? ACCENT : NORMAL
          return { ...now, grids }
        })
      }
      return
    }
    if (action.type === 'chord') {
      setDegree(action.degree)
      if (captureRef.current && engine.playing) {
        const slot = engine.conductor.bar % current.progression.length
        setSession((now) => ({ ...now, progression: now.progression.map((degree, index) => (index === slot ? action.degree : degree)) }))
      }
      const notes = chordNotesFor({ root: current.root, scale: current.scale, degree: action.degree }, getGenre(current.genreId).voicing)
      const bandPlaysChords = engine.playing && current.parts.chords
      if (!bandPlaysChords) engine.pressChord(notes, velocity)
      held.current.set(source, { action, notes: bandPlaysChords ? [] : notes })
      setActiveNotes((now) => new Set([...now, ...notes]))
      return
    }
    engine.pressLead(action.midi, velocity)
    held.current.set(source, { action, notes: [action.midi] })
    setActiveNotes((now) => new Set(now).add(action.midi))
  }, [ensureEngine, flash, setDegree])

  const stop = useCallback((source: string) => {
    pressed.current.delete(source)
    const entry = held.current.get(source)
    if (!entry) return
    held.current.delete(source)
    const engine = engineRef.current
    if (entry.action.type === 'chord') {
      if (entry.notes.length) engine?.releaseChord(entry.notes)
      const notes = chordNotesFor({ root: sessionRef.current.root, scale: sessionRef.current.scale, degree: entry.action.degree }, getGenre(sessionRef.current.genreId).voicing)
      setActiveNotes((now) => { const next = new Set(now); notes.forEach((note) => next.delete(note)); return next })
    } else if (entry.action.type === 'lead') {
      engine?.releaseLead(entry.action.midi)
      const midi = entry.action.midi
      setActiveNotes((now) => { const next = new Set(now); next.delete(midi); return next })
    }
  }, [])

  const stopFret = useCallback((source: string) => {
    pressed.current.delete(source)
    const entry = heldFrets.current.get(source)
    if (!entry) return
    heldFrets.current.delete(source)
    const engine = engineRef.current
    if (entry.channel === 'bass') engine?.releaseBass(entry.notes)
    else if (entry.channel === 'chords') engine?.releaseChord(entry.notes)
    else entry.notes.forEach((midi) => engine?.releaseLead(midi))
    setActiveNotes((now) => { const next = new Set(now); entry.notes.forEach((note) => next.delete(note)); return next })
    setActiveFretPositions((now) => { const next = new Set(now); entry.positions.forEach((pos) => next.delete(pos)); return next })
  }, [])

  const startFret = useCallback(async (source: string, stringIndex: number, fret: number, velocity = 0.85) => {
    pressed.current.add(source)
    let engine: AudioEngine
    try { engine = await ensureEngine() } catch { return }
    if (!pressed.current.has(source)) return

    // Enforce per-string monophony like a real neck: fretting a string replaces any other note on that string.
    for (const [otherSource, entry] of heldFrets.current.entries()) {
      if (otherSource !== source && entry.stringIndex === stringIndex) {
        stopFret(otherSource)
      }
    }

    const current = sessionRef.current
    const prefs = instrumentRef.current
    const activeTuning = getTuning(prefs.view === 'bass' ? prefs.bassTuning : prefs.guitarTuning)
    const isBass = activeTuning.instrument === 'bass'

    if (prefs.playMode === 'power') {
      const shape = powerChordForFret(activeTuning, stringIndex, fret, current.root, current.scale, current.keyboard.scaleLock)
      if (shape.degree !== undefined) {
        setDegree(shape.degree)
        if (captureRef.current && engine.playing) {
          const slot = engine.conductor.bar % current.progression.length
          setSession((now) => ({ ...now, progression: now.progression.map((degree, index) => (index === slot ? shape.degree! : degree)) }))
        }
      }
      const channel = isBass ? 'bass' : 'chords'
      if (isBass) engine.pressBass(shape.notes, velocity)
      else engine.pressChord(shape.notes, velocity)
      const positions = shape.positions.map((pos) => fretKey(pos.stringIndex, pos.fret))
      heldFrets.current.set(source, { channel, notes: shape.notes, positions, stringIndex })
      setActiveNotes((now) => new Set([...now, ...shape.notes]))
      setActiveFretPositions((now) => new Set([...now, ...positions]))
      return
    }

    const midi = resolveFretMidi(activeTuning, stringIndex, fret, current.root, current.scale, current.keyboard.scaleLock)
    const resolvedFret = Math.max(0, Math.min(FRET_COUNT, midi - activeTuning.strings[stringIndex]))
    const posKey = fretKey(stringIndex, resolvedFret)
    const channel = isBass ? 'bass' : 'lead'
    if (isBass) engine.pressBass([midi], velocity)
    else engine.pressLead(midi, velocity)
    heldFrets.current.set(source, { channel, notes: [midi], positions: [posKey], stringIndex })
    setActiveNotes((now) => new Set(now).add(midi))
    setActiveFretPositions((now) => new Set(now).add(posKey))
  }, [ensureEngine, setDegree, stopFret])

  const strumCurrentChord = useCallback(async () => {
    let engine: AudioEngine
    try { engine = await ensureEngine() } catch { return }
    const current = sessionRef.current
    const prefs = instrumentRef.current
    const degree = tick?.degree ?? liveDegree ?? current.progression[0]
    const activeGenre = getGenre(current.genreId)
    const baseNotes = chordNotesFor({ root: current.root, scale: current.scale, degree }, activeGenre.voicing)
    const isBass = prefs.view === 'bass'
    const notes = isBass ? [baseNotes[0] - 12, baseNotes[0] - 5] : baseNotes
    engine.strum(notes, 0.88, isBass ? 'bass' : 'chords')
    setActiveNotes((now) => new Set([...now, ...notes]))
    window.setTimeout(() => {
      setActiveNotes((now) => { const next = new Set(now); notes.forEach((note) => next.delete(note)); return next })
    }, 220)
  }, [ensureEngine, liveDegree, tick?.degree])

  const keymapSettings = useCallback(() => {
    const current = sessionRef.current
    return { ...current.keyboard, root: current.root, scale: current.scale }
  }, [])

  // MIDI keyboards.
  useEffect(() => {
    const midi = new MidiInput((message, deviceId) => {
      const source = `midi:${deviceId}:${message.channel}:${message.note}`
      if (message.kind === 'noteOn') void start(source, mapMidiNote(message.note, message.channel, keymapSettings()), message.velocity)
      else if (message.kind === 'noteOff') stop(source)
    }, setMidiStatus)
    void midi.connect()
    return () => midi.disconnect()
  }, [start, stop, keymapSettings])

  // Computer keyboard fallback and shortcuts.
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
    const down = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return
      if (event.code === 'Space') { event.preventDefault(); void togglePlay(); return }
      const prefs = instrumentRef.current
      if (prefs.view !== 'keyboard') {
        if (event.key === '[') { event.preventDefault(); updateInstrument((cur) => ({ ...cur, fretOffset: Math.max(0, cur.fretOffset - 3) })); return }
        if (event.key === ']') { event.preventDefault(); updateInstrument((cur) => ({ ...cur, fretOffset: Math.min(FRET_COUNT - 9, cur.fretOffset + 3) })); return }
        const activeTuning = getTuning(prefs.view === 'bass' ? prefs.bassTuning : prefs.guitarTuning)
        const position = mapComputerKeyToFret(event.key, activeTuning, prefs.fretOffset)
        if (!position) return
        event.preventDefault()
        void startFret(`key:${event.code}`, position.stringIndex, position.fret, 0.85)
        return
      }
      const action = mapComputerKey(event.key, keymapSettings())
      if (!action) return
      event.preventDefault()
      void start(`key:${event.code}`, action, 0.85)
    }
    const up = (event: KeyboardEvent) => {
      stop(`key:${event.code}`)
      stopFret(`key:${event.code}`)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [start, stop, startFret, stopFret, togglePlay, keymapSettings, updateInstrument])

  const changeGenre = (id: string) => {
    const next = sessionForGenre(getGenre(id), sessionRef.current)
    setSession(next)
    setDegree(undefined)
  }

  const queueFill = () => {
    engineRef.current?.conductor.queueFill()
    setFillQueued(true)
  }
  useEffect(() => { if (tick?.fill || tick === undefined) setFillQueued(false) }, [tick?.fill, tick])

  const toggleRecording = async () => {
    try {
      const engine = await ensureEngine()
      if (engine.isRecording) {
        const rawBlob = await engine.stopRecording()
        const elapsed = recordingStartedAtRef.current ? (Date.now() - recordingStartedAtRef.current) / 1000 : 0
        recordingStartedAtRef.current = null
        setRecordingStartedAt(null)
        setRecordingAudio(false)
        if (rawBlob.size === 0) {
          setAudioError('Recording was empty. Play the band or keys while recording to save a take.')
          return
        }
        const normalized = await normalizeRecordedBlob(rawBlob)
        addTake({
          blob: normalized.blob,
          extension: normalized.extension,
          mimeType: normalized.mimeType,
          durationSeconds: normalized.durationSeconds ?? elapsed,
          source: 'band',
          genreId: sessionRef.current.genreId,
          bpm: sessionRef.current.bpm,
        })
      } else {
        setAudioError(undefined)
        await engine.startRecording()
        const startedAt = Date.now()
        recordingStartedAtRef.current = startedAt
        setRecordingStartedAt(startedAt)
        setRecordingAudio(true)
      }
    } catch (reason) {
      recordingStartedAtRef.current = null
      setRecordingStartedAt(null)
      setRecordingAudio(false)
      setAudioError(reason instanceof Error ? reason.message : 'Recording is not available in this browser.')
    }
  }

  const grid = session.grids[session.variation]
  const currentDegree = tick?.degree ?? liveDegree ?? session.progression[0]
  const chord = chordLabel(currentDegree, session.root, session.scale, genre.voicing)
  const pianoRange = useMemo(() => ({ low: session.keyboard.splitNote - 24, high: session.keyboard.splitNote + 23 }), [session.keyboard.splitNote])

  const setKeyboard = (changes: Partial<Session['keyboard']>) => update((current) => ({ keyboard: { ...current.keyboard, ...changes } }))
  const [previousPatches, setPreviousPatches] = useState<Partial<Record<SynthPart, SynthPatch>>>({})
  const setPatch = useCallback((part: SynthPart, patch: SynthPatch) => {
    setSession((current) => {
      setPreviousPatches((prev) => ({ ...prev, [part]: current.patches[part] }))
      return { ...current, patches: { ...current.patches, [part]: patch } }
    })
  }, [])
  const undoPatch = useCallback((part?: SynthPart) => {
    setPreviousPatches((prev) => {
      const targetPart = part ?? (Object.keys(prev)[0] as SynthPart | undefined)
      if (!targetPart || !prev[targetPart]) return prev
      const restored = prev[targetPart]!
      setSession((current) => ({ ...current, patches: { ...current.patches, [targetPart]: restored } }))
      const next = { ...prev }
      delete next[targetPart]
      return next
    })
  }, [])

  // Let Fret (the chat mascot) drive the Beat Maker.
  const actionRef = useRef<(action: BeatAction) => void>(() => undefined)
  actionRef.current = (action: BeatAction) => {
    switch (action.type) {
      case 'genre': changeGenre(action.id); break
      case 'play': if (!engineRef.current?.playing) void togglePlay(); break
      case 'stop': if (engineRef.current?.playing) void togglePlay(); break
      case 'tempo': update((current) => ({ bpm: Math.max(60, Math.min(240, Math.round(action.bpm ?? current.bpm + (action.delta ?? 0)))) })); break
      case 'fill': if (engineRef.current?.playing) queueFill(); break
      case 'variation': update((current) => ({ variation: action.which === 'toggle' ? (current.variation === 'main' ? 'alt' : 'main') : action.which })); break
      case 'mutate': update((current) => ({ grids: { ...current.grids, [current.variation]: mutateGrid(current.grids[current.variation]) } })); break
      case 'reset': changeGenre(sessionRef.current.genreId); break
      case 'key': update((current) => ({ root: action.root ?? current.root, scale: action.scale ?? current.scale })); break
      case 'part': update((current) => ({ parts: { ...current.parts, [action.part]: action.on } })); break
      case 'keyboardMode': setKeyboard({ mode: action.mode }); break
      case 'instrument':
        if (!fretboardEnabled) break
        updateInstrument((current) => {
          const nextView: InstrumentView = action.view
            ?? (action.tuning?.startsWith('bass-') ? 'bass' : action.tuning?.startsWith('guitar-') ? 'guitar' : current.view === 'keyboard' ? 'guitar' : current.view)
          return {
            ...current,
            view: nextView,
            guitarTuning: action.tuning?.startsWith('guitar-') ? action.tuning : current.guitarTuning,
            bassTuning: action.tuning?.startsWith('bass-') ? action.tuning : current.bassTuning,
            playMode: action.playMode ?? current.playMode,
          }
        })
        break
      case 'synth':
        if (action.part) {
          const targetPart = action.part
          setPatch(targetPart, tweakPatch(sessionRef.current.patches[targetPart], action.tweak))
        } else {
          update((current) => ({ patches: { ...current.patches, lead: tweakPatch(current.patches.lead, action.tweak), chords: tweakPatch(current.patches.chords, action.tweak) } }))
        }
        break
      case 'preset': {
        const descriptor = findPresetByName(action.patchName)
        if (descriptor) {
          setPatch(action.part, descriptor.patch)
          setSynthPart(action.part)
        }
        break
      }
      case 'cyclePreset': {
        const next = cyclePreset(sessionRef.current.patches[action.part].name, action.part, action.direction)
        setPatch(action.part, next.patch)
        setSynthPart(action.part)
        break
      }
      case 'undoPreset':
        undoPatch(action.part)
        break
      case 'record': if (Boolean(engineRef.current?.isRecording) !== action.on) void toggleRecording(); break
      case 'ingestTake': {
        const latest = getTakes()[0]
        if (latest) void ingestTake(latest.id, { separate: action.separate })
        break
      }
      case 'previewArrangement':
        setSession((cur) => (action.scope === 'song' ? previewSongVariation(cur).session : previewPartVariation(cur, action.scope).session))
        break
      case 'applyArrangement':
        setSession((cur) => activatePending(cur))
        break
      case 'discardArrangement':
        setSession((cur) => discardPending(cur))
        break
      case 'undoArrangement':
        setSession((cur) => previousArrangement(cur))
        break
    }
  }
  useEffect(() => registerBeatHandler((action) => actionRef.current(action)), [])
  useEffect(() => {
    publishBeatStatus({
      ready: true,
      playing,
      recording: recordingAudio,
      recordingStartedAt,
      genreId: session.genreId,
      bpm: session.bpm,
      root: session.root,
      scale: session.scale,
      patches: {
        bass: session.patches.bass.name,
        chords: session.patches.chords.name,
        lead: session.patches.lead.name,
      },
    })
    projectTransport.update({
      tempo: session.bpm,
      keyLabel: `${NOTE_NAMES[session.root]} ${SCALE_LABELS[session.scale].toLowerCase()}`,
      recording: recordingAudio,
      bar: tick?.bar ?? 0,
      step: tick?.step ?? 0,
    })
  }, [playing, recordingAudio, recordingStartedAt, session.genreId, session.bpm, session.root, session.scale, tick?.bar, tick?.step])
  useEffect(() => () => publishBeatStatus({ ready: false, playing: false, recording: false, recordingStartedAt: null, genreId: sessionRef.current.genreId, bpm: sessionRef.current.bpm, root: sessionRef.current.root, scale: sessionRef.current.scale }), [])
  useEffect(() => projectTransport.registerSource('band', {
    play: () => { if (!engineRef.current?.playing) void togglePlay() },
    stop: () => { if (engineRef.current?.playing) void togglePlay() },
  }), [togglePlay])


  return (
    <div className="space-y-6">
      <Panel title="1 · Pick a genre">
        <GenrePicker value={session.genreId} onChange={changeGenre} />
      </Panel>

      <section className="rounded-3xl border border-primary/25 bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={() => void togglePlay()} className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-primary text-background shadow-[0_0_30px_rgba(163,230,53,0.25)] hover:bg-secondary" aria-label={playing ? 'Stop the band' : 'Start the band'}>
            {playing ? <PauseIcon className="h-7 w-7" /> : <PlayIcon className="h-7 w-7" />}
          </button>
          <div className="min-w-[150px]">
            <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/45">Now playing</p>
            <p className="font-display text-2xl font-black text-primary">{chord.name} <span className="text-base text-foreground/50">{chord.roman}</span></p>
            <p className="font-mono text-xs text-foreground/45">Bar {(tick?.bar ?? 0) + 1} · step {(tick?.step ?? 0) + 1}{tick?.fill ? ' · FILL' : ''}</p>
          </div>
          <div className="grid min-w-[220px] flex-1 grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
            <Slider label="Tempo" value={session.bpm} min={60} max={240} step={1} display={`${session.bpm} BPM`} onChange={(bpm) => update({ bpm })} />
            <Slider label="Swing" value={session.swing} min={0} max={0.6} display={`${Math.round(session.swing * 100)}%`} onChange={(swing) => update({ swing })} />
            <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">Key
              <select className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-2 py-1.5 text-sm normal-case tracking-normal text-foreground" value={session.root} onChange={(event) => update({ root: Number(event.target.value) })}>
                {NOTE_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}
              </select>
            </label>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">Mood
              <select className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-2 py-1.5 text-sm normal-case tracking-normal text-foreground" value={session.scale} onChange={(event) => update({ scale: event.target.value as ScaleName })}>
                {(Object.keys(SCALES) as ScaleName[]).map((scale) => <option key={scale} value={scale}>{SCALE_LABELS[scale]}</option>)}
              </select>
            </label>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-4">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-foreground/45">Beat</span>
          <Toggle on={session.variation === 'main'} label="A" onClick={() => update({ variation: 'main' })} title="Main groove" />
          <Toggle on={session.variation === 'alt'} label="B" onClick={() => update({ variation: 'alt' })} title="Alternate groove" />
          <Toggle on={fillQueued} label="Fill!" onClick={queueFill} title="Drum fill on the next bar, then a crash" />
          <Toggle on={false} label="Mutate" onClick={() => update((current) => ({ grids: { ...current.grids, [current.variation]: mutateGrid(current.grids[current.variation]) } }))} title="Make a variation of this beat" />
          <Toggle on={false} label="Reset" onClick={() => changeGenre(session.genreId)} title="Back to the genre preset" />
          <span className="mx-2 h-5 w-px bg-foreground/10" />
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-foreground/45">Band</span>
          {(['drums', 'bass', 'chords'] as const).map((part) => (
            <Toggle key={part} on={session.parts[part]} label={part[0].toUpperCase() + part.slice(1)} onClick={() => update((current) => ({ parts: { ...current.parts, [part]: !current.parts[part] } }))} />
          ))}
          <span className="mx-2 h-5 w-px bg-foreground/10" />
          <Toggle on={capture} label={capture ? '● Capturing' : 'Capture'} onClick={() => setCapture((value) => !value)} title="While playing, drum hits are written into the beat and chords into the progression" />
          <Toggle on={recordingAudio} label={recordingAudio ? '■ Stop recording' : '● Record audio'} onClick={() => void toggleRecording()} title="Record everything you hear and save a take in Fret's recorder" />
        </div>
        {audioError && <p role="alert" className="mt-3 rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-200">{audioError}</p>}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel
          title={instrument.view === 'keyboard' ? '2 · Play your keyboard' : instrument.view === 'guitar' ? '2 · Play your guitar' : '2 · Play your bass'}
          actions={<MidiBadge status={midiStatus} />}
        >
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {fretboardEnabled && (
              <>
                <div className="inline-flex rounded-full border border-foreground/15 bg-background/70 p-0.5" role="group" aria-label="Instrument view">
                  {([['keyboard', 'Keyboard'], ['guitar', 'Guitar'], ['bass', 'Bass']] as [InstrumentView, string][]).map(([view, label]) => (
                    <button
                      key={view}
                      type="button"
                      aria-pressed={instrument.view === view}
                      onClick={() => updateInstrument({ view })}
                      className={`rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider transition ${
                        instrument.view === view
                          ? 'bg-primary text-background'
                          : 'text-foreground/55 hover:text-foreground'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <span className="h-5 w-px bg-foreground/10" />
              </>
            )}

            {instrument.view === 'keyboard' ? (
              <>
                {([['band', 'Band mode'], ['synth', 'Synth only'], ['drums', 'Drum pads']] as [KeyboardMode, string][]).map(([mode, label]) => (
                  <Toggle key={mode} on={session.keyboard.mode === mode} label={label} onClick={() => setKeyboard({ mode })} />
                ))}
                {session.keyboard.mode === 'band' && (
                  <label className="ml-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-foreground/50">Split at
                    <select className="rounded-lg border border-foreground/10 bg-background px-2 py-1 text-xs text-foreground" value={session.keyboard.splitNote} onChange={(event) => setKeyboard({ splitNote: Number(event.target.value) })}>
                      {SPLITS.map((note) => <option key={note} value={note}>{noteName(note)}</option>)}
                    </select>
                  </label>
                )}
              </>
            ) : (
              <>
                {([['notes', 'Riff / Notes'], ['power', 'Power Chords']] as [FretboardPlayMode, string][]).map(([mode, label]) => (
                  <Toggle key={mode} on={instrument.playMode === mode} label={label} onClick={() => updateInstrument({ playMode: mode })} />
                ))}
                <label className="ml-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-foreground/50">Tuning
                  <select
                    aria-label="Fretboard tuning"
                    className="rounded-lg border border-foreground/10 bg-background px-2 py-1 text-xs normal-case tracking-normal text-foreground"
                    value={instrument.view === 'bass' ? instrument.bassTuning : instrument.guitarTuning}
                    onChange={(event) => {
                      const nextTuning = event.target.value as TuningId
                      updateInstrument(instrument.view === 'bass' ? { bassTuning: nextTuning } : { guitarTuning: nextTuning })
                    }}
                  >
                    {tuningsFor(instrument.view).map((option) => (
                      <option key={option.id} value={option.id}>{option.name}</option>
                    ))}
                  </select>
                </label>
                <div className="inline-flex items-center gap-1 rounded-full border border-foreground/10 bg-background/60 px-2 py-0.5 text-[11px] font-bold text-foreground/60">
                  <button
                    type="button"
                    aria-label="Shift fret window down"
                    onClick={() => updateInstrument((cur) => ({ ...cur, fretOffset: Math.max(0, cur.fretOffset - 3) }))}
                    disabled={instrument.fretOffset <= 0}
                    className="px-1 text-foreground/70 hover:text-primary disabled:opacity-30"
                  >
                    −
                  </button>
                  <span className="font-mono text-[10px]">Frets {instrument.fretOffset}–{instrument.fretOffset + 9}</span>
                  <button
                    type="button"
                    aria-label="Shift fret window up"
                    onClick={() => updateInstrument((cur) => ({ ...cur, fretOffset: Math.min(FRET_COUNT - 9, cur.fretOffset + 3) }))}
                    disabled={instrument.fretOffset >= FRET_COUNT - 9}
                    className="px-1 text-foreground/70 hover:text-primary disabled:opacity-30"
                  >
                    +
                  </button>
                </div>
              </>
            )}

            <Toggle on={session.keyboard.scaleLock} label="No wrong notes" onClick={() => setKeyboard({ scaleLock: !session.keyboard.scaleLock })} title="Every key or fret snaps to the song's key" />
          </div>

          {instrument.view === 'keyboard' ? (
            <KeyboardView
              low={pianoRange.low}
              high={pianoRange.high}
              mode={session.keyboard.mode}
              splitNote={session.keyboard.splitNote}
              root={session.root}
              scale={session.scale}
              scaleLock={session.keyboard.scaleLock}
              active={activeNotes}
              onPress={(note) => void start(`screen:${note}`, mapMidiNote(note, 0, keymapSettings()), 0.85)}
              onRelease={(note) => stop(`screen:${note}`)}
            />
          ) : (
            <div className="space-y-4">
              <FretboardView
                tuning={getTuning(instrument.view === 'bass' ? instrument.bassTuning : instrument.guitarTuning)}
                playMode={instrument.playMode}
                root={session.root}
                scale={session.scale}
                scaleLock={session.keyboard.scaleLock}
                fretOffset={instrument.fretOffset}
                activeNotes={activeNotes}
                activePositions={activeFretPositions}
                currentChordLabel={chord.name}
                onFretDown={(stringIndex, fret, key) => void startFret(key, stringIndex, fret, 0.85)}
                onFretUp={(key) => stopFret(key)}
                onStrum={() => void strumCurrentChord()}
              />
              {isFeatureEnabled('micTuner') && (
                <InstrumentTuner
                  tuning={getTuning(instrument.view === 'bass' ? instrument.bassTuning : instrument.guitarTuning)}
                />
              )}
            </div>
          )}
          <HowTo view={instrument.view} mode={session.keyboard.mode} playMode={instrument.playMode} />
        </Panel>

        <Panel title="Drum pads">
          <DrumPads active={activePads} onHit={(voice) => void start(`pad:${voice}`, { type: 'drum', voice }, 0.9)} />
          <p className="mt-3 text-[11px] leading-5 text-foreground/40">Pads on channel 10 of any MIDI controller always play drums. Turn on Capture while the band plays to record your hits into the beat.</p>
        </Panel>
      </div>

      <Panel
        title="3 · Chord progression"
        actions={<Toggle on={liveDegree === undefined} label={liveDegree === undefined ? 'Following progression' : 'Back to progression'} onClick={() => setDegree(undefined)} title="The band follows the last chord you played. Click to go back to the loop below." />}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {session.progression.map((degree, index) => {
            const label = chordLabel(degree, session.root, session.scale, genre.voicing)
            const current = playing && liveDegree === undefined && tick !== undefined && tick.bar % session.progression.length === index
            return (
              <div key={index} className={`rounded-2xl border p-3 ${current ? 'border-primary bg-primary/10' : 'border-foreground/10 bg-background/40'}`}>
                <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/40">Bar {index + 1}</p>
                <p className="font-display text-xl font-black text-foreground">{label.name}</p>
                <div className="mt-2 flex flex-wrap gap-1">
                  {[1, 2, 3, 4, 5, 6, 7].map((option) => (
                    <button key={option} type="button" aria-label={`Bar ${index + 1} chord ${option}`} onClick={() => update((now) => ({ progression: now.progression.map((value, slot) => (slot === index ? option : value)) }))} className={`h-6 w-6 rounded-md text-[10px] font-bold ${option === degree ? 'bg-primary text-background' : 'bg-foreground/5 text-foreground/50 hover:text-foreground'}`}>
                      {option}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </Panel>

      <Panel title={`4 · Drum beat ${session.variation === 'main' ? 'A' : 'B'}`}>
        <DrumGrid
          grid={grid}
          playStep={playing ? tick?.step : undefined}
          onAudition={(voice) => void start(`grid:${voice}`, { type: 'drum', voice }, 0.9)}
          onToggle={(voice, step) => update((current) => {
            const grids = { ...current.grids, [current.variation]: cloneGrid(current.grids[current.variation]) }
            grids[current.variation][voice][step] = cycleVelocity(grids[current.variation][voice][step])
            return { grids }
          })}
        />
      </Panel>

      {progressiveDisclosure ? (
        <section className="rounded-3xl border border-foreground/10 bg-surface">
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((value) => !value)}
            className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-foreground/[0.02]"
          >
            <div>
              <p className="text-xs font-black uppercase tracking-[0.22em] text-primary">Advanced sound design &amp; mixer</p>
              <p className="mt-1 text-xs text-foreground/50">Synthesizer patch controls, per-part levels, and {genre.name} playing tips</p>
            </div>
            <span className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/70">
              {advancedOpen ? 'Hide ▾' : 'Show ▸'}
            </span>
          </button>
          {advancedOpen && (
            <div className="grid gap-6 border-t border-foreground/10 p-5 xl:grid-cols-[minmax(0,1fr)_320px]">
              <Panel title="5 · Synthesizer">
                                <SynthPanel
                  part={synthPart}
                  patches={session.patches}
                  onPart={setSynthPart}
                  onChange={setPatch}
                  onUndo={undoPatch}
                  canUndo={Boolean(previousPatches[synthPart])}
                />
              </Panel>
              <Panel title="Mixer">
                <div className="space-y-3">
                  {(['drums', 'bass', 'chords', 'lead'] as MixPart[]).map((part) => (
                    <Slider key={part} label={part === 'lead' ? 'Synth' : part} value={session.levels[part]} min={0} max={1} display={`${Math.round(session.levels[part] * 100)}%`} onChange={(level) => update((current) => ({ levels: { ...current.levels, [part]: level } }))} />
                  ))}
                </div>
                <div className="mt-5 rounded-2xl bg-background/50 p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/45">{genre.name} tips</p>
                  <ul className="mt-2 space-y-2 text-xs leading-5 text-foreground/60">
                    {genre.tips.map((tip) => <li key={tip}>{tip}</li>)}
                  </ul>
                </div>
              </Panel>
            </div>
          )}
        </section>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Panel title="5 · Synthesizer">
                            <SynthPanel
                  part={synthPart}
                  patches={session.patches}
                  onPart={setSynthPart}
                  onChange={setPatch}
                  onUndo={undoPatch}
                  canUndo={Boolean(previousPatches[synthPart])}
                />
          </Panel>
          <Panel title="Mixer">
            <div className="space-y-3">
              {(['drums', 'bass', 'chords', 'lead'] as MixPart[]).map((part) => (
                <Slider key={part} label={part === 'lead' ? 'Synth' : part} value={session.levels[part]} min={0} max={1} display={`${Math.round(session.levels[part] * 100)}%`} onChange={(level) => update((current) => ({ levels: { ...current.levels, [part]: level } }))} />
              ))}
            </div>
            <div className="mt-5 rounded-2xl bg-background/50 p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/45">{genre.name} tips</p>
              <ul className="mt-2 space-y-2 text-xs leading-5 text-foreground/60">
                {genre.tips.map((tip) => <li key={tip}>{tip}</li>)}
              </ul>
            </div>
          </Panel>
        </div>
      )}
    </div>
  )
}

/** Small, audible nudges to a patch for chat requests like "make the synth darker". */
export function tweakPatch(patch: SynthPatch, tweak: SynthTweak): SynthPatch {
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  const name = `${patch.name.replace(/ \(edited\)$/, '')} (edited)`
  switch (tweak) {
    case 'darker': return { ...patch, name, cutoff: Math.max(150, patch.cutoff * 0.6) }
    case 'brighter': return { ...patch, name, cutoff: Math.min(14000, patch.cutoff * 1.6) }
    case 'heavier': return { ...patch, name, drive: clamp(patch.drive + 0.3) }
    case 'cleaner': return { ...patch, name, drive: 0 }
    case 'spacier': return { ...patch, name, reverb: clamp(patch.reverb + 0.25), delay: clamp(patch.delay + 0.15) }
    case 'drier': return { ...patch, name, reverb: clamp(patch.reverb - 0.25), delay: 0 }
    case 'wider': return { ...patch, name, chorus: clamp(patch.chorus + 0.35) }
  }
}

/** The landing page can ask for a genre by leaving its id in storage before navigating here. */
function applyPendingGenre(session: Session): Session {
  try {
    const pending = window.localStorage.getItem('riffmancer.beatmaker.pendingGenre')
    if (!pending) return session
    window.localStorage.removeItem('riffmancer.beatmaker.pendingGenre')
    return pending === session.genreId ? session : sessionForGenre(getGenre(pending), session)
  } catch {
    return session
  }
}

function MidiBadge({ status }: { status: MidiStatus }) {
  const text = status.state === 'ready'
    ? status.devices.length ? `MIDI: ${status.devices.map((device) => device.name).join(', ')}` : 'No MIDI keyboard found. Plug one in.'
    : status.state === 'unsupported' ? 'This browser has no Web MIDI. Use Chrome or Edge, or your computer keyboard.'
      : status.state === 'denied' ? `MIDI blocked: ${status.message}` : 'Looking for MIDI keyboards…'
  const good = status.state === 'ready' && status.devices.length > 0
  return (
    <span className={`flex items-center gap-2 text-xs font-semibold ${good ? 'text-secondary' : 'text-foreground/50'}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${good ? 'bg-secondary' : 'bg-foreground/30'}`} />{text}
    </span>
  )
}

function HowTo({ view, mode, playMode }: { view: InstrumentView; mode: KeyboardMode; playMode: FretboardPlayMode }) {
  if (view !== 'keyboard') {
    const label = view === 'bass' ? 'bass' : 'guitar'
    return (
      <div className="mt-4 grid gap-3 text-xs leading-5 text-foreground/55 sm:grid-cols-3">
        {playMode === 'power' ? (
          <p><strong className="text-foreground">Power Chords mode</strong> voices a full power chord from any fret you click (adapting automatically for Drop D / Drop C) and guides the backing band.</p>
        ) : (
          <p><strong className="text-foreground">Riff / Notes mode</strong> plays single {label} notes with real per-string muting. Drag horizontally along any string to slide.</p>
        )}
        <p><strong className="text-foreground">Scale guide &amp; Strum:</strong> lime dots are the key root, green dots fit the scale. Hit <strong className="text-foreground">Strum</strong> on the right to strum the band’s current chord.</p>
        <p><strong className="text-foreground">Computer keys:</strong> rows 1–0, Q–P, A–;, Z–/ map to the 4 lowest strings fret-by-fret. Press <strong className="text-foreground">[</strong> / <strong className="text-foreground">]</strong> to shift up or down the neck, Space to play.</p>
      </div>
    )
  }
  return (
    <div className="mt-4 grid gap-3 text-xs leading-5 text-foreground/55 sm:grid-cols-3">
      {mode === 'band' && (
        <>
          <p><strong className="text-foreground">Left of the split</strong> plays chords. Each white key is a chord that fits the song, and the band follows whatever you press.</p>
          <p><strong className="text-foreground">Right of the split</strong> plays the synthesizer. With "No wrong notes" on, every key lands in the song's key.</p>
        </>
      )}
      {mode === 'synth' && <p className="sm:col-span-2"><strong className="text-foreground">Every key plays the synthesizer</strong>, so you can jam a melody over the band. Change the sound in the Synthesizer panel.</p>}
      {mode === 'drums' && <p className="sm:col-span-2"><strong className="text-foreground">Every key is a drum.</strong> C is the kick, D the snare, F♯ the hi-hat, A the crash. GM drum notes work too.</p>}
      <p><strong className="text-foreground">No MIDI keyboard?</strong> Use 1–8 for drums, Z–M for chords, A–' for the synth, and Space to start or stop.</p>
    </div>
  )
}
