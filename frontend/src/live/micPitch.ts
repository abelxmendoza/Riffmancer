import { hzToMidi, yin } from '../studio/tune/pitch'

/**
 * Listens to the mic and reports the pitch you're singing, many times a second, for the vocal
 * viewer. Echo cancellation stays on so the band coming out of the speakers isn't heard as you.
 */
export class MicPitch {
  private context?: AudioContext
  private stream?: MediaStream
  private analyser?: AnalyserNode
  private buffer = new Float32Array(2048)

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    this.context = new AudioContext()
    const source = this.context.createMediaStreamSource(this.stream)
    this.analyser = this.context.createAnalyser()
    this.analyser.fftSize = 2048
    this.buffer = new Float32Array(this.analyser.fftSize)
    source.connect(this.analyser)
  }

  get on(): boolean {
    return Boolean(this.analyser)
  }

  /** The sung pitch as a MIDI number (fractional), or undefined when you're quiet or it's noise. */
  read(): { midi?: number; level: number } {
    const analyser = this.analyser
    const context = this.context
    if (!analyser || !context) return { level: 0 }
    analyser.getFloatTimeDomainData(this.buffer)
    let sum = 0
    for (let i = 0; i < this.buffer.length; i++) sum += this.buffer[i] * this.buffer[i]
    const level = Math.sqrt(sum / this.buffer.length)
    if (level < 0.01) return { level }
    const hz = yin(this.buffer, context.sampleRate, 0, this.buffer.length, { minHz: 70, maxHz: 1100 })
    return { midi: hz > 0 ? hzToMidi(hz) : undefined, level }
  }

  stop() {
    this.stream?.getTracks().forEach((track) => track.stop())
    void this.context?.close().catch(() => undefined)
    this.context = undefined
    this.analyser = undefined
    this.stream = undefined
  }
}
