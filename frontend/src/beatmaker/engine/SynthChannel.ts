import * as Tone from 'tone'
import type { SynthPatch } from '../genres'
import { midiToFrequency } from '../theory'
import { getInstrument, instrumentSource } from '../../song/instruments'
import { isMine, mySampleBytes } from '../../services/mySamples'
import { DriveStage } from './DriveStage'
import { AcidLadder } from '../../fx/engine/nodes'
import { ACID_EBM, ACID_OFF } from '../../fx/params'

/**
 * One polyphonic synthesizer with its own effect rack:
 * oscillator → filter (with envelope) → drive → chorus → compressor → reverb → volume,
 * with the echoes on a send: compressor → delay → filter (dark to bright) → reverb.
 * Used for the bass, the chord instrument, and the playable lead synth.
 * A patch with `sample` plays a recorded instrument (Tone.Sampler) through the same rack instead.
 */
/** A patch's distortion pedal settings. Recordings already carry grit, so they get less (scale). */
export function driveSettings(patch: SynthPatch, scale: number) {
  // A chosen distortion type is a deliberate pedal, so it keeps most of its bite on recordings too.
  const amount = patch.drive * (patch.driveType ? Math.max(scale, 0.75) : scale)
  return { amount: scale < 1 && patch.drive <= 0.15 && !patch.driveType ? 0 : amount, type: patch.driveType, tone: patch.driveTone, mix: patch.driveMix, tight: patch.ampTight, cab: patch.cab }
}

/** How far a chorus lift goes: filters open by this factor, reverb up, level up in dB. */
export const LIFT = { open: 1.6, reverb: 0.12, gain: 1 }
/** How much each part comes up in a lift, in dB: the guitar answer most. */
export const LIFT_GAIN = { bass: 1, chords: 1, lead: 2.5 } as const

/** The echo filter's cutoff: 0 is a dark dub echo (900 Hz), 1 is bright (9 kHz). */
export function delayToneHz(tone = 0.6) {
  return Math.round(900 * Math.pow(10, Math.max(0, Math.min(1, tone))))
}

/** Where a palm-muted note's highs roll off before the amp. */
const PALM_MUTE_HZ = 1900

export class SynthChannel {
  readonly synth: Tone.PolySynth<Tone.MonoSynth>
  private readonly acid = new AcidLadder(ACID_OFF)
  private readonly drive = new DriveStage()
  private readonly cabinet = new Tone.Filter({ type: 'lowpass', frequency: 7000, rolloff: -24 })
  private readonly chorus = new Tone.Chorus({ frequency: 1.2, delayTime: 3.5, depth: 0.7, spread: 180, wet: 0 }).start()
  private readonly compressor = new Tone.Compressor({ threshold: 0, ratio: 1, attack: 0.005, release: 0.15 })
  private readonly makeup = new Tone.Gain(1)
  private readonly delay = new Tone.FeedbackDelay({ delayTime: '8n.', feedback: 0.3, wet: 1 })
  private readonly delayHigh = new Tone.Filter({ type: 'highpass', frequency: 250, rolloff: -12 })
  private readonly delayLow = new Tone.Filter({ type: 'lowpass', frequency: 5000, rolloff: -12 })
  private readonly delaySend = new Tone.Gain(0)
  private readonly liftGain = new Tone.Volume(0)
  private lifted = false
  private readonly reverb = new Tone.Reverb({ decay: 2.8, preDelay: 0.01, wet: 0 })
  readonly output = new Tone.Volume(0)
  private patch: SynthPatch
  /** Held notes with the frequency they were attacked at, so a later octave change can't strand them. */
  private readonly held = new Map<number, { count: number; frequency: number }>()
  /** The recorded instrument, when the patch names one and it has loaded. */
  private sampler?: Tone.Sampler
  private samplerId?: string
  private samplerReady: Promise<void> = Promise.resolve()
  private readonly sampleTone = new Tone.Filter({ type: 'lowpass', frequency: 14000, rolloff: -12 })

  constructor(patch: SynthPatch, voices = 8) {
    this.patch = patch
    this.synth = new Tone.PolySynth(Tone.MonoSynth, { maxPolyphony: voices } as never)
    this.synth.connect(this.acid.input)
    this.acid.output.connect(this.drive.input)
    this.drive.output.chain(this.cabinet, this.chorus, this.compressor, this.makeup, this.reverb, this.liftGain, this.output)
    this.makeup.chain(this.delay, this.delayHigh, this.delayLow, this.delaySend, this.reverb)
    this.sampleTone.connect(this.drive.input)
    this.applyPatch(patch)
  }

  get currentPatch(): SynthPatch {
    return this.patch
  }

