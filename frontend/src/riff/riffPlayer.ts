import * as Tone from 'tone'
import { loadNotes } from '../beatmaker/engine/trimStart'
import { getInstrument, instrumentSource } from '../song/instruments'
import { riffSteps, type Riff } from './notes'

/**
 * Plays a riff on a recorded instrument (the same bundled ones the song uses), with an optional
 * click, looping. One player for the Riff Lab; each preview stops the last one.
 */
export class RiffPreview {
  private samplers = new Map<string, Promise<Tone.Sampler>>()
  private part?: Tone.Part
  private click?: Tone.Loop
  private clickSynth?: Tone.MembraneSynth
  private stepLoop?: Tone.Loop
  private output = new Tone.Gain(0.9).toDestination()

  private sampler(id: string): Promise<Tone.Sampler> {
    let ready = this.samplers.get(id)
    if (!ready) {
      const instrument = getInstrument(id)
      const source = instrumentSource(id)
      ready = new Promise((resolve, reject) => {
        if (!instrument || !source) { reject(new Error(`No instrument "${id}"`)); return }
        loadNotes(source).then((urls) => {
          const sampler = new Tone.Sampler({ urls, release: instrument.release }).connect(this.output)
          sampler.volume.value = instrument.gain + 4
          resolve(sampler)
        }, () => reject(new Error('That instrument could not load. Check the connection or pick a bundled one.')))
      })
      this.samplers.set(id, ready)
      ready.catch(() => this.samplers.delete(id))
    }
    return ready
  }

  /** Starts loading an instrument before it's needed. */
  preload(id: string) {
    void this.sampler(id).catch(() => undefined)
  }

  async play(riff: Riff, instrumentId: string, options: { loop?: boolean; click?: boolean; onStep?: (step: number) => void; onEnd?: () => void } = {}) {
    await Tone.start()
    this.stop()
    const sampler = await this.sampler(instrumentId)
    const transport = Tone.getTransport()
    transport.bpm.value = riff.bpm
    const sixteenth = Tone.Time('16n').toSeconds()
    const total = riffSteps(riff)
    this.part = new Tone.Part((time, note: { midi: number; length: number; velocity: number }) => {
      sampler.triggerAttackRelease(Tone.Frequency(note.midi, 'midi').toFrequency(), note.length * sixteenth * 0.95, time, note.velocity)
    }, riff.notes.map((note) => [note.step * sixteenth, note] as [number, typeof note]))
    this.part.loop = options.loop ?? true
    this.part.loopEnd = total * sixteenth
    this.part.start(0)
    if (options.click) {
      this.clickSynth ??= new Tone.MembraneSynth({ pitchDecay: 0.01, octaves: 2, envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 } }).connect(this.output)
      this.clickSynth.volume.value = -14
      let beat = 0
      this.click = new Tone.Loop((time) => {
        this.clickSynth?.triggerAttackRelease(beat % 4 === 0 ? 'C6' : 'G5', 0.03, time)
        beat += 1
      }, '4n').start(0)
    }
    let step = 0
    this.stepLoop = new Tone.Loop((time) => {
      const current = step % total
      Tone.getDraw().schedule(() => options.onStep?.(current), time)
      step += 1
      if (!(options.loop ?? true) && step > total) {
        Tone.getDraw().schedule(() => { this.stop(); options.onEnd?.() }, time)
      }
    }, '16n').start(0)
    transport.position = 0
    transport.start('+0.05')
  }

  stop() {
    const transport = Tone.getTransport()
    transport.stop()
    transport.cancel()
    this.part?.dispose()
    this.click?.dispose()
    this.stepLoop?.dispose()
    this.part = undefined
    this.click = undefined
    this.stepLoop = undefined
    for (const ready of this.samplers.values()) void ready.then((sampler) => sampler.releaseAll()).catch(() => undefined)
  }

  dispose() {
    this.stop()
    for (const ready of this.samplers.values()) void ready.then((sampler) => sampler.dispose()).catch(() => undefined)
    this.clickSynth?.dispose()
    this.output.dispose()
  }
}
