import { VisualSelect } from '../ui/VisualSelect'
import { setCurrentGenre, startingGenre } from '../../lib/currentGenre'
import { useCallback, useEffect, useRef, useState } from 'react'
import { GENRES, getGenre, type DrumVoice } from '../../beatmaker/genres'
import { chordDegreeForNote, mapComputerKey } from '../../beatmaker/input/keymap'
import { MidiInput, type MidiStatus } from '../../beatmaker/input/midi'
import { noteName } from '../../beatmaker/theory'
import { dispatchLive } from '../../live/bus'
import { fetchPendingControlCommands } from '../../services/api'
import { ARP_DIVISIONS, clampArp, DEFAULT_ARP, type ArpPattern, type ArpSettings } from '../../workstation/arp'
import {
  getWorkstationPreset,
  presetsInCategory,
  stepPreset,
  WORKSTATION_CATEGORIES,
  type WorkstationCategory,
} from '../../workstation/presets'
import { isControlError, parseControlCommand, type ControlCommand } from '../../workstation/commands'
import { BandStagePanel } from '../stage/BandStage'
import { publishWorkstationStatus, registerWorkstationHandler, type WorkstationAction } from '../../workstation/bus'

const BLACK = new Set([1, 3, 6, 8, 10])
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']
const DRUM_PADS: { voice: DrumVoice; label: string }[] = [
  { voice: 'kick', label: 'Kick' }, { voice: 'snare', label: 'Snare' },
  { voice: 'closedHat', label: 'Hat' }, { voice: 'openHat', label: 'Open hat' },
  { voice: 'clap', label: 'Clap' }, { voice: 'tomLow', label: 'Floor tom' },
  { voice: 'tomHigh', label: 'Tom' }, { voice: 'crash', label: 'Crash' },
]

type EngineModule = typeof import('../../workstation/engine/WorkstationEngine')

/**
 * Virtual Workstation: 49-key board, synthesized sound bank, arpeggiator,
 * chord/drum pads, and style accompaniment — left hand drives the Beat
 * Maker genre band, right hand plays the workstation preset.
 */