  applyPatch(patch: SynthPatch) {
    this.patch = patch
    const fat = patch.wave.startsWith('fat')
    this.synth.set({
      oscillator: fat ? { type: patch.wave, spread: patch.spread, count: 3 } : { type: patch.wave },
      envelope: { attack: patch.attack, decay: patch.decay, sustain: patch.sustain, release: patch.release },
      filter: { type: 'lowpass', Q: patch.resonance, rolloff: -24 },
      filterEnvelope: {
        attack: Math.min(patch.attack, 0.05),
        decay: patch.filterDecay,
        sustain: 0,
        release: patch.release,
        baseFrequency: patch.cutoff,
        octaves: Math.max(0, patch.filterEnv),
      },
      portamento: patch.glide,
    } as never)
    this.acid.apply(patch.acid ? { ...ACID_EBM, amount: patch.acid } : ACID_OFF)
    this.drive.set(driveSettings(patch, 1))
    this.cabinet.frequency.value = Math.min(16000, (patch.cabinet ?? (patch.drive > 0.4 ? 5200 : 12000)) * (this.lifted ? LIFT.open : 1))
    this.chorus.wet.value = patch.chorus
    const squeeze = Math.max(0, Math.min(1, patch.compress ?? 0))
    this.compressor.threshold.value = -28 * squeeze
    this.compressor.ratio.value = 1 + 7 * squeeze
    this.makeup.gain.value = Tone.dbToGain(9 * squeeze)
    this.delaySend.gain.value = patch.delay * 0.6
    this.delayLow.frequency.value = delayToneHz(patch.delayTone)
    this.reverb.wet.value = Math.min(1, patch.reverb + (this.lifted ? LIFT.reverb : 0))
    this.synth.volume.value = patch.volume
    this.useSample(patch)
  }

  /**
   * The chorus lift: the filter on recorded and driven sounds opens, the reverb grows and the
   * part comes up a little (gain in dB, more for the lead). Ramped from `time` over a beat.
   */
  setLift(on: boolean, time: number, gainDb = LIFT.gain) {
    if (on === this.lifted) return
    this.lifted = on
    const ramp = 0.25
    const open = on ? LIFT.open : 1
    const sampleHz = Math.max(400, Math.min(18000, this.patch.cutoff * 4)) * open
    this.sampleTone.frequency.linearRampTo(Math.min(18000, sampleHz), ramp, time)
    this.cabinet.frequency.linearRampTo(Math.min(16000, (this.patch.cabinet ?? (this.patch.drive > 0.4 ? 5200 : 12000)) * open), ramp, time)
    this.reverb.wet.linearRampTo(Math.min(1, this.patch.reverb + (on ? LIFT.reverb : 0)), ramp, time)
    this.liftGain.volume.linearRampTo(on ? gainDb : 0, ramp, time)
  }

  /** Resolves once the current recorded instrument (if any) has loaded or failed. */
  loaded(): Promise<void> {
    return this.samplerReady
  }

  /** True while a recorded instrument is playing instead of the synth. */
  get sampled(): boolean {
    return Boolean(this.sampler?.loaded)
  }

  private useSample(patch: SynthPatch) {
    // A sound from the sampler (the player's own recording) or a bundled recorded instrument.
    const mine = isMine(patch.sample) ? { id: patch.sample, gain: 0, release: 1.5 } : undefined
    const instrument = mine ?? getInstrument(patch.sample)
    const root = Math.round(patch.sampleRoot ?? 60)
    const key = mine ? `${mine.id}@${root}` : instrument?.id
    if (key !== this.samplerId) {
      const old = this.sampler
      if (old) { old.releaseAll(); window.setTimeout(() => old.dispose(), 2000) }
      this.sampler = undefined
      this.samplerId = key
      const context = this.output.context
      const source = mine ? undefined : instrument && instrumentSource(instrument.id)
      if (mine) {
        this.samplerReady = (async () => {
          try {
            const buffer = await context.decodeAudioData(await mySampleBytes(mine.id))
            if (this.samplerId !== key) return
            const sampler = new Tone.Sampler({ context, urls: { [root]: buffer }, release: 0.3 }).connect(this.sampleTone)
            this.pendingSampler = sampler
            this.sampler = sampler
            this.applySamplerSettings(this.patch, mine)
          } catch {
            // Missing from this browser: keep playing the synth version.
            if (this.samplerId === key) this.samplerId = undefined
          }
        })()
      } else if (instrument && source) {
        this.samplerReady = new Promise<void>((resolve) => {
          const sampler = new Tone.Sampler({
            context,
            urls: source.urls,
            baseUrl: source.baseUrl,
            onload: () => { if (this.samplerId === key) this.sampler = sampler; resolve() },
            // Offline or blocked: keep playing the synth version of the sound.
            onerror: () => { if (this.samplerId === key) this.samplerId = undefined; sampler.dispose(); resolve() },
          }).connect(this.sampleTone)
          this.pendingSampler = sampler
        })
      } else {
        this.samplerReady = Promise.resolve()
      }
    }
    if (instrument) this.applySamplerSettings(patch, instrument)
  }

