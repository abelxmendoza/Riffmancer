import * as Tone from 'tone'
import { getGenre } from '../beatmaker/genres'
import { AudioEngine } from '../beatmaker/engine/AudioEngine'
import { publishStage } from '../stage/bus'
import { barRoots, energyOf, learnGroove, type Groove } from './groove'
import { NoteListener, type JamInstrument, type JamNote } from './listen'
import { JamTicker, partsFor, type JamPlan } from './ticker'

/**
 * A jam in the browser: listens to your instrument, learns your groove, then brings in a band
 * that keeps listening. Audio-clock times throughout, so the band lands on your one.
 */

const WORKLET = `
class RiffmancerListen extends AudioWorkletProcessor {
  constructor() { super(); this.buffer = new Float32Array(512); this.filled = 0; this.start = 0 }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0]
    if (!channel) return true
    if (this.filled === 0) this.start = currentFrame
    this.buffer.set(channel, this.filled)
    this.filled += channel.length
    if (this.filled >= this.buffer.length) {
      this.port.postMessage({ frame: this.start, data: this.buffer.slice(0, this.filled) })
      this.filled = 0
    }
    return true
  }
}
registerProcessor('riffmancer-listen', RiffmancerListen)
`

export type JamPhase = 'off' | 'listening' | 'jamming'

export interface JamSettings {
  instrument: JamInstrument
  genreId: string
  drums: boolean
  harmony: boolean
  /** Hear your own instrument through the speakers (off when your amp or interface already does). */
  monitor: boolean
  deviceId?: string
}

export interface JamStatus {
  phase: JamPhase
  heard: number
  lastNote?: number
  groove?: Groove
  energy: 0 | 1 | 2
  /** What the band does right now, in words. */
  said: string
}

const STAGE_PART: Record<JamInstrument, 'bass' | 'chords' | 'lead' | undefined> = { bass: 'bass', guitar: 'chords', keys: 'lead', other: undefined }
const loadedContexts = new WeakSet<object>()

export class JamSession {
  private stream: MediaStream | undefined
  private source: MediaStreamAudioSourceNode | undefined
  private node: AudioWorkletNode | undefined
  private monitorGain: GainNode | undefined
  private sink: GainNode | undefined
  private listener: NoteListener | undefined
  private engine: AudioEngine<JamTicker> | undefined
  private notes: JamNote[] = []
  private listenFrom = 0
  private lastGuess: Groove | undefined
  private plan: JamPlan | undefined
  /** Audio-clock time of your first downbeat with the band (bar 0 of the band). */
  private bandDownbeat = 0
  private settings: JamSettings
  private status: JamStatus = { phase: 'off', heard: 0, energy: 1, said: '' }

  constructor(settings: JamSettings, private readonly onStatus: (status: JamStatus) => void) {
    this.settings = settings
  }

  private set(next: Partial<JamStatus>) {
    this.status = { ...this.status, ...next }
    this.onStatus(this.status)
  }

  private get raw() {
    return Tone.getContext().rawContext as AudioContext
  }

