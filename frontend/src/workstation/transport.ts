import type { CountInBars, TransportSource } from './types'

export interface TransportAdapter {
  play: () => void | Promise<void>
  stop: () => void | Promise<void>
}

export interface TransportSnapshot {
  activeSource: TransportSource
  playing: boolean
  positionSeconds: number
  durationSeconds: number
  bar: number
  step: number
  loopEnabled: boolean
  tempo: number
  keyLabel: string
  countInBars: CountInBars
  recording: boolean
  canPlayProject: boolean
}

type TransportListener = (snapshot: TransportSnapshot) => void

export const INITIAL_TRANSPORT: Readonly<TransportSnapshot> = Object.freeze({
  activeSource: 'band',
  playing: false,
  positionSeconds: 0,
  durationSeconds: 0,
  bar: 0,
  step: 0,
  loopEnabled: true,
  tempo: 142,
  keyLabel: 'E minor',
  countInBars: 0,
  recording: false,
  canPlayProject: false,
})

/**
 * Single project transport coordinator. Owns clock-source exclusivity so Beat Maker
 * and Stem Lab / Waveform players never run competing clocks at the same time.
 */
export class ProjectTransport {
  private snapshot: TransportSnapshot = { ...INITIAL_TRANSPORT }
  private readonly adapters = new Map<TransportSource, TransportAdapter>()
  private readonly listeners = new Set<TransportListener>()

  getSnapshot(): TransportSnapshot {
    return this.snapshot
  }

  subscribe(listener: TransportListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  registerSource(source: TransportSource, adapter: TransportAdapter): () => void {
    this.adapters.set(source, adapter)
    if (source === 'project') {
      this.patch({ canPlayProject: true })
    }
    return () => {
      if (this.adapters.get(source) === adapter) {
        this.adapters.delete(source)
        if (source === 'project') {
          this.patch({
            canPlayProject: false,
            ...(this.snapshot.activeSource === 'project' ? { playing: false, positionSeconds: 0, durationSeconds: 0 } : {}),
          })
        }
      }
    }
  }

  setActiveSource(source: TransportSource): void {
    if (this.snapshot.activeSource === source) return
    this.stopOtherSource(source)
    this.patch({ activeSource: source, playing: false })
  }

  /** Called when an underlying view starts playing directly; halts any other active clock. */
  notifySourcePlaying(source: TransportSource): void {
    this.stopOtherSource(source)
    this.patch({ activeSource: source, playing: true })
  }

  notifySourceStopped(source: TransportSource): void {
    if (this.snapshot.activeSource !== source) return
    this.patch({ playing: false })
  }

  update(changes: Partial<TransportSnapshot>): void {
    this.patch(changes)
  }

  play(preferredSource?: TransportSource): void {
    const target = preferredSource ?? this.snapshot.activeSource
    this.stopOtherSource(target)
    const adapter = this.adapters.get(target)
    if (this.snapshot.activeSource !== target) {
      this.patch({ activeSource: target })
    }
    if (adapter) {
      void adapter.play()
    }
  }

  stop(): void {
    for (const adapter of this.adapters.values()) {
      void adapter.stop()
    }
    this.patch({ playing: false, positionSeconds: 0, bar: 0, step: 0 })
  }

  togglePlay(preferredSource?: TransportSource): void {
    const target = preferredSource ?? this.snapshot.activeSource
    if (this.snapshot.playing && this.snapshot.activeSource === target) {
      const adapter = this.adapters.get(target)
      if (adapter) void adapter.stop()
      this.patch({ playing: false })
      return
    }
    this.play(target)
  }

  setLoopEnabled(loopEnabled: boolean): void {
    this.patch({ loopEnabled })
  }

  toggleLoop(): void {
    this.patch({ loopEnabled: !this.snapshot.loopEnabled })
  }

  setCountInBars(countInBars: CountInBars): void {
    this.patch({ countInBars })
  }

  cycleCountIn(): void {
    const next: CountInBars = this.snapshot.countInBars === 0 ? 1 : this.snapshot.countInBars === 1 ? 2 : 0
    this.patch({ countInBars: next })
  }

  reset(): void {
    this.adapters.clear()
    this.snapshot = { ...INITIAL_TRANSPORT }
    this.emit()
  }

  private stopOtherSource(keep: TransportSource): void {
    const other: TransportSource = keep === 'band' ? 'project' : 'band'
    const adapter = this.adapters.get(other)
    if (adapter) {
      void adapter.stop()
    }
  }

  private patch(changes: Partial<TransportSnapshot>): void {
    let changed = false
    for (const [key, value] of Object.entries(changes) as Array<[keyof TransportSnapshot, TransportSnapshot[keyof TransportSnapshot]]>) {
      if (this.snapshot[key] !== value) {
        changed = true
        break
      }
    }
    if (!changed) return
    this.snapshot = { ...this.snapshot, ...changes }
    this.emit()
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.snapshot)
    }
  }
}

export const projectTransport = new ProjectTransport()
