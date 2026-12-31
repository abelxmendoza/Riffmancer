import { VisualSelect } from '../ui/VisualSelect'
import { useEffect, useRef, useState } from 'react'
import * as Tone from 'tone'
import { Midi } from '@tonejs/midi'
import { GENRES, getGenre, DRUM_VOICES, DRUM_LABELS, type DrumVoice, type DrumPatternText } from '../../beatmaker/genres'
import { DrumKit } from '../../beatmaker/engine/DrumKit'
import { InputPanel } from '../live/InputPanel'

const GM: Record<DrumVoice, number> = { kick: 36, snare: 38, clap: 39, rim: 37, closedHat: 42, openHat: 46, ride: 51, crash: 49, tomHigh: 50, tomLow: 43 }
const velocity = (hit: string) => hit === 'X' ? 1 : hit === 'x' ? .72 : hit === 'o' ? .32 : 0
const row = (pattern: DrumPatternText, voice: DrumVoice) => (pattern[voice] ?? '').padEnd(16, '.').slice(0, 16)
const initial = getGenre('darkwave')

export function DrumWorkstation() {
  const [genre, setGenre] = useState(initial.id)
  const [bpm, setBpm] = useState(initial.bpm.default)
  const [pattern, setPattern] = useState<DrumPatternText>(initial.drums.main)
  const [swing, setSwing] = useState(initial.swing)
  const [human, setHuman] = useState(.08)
  const [playing, setPlaying] = useState(false)
  const [starting, setStarting] = useState(false)
  const [step, setStep] = useState(-1)
  const [error, setError] = useState('')
  const live = useRef({ pattern, bpm, swing, human })
  live.current = { pattern, bpm, swing, human }
  const engine = useRef<{ kit: DrumKit; limiter: Tone.Limiter; loop: Tone.Loop } | null>(null)
  const generation = useRef(0)
  const fill = useRef(false)
  const genreRef = useRef(genre)
  genreRef.current = genre

  function stop() {
    generation.current++
    const current = engine.current
    engine.current = null
    if (current) {
      current.loop.dispose()
      current.kit.dispose()
      current.limiter.dispose()
      Tone.getTransport().stop()
    }
    fill.current = false
    setPlaying(false)
    setStarting(false)
    setStep(-1)
  }

  useEffect(() => () => {
    generation.current++
    const current = engine.current
    if (current) {
      current.loop.dispose()
      current.kit.dispose()
      current.limiter.dispose()
      Tone.getTransport().stop()
      engine.current = null
    }
  }, [])

  useEffect(() => {
    if (engine.current) Tone.getTransport().bpm.value = bpm
  }, [bpm])

  async function play() {
    if (engine.current || starting) return
    const token = ++generation.current
    setStarting(true)
    setError('')
    try {
      await Tone.start()
      if (token !== generation.current) return
      const kit = new DrumKit()
      const limiter = new Tone.Limiter(-3).toDestination()
      kit.output.connect(limiter)
      kit.applyKit(getGenre(genreRef.current).sounds.kit)
      let index = 0
      let fillBar = false
      const loop = new Tone.Loop((time) => {
        const settings = live.current
        if (index === 0) { fillBar = fill.current; fill.current = false }
        const beat = fillBar ? getGenre(genreRef.current).drums.fill : settings.pattern
        const offset = index % 2 ? settings.swing * 60 / settings.bpm / 4 : 0
        for (const voice of DRUM_VOICES) {
          const v = velocity(row(beat, voice)[index])
          if (v) kit.hit(voice, time + offset, Math.max(.05, Math.min(1, v + (Math.random() * 2 - 1) * settings.human)))
        }
        const shown = index
        Tone.getDraw().schedule(() => { if (generation.current === token) setStep(shown) }, time + offset)
        index = (index + 1) % 16
      }, '16n')
      engine.current = { kit, limiter, loop }
      await kit.loaded()
      if (token !== generation.current) return
      const transport = Tone.getTransport()
      transport.bpm.value = live.current.bpm
      loop.start(0)
      transport.start()
      setPlaying(true)
    } catch (reason) {
      if (token === generation.current) { stop(); setError(String(reason)) }
    } finally {
      if (token === generation.current) setStarting(false)
    }
  }

  function choose(id: string) {
    stop()
    const preset = getGenre(id)
    setGenre(id); setBpm(preset.bpm.default); setSwing(preset.swing); setPattern(preset.drums.main)
  }

  function edit(voice: DrumVoice, index: number) {
    setPattern(old => {
      const hits = row(old, voice).split('')
      hits[index] = ({ '.': 'x', x: 'X', X: 'o', o: '.' } as Record<string, string>)[hits[index]] ?? '.'
      return { ...old, [voice]: hits.join('') }
    })
  }

  function exportMidi() {
    const midi = new Midi()
    midi.header.setTempo(bpm)
    const track = midi.addTrack()
    track.channel = 9
    track.name = 'Riffmancer drums'
    const duration = 60 / bpm / 4
    for (let bar = 0; bar < 4; bar++) {
      for (const voice of DRUM_VOICES) {
        for (let i = 0; i < 16; i++) {
          const v = velocity(row(pattern, voice)[i])
          if (v) track.addNote({ midi: GM[voice], time: (bar * 16 + i + (i % 2 ? swing : 0)) * duration, duration: duration * .8, velocity: v })
        }
      }
    }
    const url = URL.createObjectURL(new Blob([new Uint8Array(midi.toArray())], { type: 'audio/midi' }))
    const a = document.createElement('a')
    a.href = url; a.download = 'riffmancer-drums.mid'; a.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
    <main className="min-w-0 space-y-5 rounded-3xl border border-foreground/10 bg-surface p-4 sm:p-6">
      <p className="text-xs font-black uppercase tracking-widest text-primary">Garage workstation</p>
      <h1 className="font-display text-4xl font-black uppercase">Drum machine</h1>
      <p className="text-sm text-foreground/60">Your drummer, without the hardware. Loop a beat and play your own bass.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={() => playing || starting ? stop() : void play()}>{starting ? 'Cancel loading' : playing ? 'Stop' : 'Play drums'}</button>
        <VisualSelect art="genre" aria-label="Genre" className="rounded-xl bg-background p-2" value={genre} onChange={e => choose(e.target.value)}>{GENRES.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</VisualSelect>
        <label>BPM <input className="w-20 rounded-lg bg-background p-2" type="number" min={40} max={240} value={bpm} onChange={e => setBpm(Math.max(40, Math.min(240, Number(e.target.value) || 40)))} /></label>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="overflow-x-auto"><div className="min-w-[620px] space-y-2">
        {DRUM_VOICES.map(voice => <div key={voice} className="flex items-center gap-1">
          <span className="w-24 shrink-0 text-xs font-bold">{DRUM_LABELS[voice]}</span>
          {row(pattern, voice).split('').map((hit, i) => <button key={i} type="button" aria-label={DRUM_LABELS[voice] + ' step ' + (i+1) + ' ' + hit} aria-pressed={hit !== '.'} onClick={() => edit(voice, i)} className={'h-9 flex-1 rounded border text-xs ' + (step === i ? 'border-primary' : 'border-foreground/10') + (hit === '.' ? ' bg-background' : ' bg-primary text-background') + (i % 4 === 0 ? ' ml-1' : '')}>{hit === '.' ? '' : hit}</button>)}
        </div>)}
      </div></div>
      <p className="text-xs text-foreground/60">Click to cycle rest → hit → accent → ghost → rest.</p>
      <label className="block">Swing {Math.round(swing*100)}% <input className="w-full" type="range" min={0} max={.5} step={.01} value={swing} onChange={e => setSwing(Number(e.target.value))}/></label>
      <label className="block">Velocity variation {Math.round(human*100)}% <input className="w-full" type="range" min={0} max={.25} step={.01} value={human} onChange={e => setHuman(Number(e.target.value))}/></label>
      <div className="flex flex-wrap gap-3">
        <button onClick={() => setPattern(getGenre(genre).drums.main)}>Beat A</button>
        <button onClick={() => setPattern(getGenre(genre).drums.alt)}>Beat B</button>
        <button disabled={!playing} onClick={() => { fill.current = true }}>Fill next bar</button>
        <button onClick={() => setPattern({})}>Clear</button>
        <button className="btn-primary" onClick={exportMidi}>Export 4-bar MIDI</button>
      </div>
    </main>
    <InputPanel bpm={bpm}/>
  </div>
}