  /** Opens the input and starts listening. Call from a click. */
  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser can\'t open an audio input. Try Chrome, Edge or Firefox on https or localhost.')
    await Tone.start()
    const raw = this.raw
    if (!raw.audioWorklet) throw new Error('Jamming needs a secure page (https or localhost) and a current browser.')
    if (!loadedContexts.has(raw)) {
      const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }))
      try { await raw.audioWorklet.addModule(url) } finally { URL.revokeObjectURL(url) }
      loadedContexts.add(raw)
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: this.settings.deviceId ? { exact: this.settings.deviceId } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      })
    } catch (error) {
      const name = (error as { name?: string }).name
      throw new Error(name === 'NotAllowedError' ? 'The browser blocked the mic or input. Allow it in the address bar and try again.' : name === 'NotFoundError' ? 'No mic or audio input found. Plug in your interface or use the laptop mic.' : 'Couldn\'t open the audio input.')
    }
    this.source = raw.createMediaStreamSource(this.stream)
    this.node = Tone.getContext().createAudioWorkletNode('riffmancer-listen', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' })
    // The worklet only runs while connected to the output; this keeps it silent.
    this.sink = raw.createGain()
    this.sink.gain.value = 0
    this.source.connect(this.node).connect(this.sink).connect(raw.destination)
    this.monitorGain = raw.createGain()
    this.monitorGain.gain.value = this.settings.monitor ? 1 : 0
    this.source.connect(this.monitorGain).connect(raw.destination)
    this.listener = new NoteListener(raw.sampleRate, this.settings.instrument)
    this.node.port.onmessage = (event: MessageEvent<{ frame: number; data: Float32Array }>) => this.onBlock(event.data.data, event.data.frame)
    this.listen()
  }

  /** Forgets the groove and listens fresh (a new riff). The band stops until it locks in again. */
  listen() {
    this.engine?.stop()
    this.notes = []
    this.lastGuess = undefined
    this.plan = undefined
    this.listenFrom = this.raw.currentTime
    this.set({ phase: 'listening', heard: 0, groove: undefined, said: 'Listening. Play your riff a couple of times.' })
  }

  update(settings: Partial<JamSettings>) {
    const instrumentChanged = settings.instrument && settings.instrument !== this.settings.instrument
    this.settings = { ...this.settings, ...settings }
    if (this.monitorGain) this.monitorGain.gain.value = this.settings.monitor ? 1 : 0
    if (instrumentChanged && this.listener) this.listener = new NoteListener(this.raw.sampleRate, this.settings.instrument)
    if (this.plan) {
      this.plan = { ...this.plan, genre: getGenre(this.settings.genreId), parts: partsFor(this.settings.instrument, this.settings) }
      if (settings.genreId) this.engine?.setTempo(this.status.groove?.bpm ?? 120, this.plan.genre.swing)
    }
  }

  private onBlock(data: Float32Array, frame: number) {
    if (!this.listener) return
    const heard = this.listener.feed(data, frame)
    if (!heard.length) return
    const part = STAGE_PART[this.settings.instrument]
    for (const note of heard) {
      this.notes.push(note)
      if (part && note.midi !== undefined) publishStage({ kind: 'on', part, notes: [note.midi], velocity: note.velocity, seconds: 0.35 })
    }
    // Keep the last 30 seconds.
    const keepFrom = this.raw.currentTime - 30
    if (this.notes.length > 400 || this.notes[0]?.time < keepFrom) this.notes = this.notes.filter((note) => note.time >= keepFrom)
    const last = heard[heard.length - 1]
    this.set({ heard: this.status.heard + heard.length, lastNote: last.midi ?? this.status.lastNote })
    if (this.status.phase === 'listening') this.tryToLock()
  }

  /** Locks in once two guesses in a row agree on the tempo and the loop. */
  private tryToLock() {
    const genre = getGenre(this.settings.genreId)
    const notes = this.notes.filter((note) => note.time >= this.listenFrom)
    const guess = learnGroove(notes.slice(-48), genre)
    if (!guess) return
    const previous = this.lastGuess
    this.lastGuess = guess
    const agrees = previous && Math.abs(previous.bpm - guess.bpm) <= 2 && previous.roots.join() === guess.roots.join()
    if (!agrees || guess.confidence < 0.08) return
    void this.bringInBand(guess)
  }

  private async bringInBand(groove: Groove) {
    const genre = getGenre(this.settings.genreId)
    this.maybeRoots = undefined
    this.plan = { genre, key: groove.key, roots: groove.roots, parts: partsFor(this.settings.instrument, this.settings), energy: energyOf(this.notes.slice(-16), groove.bpm) }
    this.set({ phase: 'jamming', groove, energy: this.plan.energy, said: `Locked in at ${groove.bpm} BPM. Band comes in on the next one.` })
    if (!this.engine) {
      this.engine = await AudioEngine.withTicker(new JamTicker(() => this.plan!), { bass: genre.sounds.bass, chords: genre.sounds.chords, lead: genre.sounds.lead }, genre.sounds.kit, (tick) => { if (tick.step === 0) this.onBar(tick.bar) })
    }
    if (!this.plan) return
    this.engine.setTempo(groove.bpm, genre.swing)
    // The next downbeat of your riff, at least a quarter second away, minus the output delay so
    // the band's one reaches your ears on your one.
    const bar = (60 / groove.bpm) * 4
    const now = this.raw.currentTime
    const outputDelay = (this.raw.outputLatency || 0) + (this.raw.baseLatency || 0)
    let downbeat = groove.downbeat
    while (downbeat - outputDelay < now + 0.25) downbeat += bar
    this.bandDownbeat = downbeat
    this.engine.playAt(downbeat - outputDelay)
  }

  /** Every bar: how hard you're playing, and whether your riff changed. */
  /** A new riff heard once, waiting to be heard again before the band follows. */
  private maybeRoots?: number[]

  private onBar(bar: number) {
    const groove = this.status.groove
    const plan = this.plan
    if (!groove || !plan) return
    const barSeconds = (60 / groove.bpm) * 4
    const recent = this.notes.filter((note) => note.time >= this.raw.currentTime - barSeconds * 2)
    const energy = recent.length ? energyOf(recent, groove.bpm) : 0
    const loop = plan.roots.length
    let roots = plan.roots
    if (bar >= loop && bar % loop === 0) {
      // Your last full loop, bar by bar, against what the band is playing.
      const heard = barRoots(this.notes, this.bandDownbeat + (bar - loop) * barSeconds, groove.bpm, loop)
      const changed = heard.filter((root, index) => root !== undefined && root !== plan.roots[index]).length
      const candidate = heard.map((root, index) => root ?? plan.roots[index])
      // Follow a new riff only once you've played it twice in a row, so one misheard note
      // doesn't send the band somewhere else.
      if (changed * 2 >= loop && this.maybeRoots?.join() === candidate.join()) roots = candidate
      this.maybeRoots = changed * 2 >= loop ? candidate : undefined
    }
    const said = roots !== plan.roots ? 'You changed the riff, so the band follows.' : energy === 2 ? 'You\'re digging in: the band pushes harder.' : energy === 0 ? 'Laying back with you.' : 'Locked in with you.'
    this.plan = { ...plan, roots, energy }
    if (energy !== this.status.energy || said !== this.status.said) this.set({ energy, said, groove: roots !== plan.roots ? { ...groove, roots } : groove })
  }

  stop() {
    this.engine?.stop()
    this.node?.port.close()
    this.node?.disconnect()
    this.source?.disconnect()
    this.monitorGain?.disconnect()
    this.sink?.disconnect()
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = undefined
    this.listener = undefined
    this.plan = undefined
    this.set({ phase: 'off', said: '' })
  }

  dispose() {
    this.stop()
    this.engine?.dispose()
    this.engine = undefined
  }
}
