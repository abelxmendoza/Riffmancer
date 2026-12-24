/**
 * Plays the band, your part and the singer from one three-track file, so they stay locked together
 * at any speed. The browser keeps the pitch when it slows the file down.
 */
export type Fader = 'band' | 'part' | 'singer'
const FADERS: Fader[] = ['band', 'part', 'singer']

export class RehearsalPlayer {
  private readonly audio = new Audio()
  private context?: AudioContext
  private gains: GainNode[] = []
  private levels: Record<Fader, number> = { band: 1, part: 1, singer: 1 }
  private url?: string
  loop?: { start: number; end: number }

  constructor(onChange: (playing: boolean) => void) {
    this.audio.preservesPitch = true
    this.audio.addEventListener('play', () => onChange(true))
    this.audio.addEventListener('pause', () => onChange(false))
    this.audio.addEventListener('ended', () => onChange(false))
  }

  /** Swaps the sound, keeping your place. */
  load(file: Blob) {
    const at = this.audio.currentTime
    const speed = this.audio.playbackRate
    if (this.url) URL.revokeObjectURL(this.url)
    this.url = URL.createObjectURL(file)
    this.audio.src = this.url
    this.audio.currentTime = at
    this.audio.defaultPlaybackRate = speed
    this.audio.playbackRate = speed
  }

  get position() { return this.audio.currentTime }
  get playing() { return !this.audio.paused }

  async play() {
    if (!this.context) {
      this.context = new AudioContext()
      const split = this.context.createChannelSplitter(3)
      this.context.createMediaElementSource(this.audio).connect(split)
      this.gains = FADERS.map((fader, channel) => { const gain = this.context!.createGain(); gain.gain.value = this.levels[fader]; split.connect(gain, channel); gain.connect(this.context!.destination); return gain })
    }
    await this.context.resume()
    if (this.loop && (this.position < this.loop.start - 0.1 || this.position >= this.loop.end)) this.audio.currentTime = this.loop.start
    await this.audio.play()
  }

  pause() { this.audio.pause() }
  seek(seconds: number) { this.audio.currentTime = Math.max(0, seconds) }
  speed(rate: number) { this.audio.defaultPlaybackRate = rate; this.audio.playbackRate = rate }

  level(fader: Fader, value: number) {
    this.levels[fader] = value
    const gain = this.gains[FADERS.indexOf(fader)]
    if (gain && this.context) gain.gain.setTargetAtTime(value, this.context.currentTime, 0.015)
  }

  /** Call often while playing: jumps back at the end of the loop. */
  tick() { if (this.loop && this.position >= this.loop.end) this.audio.currentTime = this.loop.start }

  dispose() {
    this.audio.pause()
    this.audio.removeAttribute('src')
    if (this.url) URL.revokeObjectURL(this.url)
    void this.context?.close()
  }
}
