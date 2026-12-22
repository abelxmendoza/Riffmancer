import type { StemName } from '../types'
import { defaultTimePitchProcessor, type TimePitchProcessor } from './TimePitchProcessor'

export interface StemControl {
  muted: boolean
  soloed: boolean
  volume: number
}

export type StemControls = Record<StemName, StemControl>

export interface StemLoopRange {
  start: number
  end: number
}

export const STEM_NAMES: StemName[] = ['vocals', 'drums', 'bass', 'other']

export function resolveStemGain(stem: StemName, controls: StemControls): number {
  const anySoloed = STEM_NAMES.some((name) => controls[name].soloed)
  const control = controls[stem]
  const audible = !control.muted && (!anySoloed || control.soloed)
  return audible ? control.volume : 0
}

export class SharedTransportClock {
  private offset = 0
  private startedAt: number | null = null
  private playbackRate = 1
  private loop: StemLoopRange | null = null

  constructor(private durationSeconds = 0) {}

  setDuration(durationSeconds: number): void {
    this.durationSeconds = Math.max(0, durationSeconds)
    this.offset = Math.min(this.offset, this.durationSeconds)
  }

  setPlaybackRate(rate: number, now: number): void {
    const safeRate = Math.max(0.25, Math.min(2, rate))
    if (this.startedAt !== null) {
      this.offset = this.position(now)
      this.startedAt = now
    }
    this.playbackRate = safeRate
  }

  setLoop(loop: StemLoopRange | null): void {
    if (loop && loop.end > loop.start + 0.1) {
      this.loop = { start: Math.max(0, loop.start), end: Math.min(this.durationSeconds || loop.end, loop.end) }
    } else {
      this.loop = null
    }
  }

  play(now: number): void {
    if (this.startedAt === null) this.startedAt = now
  }

  pause(now: number): void {
    this.offset = this.position(now)
    this.startedAt = null
  }

  seek(seconds: number, now: number): void {
    this.offset = Math.min(this.durationSeconds, Math.max(0, seconds))
    if (this.startedAt !== null) this.startedAt = now
  }

  position(now: number): number {
    const elapsed = this.startedAt === null ? 0 : Math.max(0, (now - this.startedAt) * this.playbackRate)
    const raw = this.offset + elapsed
    if (this.loop && this.startedAt !== null && raw >= this.loop.end) {
      const span = this.loop.end - this.loop.start
      if (span > 0.05) {
        return this.loop.start + ((raw - this.loop.start) % span)
      }
    }
    return Math.min(this.durationSeconds, raw)
  }

  get playing(): boolean {
    return this.startedAt !== null
  }
}

export class SharedStemTransport {
  private context: AudioContext | null = null
  private buffers = new Map<StemName, AudioBuffer>()
  private gains = new Map<StemName, GainNode>()
  private sources = new Map<StemName, AudioBufferSourceNode>()
  private controls: StemControls
  private playbackRate = 1
  private pitchSemitones = 0
  private loop: StemLoopRange | null = null
  private readonly timePitch: TimePitchProcessor
  readonly clock = new SharedTransportClock()
  duration = 0

  constructor(controls: StemControls, timePitch: TimePitchProcessor = defaultTimePitchProcessor) {
    this.controls = controls
    this.timePitch = timePitch
  }

  async load(urls: Record<StemName, string>): Promise<void> {
    await this.destroy()
    const context = new AudioContext()
    this.context = context
    const decoded = await Promise.all(STEM_NAMES.map(async (name) => {
      const response = await fetch(urls[name])
      if (!response.ok) throw new Error(`${name} stem could not be loaded (${response.status}).`)
      try {
        return [name, await context.decodeAudioData(await response.arrayBuffer())] as const
      } catch {
        throw new Error(`${name} stem could not be decoded by this browser.`)
      }
    }))
    for (const [name, buffer] of decoded) {
      this.buffers.set(name, buffer)
      const gain = context.createGain()
      gain.connect(context.destination)
      this.gains.set(name, gain)
    }
    this.duration = Math.max(...decoded.map(([, buffer]) => buffer.duration))
    this.clock.setDuration(this.duration)
    this.clock.setLoop(this.loop)
    this.applyControls(this.controls)
  }