export function Workstation() {
  const engineRef = useRef<InstanceType<EngineModule['WorkstationEngine']> | undefined>(undefined)
  const [ready, setReady] = useState(false)
  const [presetId, setPresetId] = useState('grand-ish')
  const [category, setCategory] = useState<WorkstationCategory>('Piano')
  const [genreId, setGenreId] = useState(() => startingGenre(GENRES, 'darkwave'))
  const [bpm, setBpm] = useState(() => getGenre(startingGenre(GENRES, 'darkwave')).bpm.default)
  const [bandOn, setBandOn] = useState(false)
  const [styleOn, setStyleOn] = useState(true)
  const [splitNote, setSplitNote] = useState(60)
  const [octaveShift, setOctaveShift] = useState(1)
  const [arp, setArp] = useState<ArpSettings>(DEFAULT_ARP)
  const [knobs, setKnobs] = useState({ cutoff: 5200, resonance: 1, attack: 0.002, release: 0.5, reverb: 0.3, delay: 0 })
  const [active, setActive] = useState<Set<number>>(new Set())
  const [degree, setDegree] = useState<number | undefined>(undefined)
  const [midiStatus, setMidiStatus] = useState<MidiStatus | undefined>(undefined)
  const [aiControl, setAiControl] = useState(false)
  const [aiNote, setAiNote] = useState('')
  const stateRef = useRef({ presetId, genreId, bpm, bandOn, arp, splitNote, styleOn })
  stateRef.current = { presetId, genreId, bpm, bandOn, arp, splitNote, styleOn }

  const preset = getWorkstationPreset(presetId)
  const genre = getGenre(genreId)

  const ensureEngine = useCallback(async () => {
    if (engineRef.current) return engineRef.current
    const module = await import('../../workstation/engine/WorkstationEngine')
    const engine = new module.WorkstationEngine(
      stateRef.current.genreId,
      getWorkstationPreset(stateRef.current.presetId).patch,
      stateRef.current.arp,
      (_step, tickDegree) => setDegree(tickDegree),
    )
    await engine.ensure()
    engineRef.current = engine
    setReady(true)
    return engine
  }, [])

  useEffect(() => () => { engineRef.current?.dispose() }, [])

  useEffect(() => {
    publishWorkstationStatus({ ready, presetId, genreId, bpm, bandPlaying: bandOn, arpOn: arp.on })
  }, [ready, presetId, genreId, bpm, bandOn, arp.on])

  const loadPreset = useCallback((id: string) => {
    const next = getWorkstationPreset(id)
    setPresetId(next.id)
    setCategory(next.category)
    setKnobs({
      cutoff: next.patch.cutoff, resonance: next.patch.resonance, attack: next.patch.attack,
      release: next.patch.release, reverb: next.patch.reverb, delay: next.patch.delay,
    })
    engineRef.current?.setPreset(next.patch)
  }, [])

  const applyGenre = useCallback((id: string) => {
    const next = getGenre(id)
    setCurrentGenre(next.id)
    setGenreId(next.id)
    setBpm(next.bpm.default)
    engineRef.current?.setGenre(next.id)
  }, [])

  const applyArp = useCallback((next: ArpSettings) => {
    const clamped = clampArp(next)
    setArp(clamped)
    engineRef.current?.setArp(clamped)
  }, [])

  const setBand = useCallback(async (on: boolean) => {
    const engine = await ensureEngine()
    setBandOn(on)
    engine.setBand(on)
  }, [ensureEngine])

  const runControl = useCallback(async (command: ControlCommand) => {
    const engine = await ensureEngine()
    switch (command.command) {
      case 'genre': applyGenre(command.genre); break
      case 'tempo': setBpm(command.bpm); engine.setTempo(command.bpm); break
      case 'play': await setBand(true); break
      case 'stop': await setBand(false); break
      case 'fill': engine.queueFill(); break
      case 'preset': loadPreset(command.preset); break
      case 'arp': applyArp({ ...stateRef.current.arp, ...command, on: command.on ?? stateRef.current.arp.on }); break
      case 'octave': setOctaveShift(Math.max(-1, Math.min(3, command.shift))); break
      case 'split': setSplitNote(command.note); break
      case 'chord': engine.chordPad(command.degree); break
      case 'note': engine.playNote(command.midi, command.velocity ?? 0.85, command.seconds ?? 0.6); break
      case 'setlist-next': dispatchLive({ type: 'next' }); break
      case 'setlist-previous': dispatchLive({ type: 'previous' }); break
    }
  }, [ensureEngine, applyGenre, loadPreset, applyArp, setBand])

  // Fret commands through the workstation bus.
  useEffect(() => registerWorkstationHandler((action: WorkstationAction) => {
    void (async () => {
      switch (action.type) {
        case 'preset': loadPreset(action.id); break
        case 'presetStep': loadPreset(stepPreset(stateRef.current.presetId, action.delta).id); break
        case 'arp': applyArp({ ...stateRef.current.arp, on: action.on ?? !stateRef.current.arp.on, pattern: (action.pattern as ArpPattern | undefined) ?? stateRef.current.arp.pattern }); break
        case 'octave': setOctaveShift((current) => Math.max(-1, Math.min(3, current + action.shift))); break
        case 'split': setSplitNote(action.note); break
        case 'genre': applyGenre(action.id); break
        case 'band': await setBand(action.on ?? !stateRef.current.bandOn); break
        case 'control': await runControl(action.command); break
      }
    })()
  }), [loadPreset, applyArp, applyGenre, setBand, runControl])

  // External AI control polling — only while Abel has the toggle on.
  useEffect(() => {
    if (!aiControl) return
    let cancelled = false
    const poll = async () => {
      try {
        const commands = await fetchPendingControlCommands()
        for (const raw of commands) {
          const parsed = parseControlCommand(raw)
          if (isControlError(parsed)) setAiNote(`Ignored bad command: ${parsed.error}`)
          else {
            setAiNote(`Ran: ${parsed.command}`)
            await runControl(parsed)
          }
        }
      } catch {
        if (!cancelled) setAiNote('AI control backend not reachable — start it with RIFFMANCER_AI_CONTROL=1 (docs/AI_CONTROL.md).')
      }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 2000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [aiControl, runControl])

  const pressNote = useCallback(async (midi: number, velocity: number) => {
    const engine = await ensureEngine()
    setActive((current) => new Set(current).add(midi))
    if (stateRef.current.styleOn && midi < stateRef.current.splitNote) {
      engine.chordPad(chordDegreeForNote(midi), velocity)
    } else {
      engine.noteOn(midi, velocity)
    }
  }, [ensureEngine])

  const releaseNote = useCallback((midi: number) => {
    setActive((current) => { const next = new Set(current); next.delete(midi); return next })
    engineRef.current?.noteOff(midi)
  }, [])

  // Computer keyboard + Web MIDI reuse the Beat Maker input handling.
  useEffect(() => {
    const down = new Set<string>()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || down.has(event.key)) return
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      const genreNow = getGenre(stateRef.current.genreId)
      const action = mapComputerKey(event.key, {
        mode: 'band', splitNote: stateRef.current.splitNote,
        root: genreNow.key.root, scale: genreNow.key.scale, scaleLock: false,
      }, 60 + octaveShift * 12)
      if (!action) return
      down.add(event.key)
      void (async () => {
        const engine = await ensureEngine()
        if (action.type === 'drum') engine.hitDrum(action.voice)
        else if (action.type === 'chord') engine.chordPad(action.degree)
        else void pressNote(action.midi, 0.85)
      })()
    }
    const onKeyUp = (event: KeyboardEvent) => { down.delete(event.key) }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp) }
  }, [ensureEngine, pressNote, octaveShift])

  const connectMidi = useCallback(() => {
    const midi = new MidiInput(
      (message) => {
        if (message.kind === 'noteOn') void pressNote(message.note, message.velocity)
        else if (message.kind === 'noteOff') releaseNote(message.note)
      },
      setMidiStatus,
    )
    void midi.connect()
  }, [pressNote, releaseNote])

  const low = 36 + octaveShift * 12
  const notes = Array.from({ length: 49 }, (_, index) => low + index)
  const whites = notes.filter((note) => !BLACK.has(note % 12))
  const whiteWidth = 100 / whites.length

  const knob = (label: string, value: number, min: number, max: number, step: number, display: string, key: keyof typeof knobs) => (
    <label key={key} className="grid gap-1 text-xs font-bold text-foreground/60">
      {label}: {display}
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(event) => {
          const next = { ...knobs, [key]: Number(event.target.value) }
          setKnobs(next)
          engineRef.current?.tweakPreset({ [key]: next[key] })
        }}
        className="w-full accent-[var(--color-primary)]"
      />
    </label>
  )

  return (
    <main className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black">Keys workstation</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-foreground/55">
            A FANTOM/MX-class board, synthesized in your browser. Left hand picks the chord and the
            style band follows; right hand plays {preset.name}. Click lower on a key for more velocity.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => loadPreset(stepPreset(presetId, -1).id)} className="rounded-full bg-foreground/10 px-4 py-2 font-black">◀ Preset</button>
          <button type="button" onClick={() => loadPreset(stepPreset(presetId, 1).id)} className="rounded-full bg-foreground/10 px-4 py-2 font-black">Preset ▶</button>
        </div>
      </header>

      <BandStagePanel title="The band (your keys and the style band)" />

      <section className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-4 rounded-3xl border border-foreground/10 bg-surface p-4">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-foreground/60">Sound bank</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {WORKSTATION_CATEGORIES.map((name) => (
                <button key={name} type="button" onClick={() => setCategory(name)}
                  className={`rounded-full px-3 py-1 text-xs font-bold ${category === name ? 'bg-primary text-background' : 'bg-foreground/5 text-foreground/60'}`}>
                  {name}
                </button>
              ))}
            </div>
            <ul className="mt-3 grid gap-1">
              {presetsInCategory(category).map((candidate) => (
                <li key={candidate.id}>
                  <button type="button" onClick={() => loadPreset(candidate.id)}
                    className={`w-full rounded-xl px-3 py-2 text-left text-sm font-bold ${candidate.id === presetId ? 'bg-primary text-background' : 'bg-foreground/5 text-foreground/75 hover:text-foreground'}`}>
                    {candidate.name}
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs leading-5 text-foreground/50">{preset.description}</p>
          </div>

          <details className="group rounded-2xl border border-foreground/10 p-3">
            <summary className="cursor-pointer text-xs font-black uppercase tracking-wider text-foreground/60">Shape the sound</summary>
            <div className="mt-3 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {knob('Cutoff', knobs.cutoff, 120, 12000, 10, `${Math.round(knobs.cutoff)} Hz`, 'cutoff')}
            {knob('Resonance', knobs.resonance, 0.5, 15, 0.1, knobs.resonance.toFixed(1), 'resonance')}
            {knob('Attack', knobs.attack, 0.001, 1.5, 0.001, `${Math.round(knobs.attack * 1000)} ms`, 'attack')}
            {knob('Release', knobs.release, 0.02, 3, 0.01, `${knobs.release.toFixed(2)} s`, 'release')}
            {knob('Reverb', knobs.reverb, 0, 1, 0.01, `${Math.round(knobs.reverb * 100)}%`, 'reverb')}
            {knob('Delay', knobs.delay, 0, 1, 0.01, `${Math.round(knobs.delay * 100)}%`, 'delay')}
          </div>

          <div className="rounded-2xl bg-foreground/5 p-3">
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" checked={aiControl} onChange={(event) => setAiControl(event.target.checked)} className="h-5 w-5 accent-[var(--color-primary)]" />
              External AI control
            </label>
            <p className="mt-1 text-xs leading-5 text-foreground/50">
              Off by default. When on, this page polls the local backend queue
              (RIFFMANCER_AI_CONTROL=1) so Codex/Claude can drive Riffmancer by curl.
              See docs/AI_CONTROL.md.
            </p>
            {aiNote && <p className="mt-1 text-xs font-bold text-foreground/65">{aiNote}</p>}
          </div>
            </div>
          </details>
        </div>

        <div className="space-y-4">
          <section className="rounded-3xl border border-foreground/10 bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => setOctaveShift((value) => Math.max(-1, value - 1))} className="rounded-full bg-foreground/10 px-3 py-1.5 text-sm font-black">Octave −</button>
              <span className="text-sm font-bold text-foreground/60">{noteName(low)} – {noteName(low + 48)} (49 keys)</span>
              <button type="button" onClick={() => setOctaveShift((value) => Math.min(3, value + 1))} className="rounded-full bg-foreground/10 px-3 py-1.5 text-sm font-black">Octave +</button>
              <button type="button" onClick={connectMidi} className="rounded-full bg-foreground/10 px-3 py-1.5 text-sm font-black">Connect MIDI keyboard</button>
              {midiStatus?.state === 'ready' && <span className="text-xs font-bold text-foreground/55">MIDI: {midiStatus.devices.map((device) => device.name).join(', ') || 'no devices'}</span>}
              {midiStatus?.state === 'unsupported' && <span className="text-xs font-bold text-foreground/55">Web MIDI not supported in this browser.</span>}
              {midiStatus?.state === 'denied' && <span className="text-xs font-bold text-red-400">{midiStatus.message}</span>}
              {!ready && <span className="text-xs text-foreground/50">Audio starts on first key press.</span>}
            </div>
            <div className="overflow-x-auto">
              <div className="relative h-44 min-w-[760px] select-none touch-none">
                {whites.map((note, index) => {
                  const on = active.has(note)
                  const chordZone = styleOn && note < splitNote
                  return (
                    <button key={note} type="button" aria-label={noteName(note)}
                      onPointerDown={(event) => {
                        event.preventDefault()
                        const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
                        const velocity = 0.35 + 0.65 * ((event.clientY - rect.top) / rect.height)
                        void pressNote(note, Math.max(0.2, Math.min(1, velocity)))
                      }}
                      onPointerUp={() => releaseNote(note)}
                      onPointerCancel={() => releaseNote(note)}
                      onPointerLeave={() => releaseNote(note)}
                      className={`absolute bottom-0 top-0 flex items-end justify-center rounded-b-lg border border-background pb-2 text-[10px] font-bold ${on ? 'bg-primary text-background' : chordZone ? 'bg-[#cfe9c6] text-background/70' : 'bg-foreground text-background/60'}`}
                      style={{ left: `${index * whiteWidth}%`, width: `${whiteWidth}%` }}>
                      {chordZone ? ROMAN[chordDegreeForNote(note) - 1] : note % 12 === 0 ? noteName(note) : ''}
                    </button>
                  )
                })}
                {notes.filter((note) => BLACK.has(note % 12)).map((note) => {
                  const whitesBefore = whites.filter((white) => white < note).length
                  const on = active.has(note)
                  return (
                    <button key={note} type="button" aria-label={noteName(note)}
                      onPointerDown={(event) => { event.preventDefault(); void pressNote(note, 0.85) }}
                      onPointerUp={() => releaseNote(note)}
                      onPointerCancel={() => releaseNote(note)}
                      onPointerLeave={() => releaseNote(note)}
                      className={`absolute top-0 z-10 h-[60%] rounded-b-md border border-background ${on ? 'bg-primary' : 'bg-background'}`}
                      style={{ left: `${whitesBefore * whiteWidth - whiteWidth * 0.3}%`, width: `${whiteWidth * 0.6}%` }}
                    />
                  )
                })}
              </div>
            </div>
            <p className="mt-2 text-xs text-foreground/50">
              Computer keys work too: Z–M chords, A–' lead, 1–8 drums. Green keys drive the band chord.
            </p>
          </section>

          <section className="rounded-3xl border border-foreground/10 bg-surface p-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-sm font-black uppercase tracking-wider text-foreground/60">Style band</h2>
              <VisualSelect art="synth" value={genreId} onChange={(event) => applyGenre(event.target.value)}
                className="rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm font-bold" aria-label="Style genre">
                {GENRES.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
              </VisualSelect>
              <button type="button" onClick={() => void setBand(!bandOn)}
                className={`rounded-full px-5 py-2 font-black ${bandOn ? 'bg-red-400 text-background' : 'bg-primary text-background'}`}>
                {bandOn ? 'Stop band' : 'Start band'}
              </button>
              <button type="button" onClick={() => engineRef.current?.queueFill()} className="rounded-full bg-foreground/10 px-4 py-2 font-black">Fill</button>
              <label className="flex items-center gap-2 text-sm font-bold text-foreground/65">
                Tempo {bpm}
                <input type="range" min={genre.bpm.min} max={genre.bpm.max} value={bpm}
                  onChange={(event) => { const value = Number(event.target.value); setBpm(value); engineRef.current?.setTempo(value) }}
                  className="accent-[var(--color-primary)]" />
              </label>
              <span className="text-sm font-bold text-foreground/55">
                {bandOn && degree ? `Chord ${ROMAN[degree - 1]}` : genre.tagline}
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm font-bold text-foreground/65">
                <input type="checkbox" checked={styleOn} onChange={(event) => setStyleOn(event.target.checked)} className="h-5 w-5 accent-[var(--color-primary)]" />
                Split: left hand drives band
              </label>
              <label className="flex items-center gap-2 text-sm font-bold text-foreground/65">
                Split at {noteName(splitNote)}
                <input type="range" min={48} max={72} step={1} value={splitNote}
                  onChange={(event) => setSplitNote(Number(event.target.value))} className="accent-[var(--color-primary)]" />
              </label>
              <div className="flex items-center gap-1.5" aria-label="Chord pads">
                {ROMAN.map((roman, index) => (
                  <button key={roman} type="button"
                    onClick={() => void ensureEngine().then((engine) => engine.chordPad(index + 1))}
                    className={`rounded-xl px-3 py-2 text-sm font-black ${degree === index + 1 && bandOn ? 'bg-primary text-background' : 'bg-foreground/10'}`}>
                    {roman}
                  </button>
                ))}
              </div>
            </div>
          </section>


          <details className="rounded-3xl border border-foreground/10 bg-surface p-4">
            <summary className="cursor-pointer text-sm font-black uppercase tracking-wider text-foreground/60">Drum pads and arpeggiator</summary>
            <div className="mt-3 mb-4 flex flex-wrap gap-1.5" aria-label="Drum pads">
              {DRUM_PADS.map((pad) => (
                <button key={pad.voice} type="button"
                  onPointerDown={() => void ensureEngine().then((engine) => engine.hitDrum(pad.voice))}
                  className="rounded-xl bg-foreground/5 px-3 py-2 text-xs font-black uppercase tracking-wider text-foreground/70 hover:text-foreground">
                  {pad.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 font-black">
                <input type="checkbox" checked={arp.on}
                  onChange={(event) => void ensureEngine().then(() => applyArp({ ...arp, on: event.target.checked }))}
                  className="h-5 w-5 accent-[var(--color-primary)]" />
                Arpeggiator
              </label>
              <VisualSelect art="synth" value={arp.pattern} aria-label="Arp pattern"
                onChange={(event) => applyArp({ ...arp, pattern: event.target.value as ArpPattern })}
                className="rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm font-bold">
                <option value="up">Up</option>
                <option value="down">Down</option>
                <option value="up-down">Up-down</option>
                <option value="random">Random</option>
              </VisualSelect>
              <VisualSelect art="synth" value={arp.division} aria-label="Arp rate"
                onChange={(event) => applyArp({ ...arp, division: event.target.value as ArpSettings['division'] })}
                className="rounded-xl border border-foreground/10 bg-background px-3 py-2 text-sm font-bold">
                {ARP_DIVISIONS.map((division) => <option key={division} value={division}>{division}</option>)}
              </VisualSelect>
              <label className="flex items-center gap-2 text-sm font-bold text-foreground/65">
                Octaves {arp.octaves}
                <input type="range" min={0} max={3} step={1} value={arp.octaves}
                  onChange={(event) => applyArp({ ...arp, octaves: Number(event.target.value) })} className="accent-[var(--color-primary)]" />
              </label>
              <label className="flex items-center gap-2 text-sm font-bold text-foreground/65">
                Gate {Math.round(arp.gate * 100)}%
                <input type="range" min={10} max={100} step={5} value={Math.round(arp.gate * 100)}
                  onChange={(event) => applyArp({ ...arp, gate: Number(event.target.value) / 100 })} className="accent-[var(--color-primary)]" />
              </label>
              <span className="text-xs text-foreground/50">Hold a chord with your right hand; arp locks to band tempo.</span>
            </div>
          </details>
        </div>
      </section>
    </main>
  )
}
