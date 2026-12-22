/**
 * Lightweight local Web Audio metronome & count-in click engine.
 * Contains no Tone.js dependency and schedules clicks cleanly without drifting.
 */
export class PracticeMetronome {
  private context: AudioContext | null = null
  private timerId: number | null = null
  private nextBeatTime = 0
  private beatIndex = 0
  private bpm = 120
  private beatsPerBar = 4
  private volume = 0.35
  private running = false
  private readonly contextFactory?: () => AudioContext | null
  private readonly setIntervalFn: (callback: () => void, delay: number) => number
  private readonly clearIntervalFn: (id: number) => void

  constructor(options: {
    contextFactory?: () => AudioContext | null
    setIntervalFn?: (callback: () => void, delay: number) => number
    clearIntervalFn?: (id: number) => void
  } = {}) {
    this.contextFactory = options.contextFactory
    this.setIntervalFn = options.setIntervalFn ?? ((callback, delay) => window.setInterval(callback, delay))
    this.clearIntervalFn = options.clearIntervalFn ?? ((id) => window.clearInterval(id))
  }

  get isRunning(): boolean {
    return this.running
  }

  setBpm(bpm: number): void {
    this.bpm = Math.max(40, Math.min(240, bpm))
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume))
  }

  private ensureContext(): AudioContext | null {
    if (this.contextFactory) {
      if (!this.context) this.context = this.contextFactory()
      return this.context
    }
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

  private scheduleClick(context: AudioContext, when: number, accented: boolean): void {
    const osc = context.createOscillator()
    const gain = context.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(accented ? 1320 : 880, when)
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.01, this.volume * (accented ? 0.9 : 0.55)), when + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.045)
    osc.connect(gain)
    gain.connect(context.destination)
    osc.start(when)
    osc.stop(when + 0.05)
  }

  start(bpm?: number): void {
    if (bpm !== undefined) this.setBpm(bpm)
    if (this.running) return
    const context = this.ensureContext()
    if (!context) return
    this.running = true
    this.beatIndex = 0
    this.nextBeatTime = context.currentTime + 0.04
    const scheduleAhead = () => {
      if (!this.running || !this.context) return
      const beatDuration = 60 / this.bpm
      while (this.nextBeatTime < this.context.currentTime + 0.15) {
        this.scheduleClick(this.context, this.nextBeatTime, this.beatIndex % this.beatsPerBar === 0)
        this.nextBeatTime += beatDuration
        this.beatIndex += 1
      }
    }
    scheduleAhead()
    this.timerId = this.setIntervalFn(scheduleAhead, 40)
  }

  stop(): void {
    this.running = false
    if (this.timerId !== null) {
      this.clearIntervalFn(this.timerId)
      this.timerId = null
    }
  }

  async playCountIn(bars: number, bpm: number): Promise<void> {
    if (bars <= 0) return
    this.setBpm(bpm)
    const context = this.ensureContext()
    const totalBeats = bars * this.beatsPerBar
    const beatDuration = 60 / this.bpm
    if (context) {
      const start = context.currentTime + 0.04
      for (let i = 0; i < totalBeats; i += 1) {
        this.scheduleClick(context, start + i * beatDuration, i % this.beatsPerBar === 0)
      }
    }
    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, Math.round(totalBeats * beatDuration * 1000))
    })
  }

  dispose(): void {
    this.stop()
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => undefined)
    }
    this.context = null
  }
}
