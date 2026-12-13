import { SharedStemTransport, STEM_NAMES, type StemControls } from '../../audio/SharedStemTransport'
import { stemAudioUrl } from '../../services/api'
import type { StemName } from '../../types'
import { clickBeatsInWindow, countInPlan, loopJumpTarget, type SetlistEntry } from '../setlist'

export interface LiveEngineEvents {
  onPosition: (position: number, duration: number) => void
  /** Song finished with no loop holding it: the screen advances the setlist. */
  onEnded: () => void
  onCountInBeat?: (beatsLeft: number) => void
}

/**
 * Live Mode playback: one song's four stems on the shared transport, plus the
 * rehearsal layer — count-in clicks that land the song on the beat, an optional
 * click track, and a section loop that wraps for drilling. All timing decisions
 * come from live/setlist.ts (pure, tested); this class only schedules audio.
 */
export class LiveEngine {
  private transport: SharedStemTransport | null = null
  private entry: SetlistEntry | null = null
  private watcher: number | undefined
  private clickTimer: number | undefined
  private clickScheduledUntil = 0
  private countingIn = false
  private countInTimers: number[] = []

  constructor(private readonly events: LiveEngineEvents) {}

  get playing(): boolean {
    return this.countingIn || (this.transport?.playing ?? false)
  }

  get duration(): number {
    return this.transport?.duration ?? 0
  }

  position(): number {
    return this.transport?.position() ?? 0
  }

  async load(entry: SetlistEntry): Promise<void> {
    this.stopWatchers()
    this.countingIn = false
    this.entry = entry
    if (!this.transport) this.transport = new SharedStemTransport(entry.controls)
    const urls = Object.fromEntries(STEM_NAMES.map((name) => [name, stemAudioUrl(entry.projectId, name)])) as Record<StemName, string>
    await this.transport.load(urls)
    this.transport.applyControls(entry.controls)
    this.events.onPosition(0, this.transport.duration)
  }

  /** Updates the live entry (stem controls, loop, click, tempo) without reloading audio. */
  update(entry: SetlistEntry) {
    const clickWasOn = this.entry?.click ?? false
    this.entry = entry
    this.transport?.applyControls(entry.controls)
    if (entry.click && !clickWasOn && this.transport?.playing) this.startClickScheduler()
    if (!entry.click) this.stopClickScheduler()
  }

  applyControls(controls: StemControls) {
    this.transport?.applyControls(controls)
  }

  /** Count-in (if set), then the song starts exactly on the beat after the last click. */
  async play(): Promise<void> {
    const transport = this.requireTransport()
    const entry = this.entry
    if (!entry || transport.playing || this.countingIn) return
    const plan = countInPlan(entry.countInBeats, entry.bpm)
    if (plan.clicks.length === 0) {
      await transport.play()
      this.afterStart()
      return
    }
    this.countingIn = true
    const startAt = transport.contextTime() + 0.12
    for (const [index, click] of plan.clicks.entries()) {
      transport.clickAt(startAt + click.at, click.accent)
      const timer = window.setTimeout(() => this.events.onCountInBeat?.(plan.clicks.length - index), Math.max(0, (startAt + click.at - transport.contextTime()) * 1000))
      this.countInTimers.push(timer)
    }
    await transport.playAt(startAt + plan.songStartsAt)
    const done = window.setTimeout(() => {
      this.countingIn = false
      this.events.onCountInBeat?.(0)
    }, Math.max(0, (startAt + plan.songStartsAt - transport.contextTime()) * 1000))
    this.countInTimers.push(done)
    this.afterStart()
  }

  pause() {
    this.countingIn = false
    for (const timer of this.countInTimers) window.clearTimeout(timer)
    this.countInTimers = []
    this.events.onCountInBeat?.(0)
    this.transport?.pause()
    this.stopWatchers()
    if (this.transport) this.events.onPosition(this.transport.position(), this.transport.duration)
  }

  async seek(seconds: number): Promise<void> {
    const transport = this.requireTransport()
    await transport.seek(seconds)
    this.clickScheduledUntil = transport.position()
    this.events.onPosition(transport.position(), transport.duration)
    if (transport.playing) this.startWatchers()
  }

  async destroy(): Promise<void> {
    this.pause()
    await this.transport?.destroy()
    this.transport = null
    this.entry = null
  }

  private afterStart() {
    this.clickScheduledUntil = this.transport?.position() ?? 0
    this.startWatchers()
    if (this.entry?.click) this.startClickScheduler()
  }

  private startWatchers() {
    this.stopWatchers()
    this.watcher = window.setInterval(() => {
      const transport = this.transport
      const entry = this.entry
      if (!transport || !entry || !transport.playing) return
      const position = transport.position()
      this.events.onPosition(position, transport.duration)
      const jump = loopJumpTarget(position, entry.loop, transport.duration)
      if (jump !== undefined) {
        void transport.seek(jump).then(() => { this.clickScheduledUntil = jump })
        return
      }
      if (position >= transport.duration - 0.05) {
        transport.pause()
        this.stopWatchers()
        this.events.onPosition(transport.duration, transport.duration)
        this.events.onEnded()
      }
    }, 50)
  }

  private stopWatchers() {
    if (this.watcher !== undefined) window.clearInterval(this.watcher)
    this.watcher = undefined
    this.stopClickScheduler()
  }

  /**
   * Schedules click beats a little ahead of playback, mapped from song position
   * onto the AudioContext clock so clicks stay glued to the stems.
   */
  private startClickScheduler() {
    this.stopClickScheduler()
    const schedule = () => {
      const transport = this.transport
      const entry = this.entry
      if (!transport || !entry?.click || !transport.playing) return
      const position = transport.position()
      const horizon = position + 0.35
      const from = Math.max(position, this.clickScheduledUntil)
      for (const beat of clickBeatsInWindow(from, horizon, entry.bpm)) {
        transport.clickAt(transport.contextTime() + (beat.at - position), beat.accent)
      }
      this.clickScheduledUntil = Math.max(this.clickScheduledUntil, horizon)
    }
    schedule()
    this.clickTimer = window.setInterval(schedule, 100)
  }

  private stopClickScheduler() {
    if (this.clickTimer !== undefined) window.clearInterval(this.clickTimer)
    this.clickTimer = undefined
  }

  private requireTransport(): SharedStemTransport {
    if (!this.transport || this.transport.duration <= 0) throw new Error('No song is loaded in Live Mode yet.')
    return this.transport
  }
}