  async play(): Promise<void> {
    const context = this.requireContext()
    await this.playAt(context.currentTime + 0.04)
  }

  /** Starts playback at an exact AudioContext time (Live Mode count-in lands the song on the beat). */
  async playAt(when: number): Promise<void> {
    const context = this.requireContext()
    if (this.clock.position(context.currentTime) >= this.duration) this.clock.seek(0, context.currentTime)
    await context.resume()
    this.stopSources()
    let offset = this.clock.position(context.currentTime)
    if (this.loop && (offset < this.loop.start || offset >= this.loop.end)) {
      offset = this.loop.start
      this.clock.seek(offset, context.currentTime)
    }
    for (const name of STEM_NAMES) {
      const source = context.createBufferSource()
      source.buffer = this.buffers.get(name) ?? null
      this.timePitch.applyToBufferSource(source, {
        playbackRate: this.playbackRate,
        pitchSemitones: this.pitchSemitones,
      })
      if (this.loop) {
        source.loop = true
        source.loopStart = this.loop.start
        source.loopEnd = this.loop.end
      }
      source.connect(this.gains.get(name)!)
      source.start(when, offset)
      this.sources.set(name, source)
    }
    this.clock.play(when)
  }

  pause(): void {
    if (!this.context) return
    this.clock.pause(this.context.currentTime)
    this.stopSources()
  }

  async seek(seconds: number): Promise<void> {
    const context = this.requireContext()
    const wasPlaying = this.clock.playing
    if (wasPlaying) this.clock.pause(context.currentTime)
    this.stopSources()
    this.clock.seek(seconds, context.currentTime)
    if (wasPlaying) await this.play()
  }

  setTimePitch(playbackRate: number, pitchSemitones: number): void {
    this.playbackRate = playbackRate
    this.pitchSemitones = pitchSemitones
    if (this.context) {
      this.clock.setPlaybackRate(playbackRate, this.context.currentTime)
    }
    for (const source of this.sources.values()) {
      this.timePitch.applyToBufferSource(source, { playbackRate, pitchSemitones })
    }
  }

  async setLoopRange(loop: StemLoopRange | null): Promise<void> {
    this.loop = loop && loop.end > loop.start + 0.1 ? loop : null
    this.clock.setLoop(this.loop)
    if (this.context && this.clock.playing) {
      const pos = this.clock.position(this.context.currentTime)
      await this.seek(this.loop && (pos < this.loop.start || pos >= this.loop.end) ? this.loop.start : pos)
    }
  }

  applyControls(controls: StemControls): void {
    this.controls = controls
    if (!this.context) return
    for (const name of STEM_NAMES) {
      this.gains.get(name)?.gain.setValueAtTime(resolveStemGain(name, controls), this.context.currentTime)
    }
  }

  position(): number {
    return this.context ? this.clock.position(this.context.currentTime) : 0
  }

  /** AudioContext clock, for scheduling count-in/click clicks in sync with the stems. */
  contextTime(): number {
    return this.context?.currentTime ?? 0
  }

  /** One short click at an exact AudioContext time. Accent = higher and louder (bar start). */
  clickAt(when: number, accent: boolean): void {
    if (!this.context) return
    const context = this.context
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = accent ? 1568 : 1046
    gain.gain.setValueAtTime(accent ? 0.5 : 0.32, when)
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.06)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(when)
    oscillator.stop(when + 0.08)
  }

  get playing(): boolean {
    return this.clock.playing
  }

  async destroy(): Promise<void> {
    this.stopSources()
    this.buffers.clear()
    this.gains.clear()
    this.clock.pause(this.context?.currentTime ?? 0)
    if (this.context && this.context.state !== 'closed') await this.context.close()
    this.context = null
    this.duration = 0
    this.clock.setDuration(0)
  }

  private stopSources(): void {
    for (const source of this.sources.values()) {
      try { source.stop() } catch { /* already stopped */ }
      source.disconnect()
    }
    this.sources.clear()
  }

  private requireContext(): AudioContext {
    if (!this.context || this.buffers.size !== STEM_NAMES.length) throw new Error('Stem audio is not loaded.')
    return this.context
  }
}
