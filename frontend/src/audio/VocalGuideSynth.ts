import { midiToFrequency } from '../beatmaker/theory'
import { VOWEL_FORMANTS, type VocalGuideNote, type VocalGuideVowel } from '../practice/vocalGuide'

export interface PlayGuideOptions {
  bpm: number
  vowel: VocalGuideVowel
  onNoteActive?: (noteId: string | null) => void
  onComplete?: () => void
}

/**
 * Local Web Audio formant vocal guide synth (Ooh / Aah / Mmm hum with subtle vibrato).
 * Sounds out singable vocal melodies locally in the browser with zero external model downloads.
 */
export class VocalGuideSynth {
  private context: AudioContext | null = null
  private activeStoppers: Array<() => void> = []
  private timers: number[] = []
  private playing = false

  get isPlaying(): boolean {
    return this.playing
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.context) {
      const Ctor = window.AudioContext
        ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return null
      this.context = new Ctor()
    }
    if (this.context.state === 'suspended') {
      void this.context.resume().catch(() => undefined)
    }
    return this.context
  }

  playPhrase(notes: VocalGuideNote[], options: PlayGuideOptions): void {
    this.stop()
    if (notes.length === 0) {
      options.onComplete?.()
      return
    }
    const context = this.ensureContext()
    if (!context) {
      options.onComplete?.()
      return
    }

    const bpm = Math.max(40, Math.min(240, options.bpm))
    const stepSeconds = 60 / bpm / 4
    const formants = VOWEL_FORMANTS[options.vowel]
    const anchor = context.currentTime + 0.05
    this.playing = true

    const master = context.createGain()
    master.gain.value = 0.28
    master.connect(context.destination)

    let endOffsetSec = 0

    for (const note of notes) {
      const startSec = note.step * stepSeconds
      const durSec = Math.max(0.12, note.durationSteps * stepSeconds * 0.94)
      endOffsetSec = Math.max(endOffsetSec, startSec + durSec)

      const when = anchor + startSec
      const freq = midiToFrequency(note.midi)

      // Glottal sawtooth + sub-harmonic triangle for warmth
      const osc = context.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(freq, when)

      const body = context.createOscillator()
      body.type = 'triangle'
      body.frequency.setValueAtTime(freq, when)

      // Gentle human vibrato (5.4 Hz, ramps in after 160 ms)
      const vib = context.createOscillator()
      vib.frequency.setValueAtTime(5.4, when)
      const vibGain = context.createGain()
      vibGain.gain.setValueAtTime(0, when)
      vibGain.gain.linearRampToValueAtTime(freq * 0.008, when + Math.min(0.22, durSec * 0.5))
      vib.connect(vibGain)
      vibGain.connect(osc.frequency)
      vibGain.connect(body.frequency)

      // Three parallel vocal formant filters (F1, F2, F3)
      const f1 = context.createBiquadFilter()
      f1.type = 'bandpass'
      f1.frequency.setValueAtTime(formants.f1, when)
      f1.Q.value = 4.5

      const f2 = context.createBiquadFilter()
      f2.type = 'bandpass'
      f2.frequency.setValueAtTime(formants.f2, when)
      f2.Q.value = 6.5

      const f3 = context.createBiquadFilter()
      f3.type = 'bandpass'
      f3.frequency.setValueAtTime(formants.f3, when)
      f3.Q.value = 8.0

      const f1Gain = context.createGain()
      f1Gain.gain.value = 1.0
      const f2Gain = context.createGain()
      f2Gain.gain.value = options.vowel === 'mmm' ? 0.35 : 0.72
      const f3Gain = context.createGain()
      f3Gain.gain.value = options.vowel === 'aah' ? 0.32 : 0.16

      const env = context.createGain()
      env.gain.setValueAtTime(0.0001, when)
      env.gain.linearRampToValueAtTime(1.0, when + Math.min(0.06, durSec * 0.25))
      env.gain.setValueAtTime(0.88, when + Math.max(0.06, durSec - 0.08))
      env.gain.exponentialRampToValueAtTime(0.0001, when + durSec)

      osc.connect(f1)
      osc.connect(f2)
      osc.connect(f3)
      body.connect(f1)

      f1.connect(f1Gain)
      f2.connect(f2Gain)
      f3.connect(f3Gain)
      f1Gain.connect(env)
      f2Gain.connect(env)
      f3Gain.connect(env)
      env.connect(master)

      osc.start(when)
      body.start(when)
      vib.start(when)
      osc.stop(when + durSec + 0.02)
      body.stop(when + durSec + 0.02)
      vib.stop(when + durSec + 0.02)

      this.activeStoppers.push(() => {
        try { osc.stop(); body.stop(); vib.stop() } catch { /* already stopped */ }
        try { env.disconnect() } catch { /* disconnected */ }
      })

      const highlightTimer = window.setTimeout(() => {
        if (this.playing) options.onNoteActive?.(note.id)
      }, Math.max(0, Math.round(startSec * 1000)))
      this.timers.push(highlightTimer)
    }

    const doneTimer = window.setTimeout(() => {
      this.playing = false
      options.onNoteActive?.(null)
      options.onComplete?.()
      try { master.disconnect() } catch { /* disconnected */ }
    }, Math.round((endOffsetSec + 0.08) * 1000))
    this.timers.push(doneTimer)
  }

  stop(): void {
    this.playing = false
    for (const id of this.timers) window.clearTimeout(id)
    this.timers = []
    for (const stop of this.activeStoppers) stop()
    this.activeStoppers = []
  }

  dispose(): void {
    this.stop()
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => undefined)
    }
    this.context = null
  }
}
