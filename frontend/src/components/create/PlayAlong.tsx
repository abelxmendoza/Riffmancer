import { useCallback, useEffect, useRef, useState } from 'react'
import * as Tone from 'tone'
import { loadNotes } from '../../beatmaker/engine/trimStart'
import type { SynthPart } from '../../beatmaker/engine/types'
import type { SynthPatch } from '../../beatmaker/genres'
import { COMPUTER_LEAD_KEYS } from '../../beatmaker/input/keymap'
import { MidiInput, type MidiStatus } from '../../beatmaker/input/midi'
import { NOTE_NAMES, scaleStepToMidi, snapToScale } from '../../beatmaker/theory'
import { getInstrument, instrumentSource } from '../../song/instruments'
import type { SongSpec } from '../../song/spec'
import { KeyboardView } from '../beatmaker/KeyboardView'
import { Toggle } from '../beatmaker/Slider'

type Voice = { attack: (midi: number, velocity: number) => void; release: (midi: number) => void; dispose: () => void }

const PART_NAMES: Record<SynthPart, string> = { lead: 'Melody', chords: 'Chords', bass: 'Bass' }

/** One of the song's own sounds, playable live: the recorded instrument if it has one, else its synth. */
function makeVoice(patch: SynthPatch): Voice {
  const output = new Tone.Gain(0.8).toDestination()
  const shift = (midi: number) => Tone.Frequency(midi + patch.octave * 12, 'midi').toFrequency()
  const instrument = patch.sample ? getInstrument(patch.sample) : undefined
  const source = patch.sample ? instrumentSource(patch.sample) : undefined
  if (instrument && source) {
    let sampler: Tone.Sampler | undefined, gone = false
    loadNotes(source).then((urls) => {
      if (gone) return
      sampler = new Tone.Sampler({ urls, release: instrument.release }).connect(output)
      sampler.volume.value = instrument.gain + 4
    }, () => undefined)
    return {
      attack: (midi, velocity) => { if (sampler?.loaded) sampler.triggerAttack(shift(midi), undefined, velocity) },
      release: (midi) => { if (sampler?.loaded) sampler.triggerRelease(shift(midi)) },
      dispose: () => { gone = true; sampler?.dispose(); output.dispose() },
    }
  }
  const filter = new Tone.Filter({ frequency: patch.cutoff, Q: patch.resonance, type: 'lowpass' }).connect(output)
  const synth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: patch.wave.replace('fat', '') as 'sine' },
    envelope: { attack: patch.attack, decay: patch.decay, sustain: patch.sustain, release: patch.release },
  }).connect(filter)
  synth.volume.value = Math.min(-6, patch.volume)
  return {
    attack: (midi, velocity) => synth.triggerAttack(shift(midi), undefined, velocity),
    release: (midi) => synth.triggerRelease(shift(midi)),
    dispose: () => { synth.dispose(); filter.dispose(); output.dispose() },
  }
}

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement && ((target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range') || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)

/**
 * Play along with the song on a MIDI keyboard, the computer keys or the screen, using the song's
 * own sounds. Locked to the song's key by default, so every note fits.
 */
export function PlayAlong({ song, fixedPart }: { song: SongSpec; /** Plays only this part's sound and hides the chooser (the Instruments page). */ fixedPart?: SynthPart }) {
  const [chosen, setPart] = useState<SynthPart>('lead')
  const part = fixedPart ?? chosen
  const [lock, setLock] = useState(true)
  const [status, setStatus] = useState<MidiStatus>({ state: 'pending' })
  const [active, setActive] = useState<Set<number>>(new Set())
  const voice = useRef<Voice | undefined>(undefined)
  const held = useRef(new Map<number, number>())
  const settings = useRef({ lock, root: song.root, scale: song.scale })
  settings.current = { lock, root: song.root, scale: song.scale }

  const patch = song.sounds[part]
  // The voice is built on first use (audio can only start after a click or key press), and rebuilt when the sound changes.
  useEffect(() => () => { voice.current?.dispose(); voice.current = undefined }, [patch])

  const press = useCallback((note: number, velocity = 0.8) => {
    void Tone.start()
    voice.current ??= makeVoice(patch)
    const { lock: locked, root, scale } = settings.current
    const midi = locked ? snapToScale(note, root, scale) : note
    held.current.set(note, midi)
    voice.current.attack(midi, velocity)
    setActive((current) => new Set(current).add(note))
  }, [patch])

  const release = useCallback((note: number) => {
    const midi = held.current.get(note)
    held.current.delete(note)
    if (midi !== undefined) voice.current?.release(midi)
    setActive((current) => { const next = new Set(current); next.delete(note); return next })
  }, [])

  const pressRef = useRef(press)
  pressRef.current = press
  const releaseRef = useRef(release)
  releaseRef.current = release

  useEffect(() => {
    const midi = new MidiInput((message) => {
      if (message.kind === 'noteOn') pressRef.current(message.note, message.velocity)
      else if (message.kind === 'noteOff') releaseRef.current(message.note)
    }, setStatus)
    void midi.connect()
    return () => midi.disconnect()
  }, [])

  useEffect(() => {
    const keyNote = (key: string) => {
      const index = COMPUTER_LEAD_KEYS.indexOf(key.toLowerCase())
      return index < 0 ? undefined : scaleStepToMidi(index, settings.current.root, settings.current.scale, 60)
    }
    const down = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return
      const note = keyNote(event.key)
      if (note !== undefined) { event.preventDefault(); pressRef.current(note) }
    }
    const up = (event: KeyboardEvent) => {
      const note = keyNote(event.key)
      if (note !== undefined) releaseRef.current(note)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [])

  const midiText = status.state === 'ready'
    ? (status.devices.length ? `🎹 ${status.devices.map((device) => device.name).join(', ')}` : 'No MIDI keyboard found. Plug one in, it connects by itself.')
    : status.state === 'unsupported' ? "This browser can't use MIDI keyboards. Use Chrome or Edge, or play with the keys below."
      : status.state === 'denied' ? 'MIDI access was blocked. Allow it for this site to use your keyboard.' : 'Looking for MIDI keyboards…'

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-foreground/70">
        Jam over the song with its own sounds. Play a MIDI keyboard, the screen, or the computer keys <strong className="text-foreground">A to '</strong>.
        {lock ? ` Locked to ${NOTE_NAMES[song.root]} ${song.scale}, so every note fits.` : ' Notes play exactly as pressed.'}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {!fixedPart && <div className="flex gap-1 rounded-full bg-foreground/5 p-1" role="radiogroup" aria-label="Sound to play">
          {(['lead', 'chords', 'bass'] as SynthPart[]).map((value) => (
            <button key={value} type="button" role="radio" aria-checked={part === value} onClick={() => setPart(value)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${part === value ? 'bg-secondary text-background' : 'text-foreground/60 hover:text-foreground'}`}>
              {PART_NAMES[value]}: {song.sounds[value].name}
            </button>
          ))}
        </div>}
        <Toggle label="Lock to key" on={lock} onClick={() => setLock((value) => !value)} />
      </div>
      <p className="text-xs text-foreground/55" role="status">{midiText}</p>
      <KeyboardView low={48} high={84} mode="synth" splitNote={0} root={song.root} scale={song.scale} scaleLock={lock} active={active} onPress={(note) => press(note)} onRelease={release} />
    </div>
  )
}