  private applySamplerSettings(patch: SynthPatch, instrument: { gain: number; release: number }) {
    const target = this.sampler ?? this.pendingSampler
    if (target && !target.disposed) {
      target.set({ attack: Math.min(patch.attack, 0.3), release: Math.max(0.05, Math.min(patch.release, instrument.release * 2)) })
      target.volume.value = instrument.gain + patch.volume + 10
      // Synth cutoffs are low because a raw oscillator is harsh; a recording is already shaped,
      // so the same number opens the tone filter much wider. "Darker" still darkens it.
      this.sampleTone.frequency.value = Math.min(18000, Math.max(400, Math.min(18000, patch.cutoff * 4)) * (this.lifted ? LIFT.open : 1))
      // Recordings like the distorted guitar already carry their own grit: add less on top.
      this.drive.set(driveSettings(patch, 0.45))
    }
  }

  private pendingSampler?: Tone.Sampler

  /** The sound source for this moment: the recorded instrument once loaded, else the synth. */
  private get source(): Tone.PolySynth<Tone.MonoSynth> | Tone.Sampler {
    return this.sampler?.loaded ? this.sampler : this.synth
  }

  private frequencies(notes: number[]) {
    return notes.map((note) => midiToFrequency(note + this.patch.octave * 12))
  }

  play(notes: number[], duration: number, time: number, velocity: number, bendSemitones = 0, palmMute = false) {
    const frequencies = this.frequencies(notes)
    if (palmMute && this.sampler?.loaded) {
      // Palm mute: the hand on the strings kills the highs before the amp, so the chug comes out
      // dark and thumpy. Close the pre-amp filter for this hit only.
      const open = Math.min(18000, Math.max(400, Math.min(18000, this.patch.cutoff * 4)) * (this.lifted ? LIFT.open : 1))
      this.sampleTone.frequency.setValueAtTime(PALM_MUTE_HZ, time)
      this.sampleTone.frequency.setValueAtTime(open, time + duration)
    }
    if (bendSemitones > 0 && duration > 0.08 && !this.sampler?.loaded) {
      // Guitar bend: start at pitch, glide up to the bend target over the note.
      // (A recorded instrument can't bend this way, so it plays straight below.)
      const target = frequencies.map((frequency) => frequency * 2 ** (bendSemitones / 12))
      this.synth.triggerAttack(frequencies, time, velocity)
      const voices = (this.synth as unknown as { _voices?: { oscillator?: { frequency: { rampTo: (value: number, rampTime: number, startTime: number) => void } } }[] })._voices ?? []
      voices.forEach((voice, index) => voice.oscillator?.frequency.rampTo(target[index % target.length], duration * 0.7, time))
      this.synth.triggerRelease(target, time + duration)
    } else {
      this.source.triggerAttackRelease(frequencies, duration, time, velocity)
    }
  }

  /** Starts notes that keep sounding until `release` (for keys held on the keyboard). */
  press(notes: number[], velocity: number) {
    const fresh: number[] = []
    for (const note of notes) {
      const entry = this.held.get(note)
      if (entry) entry.count += 1
      else {
        const [frequency] = this.frequencies([note])
        this.held.set(note, { count: 1, frequency })
        fresh.push(frequency)
      }
    }
    if (fresh.length) this.source.triggerAttack(fresh, Tone.immediate(), velocity)
  }

  release(notes: number[]) {
    const done: number[] = []
    for (const note of notes) {
      const entry = this.held.get(note)
      if (!entry) continue
      entry.count -= 1
      if (entry.count <= 0) {
        this.held.delete(note)
        done.push(entry.frequency)
      }
    }
    if (done.length) { this.synth.triggerRelease(done, Tone.immediate()); this.sampler?.triggerRelease(done, Tone.immediate()) }
  }

  releaseAll() {
    this.held.clear()
    this.synth.releaseAll()
    this.sampler?.releaseAll()
  }

  dispose() {
    this.synth.dispose()
    this.sampler?.dispose()
    this.pendingSampler?.dispose()
    this.sampleTone.dispose()
    this.acid.dispose()
    for (const node of [this.drive, this.cabinet, this.chorus, this.compressor, this.makeup, this.delay, this.delayHigh, this.delayLow, this.delaySend, this.reverb, this.liftGain, this.output]) node.dispose()
  }
}
