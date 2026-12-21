import { detectFundamental, type DetectedPitch } from '../beatmaker/tuner'

export type MicTunerUpdate =
  | { status: 'pitch'; pitch: DetectedPitch }
  | { status: 'no-signal' }
  | { status: 'error'; error: Error }

export interface TunerAnalyser {
  fftSize: number
  getFloatTimeDomainData(samples: Float32Array<ArrayBuffer>): void
  disconnect(): void
}

export interface TunerSource {
  connect(node: TunerAnalyser): unknown
  disconnect(): void
}

export interface TunerAudioContext {
  sampleRate: number
  createAnalyser(): TunerAnalyser
  createMediaStreamSource(stream: MediaStream): TunerSource
  close(): Promise<unknown>
}

export interface MicTunerOptions {
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>
  createAudioContext?: () => TunerAudioContext
  requestFrame?: (callback: FrameRequestCallback) => number
  cancelFrame?: (id: number) => void
  detectPitch?: (samples: Float32Array, sampleRate: number) => DetectedPitch | undefined
}

const microphoneConstraints: MediaStreamConstraints = {
  audio: {
    autoGainControl: false,
    channelCount: 1,
    echoCancellation: false,
    noiseSuppression: false,
  },
  video: false,
}

function browserGetUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone tuning is not available in this browser.')
  }
  return navigator.mediaDevices.getUserMedia(constraints)
}

function browserAudioContext(): TunerAudioContext {
  if (typeof window === 'undefined') throw new Error('Live audio is not available in this browser.')
  const AudioContextCtor = window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioContextCtor) throw new Error('Live audio is not available in this browser.')
  const context = new AudioContextCtor()
  return {
    get sampleRate() {
      return context.sampleRate
    },
    createAnalyser: () => context.createAnalyser(),
    createMediaStreamSource: (stream) => {
      const source = context.createMediaStreamSource(stream)
      return {
        connect: (node) => source.connect(node as unknown as AudioNode),
        disconnect: () => source.disconnect(),
      }
    },
    close: () => context.close(),
  }
}

function translateMicrophoneError(reason: unknown): Error {
  const name = reason && typeof reason === 'object' && 'name' in reason ? String(reason.name) : ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return new Error('Microphone permission was denied. Allow microphone access in your browser to use the tuner.')
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return new Error('No microphone was found. Connect a microphone or audio interface to use the tuner.')
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return new Error('The microphone is busy or unavailable in another application.')
  }
  if (reason instanceof Error) return reason
  return new Error(typeof reason === 'string' && reason ? reason : 'Could not access the microphone.')
}

function stopTracks(stream: MediaStream | undefined): void {
  if (!stream) return
  for (const track of stream.getTracks()) {
    try {
      track.stop()
    } catch {
      // Track already stopped or unavailable.
    }
  }
}

export class MicTuner {
  private readonly getUserMedia: NonNullable<MicTunerOptions['getUserMedia']>
  private readonly createAudioContext: NonNullable<MicTunerOptions['createAudioContext']>
  private readonly requestFrame: NonNullable<MicTunerOptions['requestFrame']>
  private readonly cancelFrame: NonNullable<MicTunerOptions['cancelFrame']>
  private readonly detectPitch: NonNullable<MicTunerOptions['detectPitch']>
  private stream?: MediaStream
  private context?: TunerAudioContext
  private source?: TunerSource
  private analyser?: TunerAnalyser
  private frameId?: number
  private samples?: Float32Array<ArrayBuffer>
  private update?: (update: MicTunerUpdate) => void
  private listening = false
  private startPromise?: Promise<void>
  private generation = 0
  private trackCleanups: Array<() => void> = []

  constructor(options: MicTunerOptions = {}) {
    this.getUserMedia = options.getUserMedia ?? browserGetUserMedia
    this.createAudioContext = options.createAudioContext ?? browserAudioContext
    this.requestFrame = options.requestFrame ?? ((callback) => window.requestAnimationFrame(callback))
    this.cancelFrame = options.cancelFrame ?? ((id) => window.cancelAnimationFrame(id))
    this.detectPitch = options.detectPitch ?? detectFundamental
  }

  get isListening(): boolean {
    return this.listening
  }

  async start(onUpdate: (update: MicTunerUpdate) => void): Promise<void> {
    if (this.listening) return
    if (this.startPromise) return this.startPromise
    const generation = ++this.generation
    const promise = this.begin(onUpdate, generation).finally(() => {
      if (this.startPromise === promise) this.startPromise = undefined
    })
    this.startPromise = promise
    return promise
  }

  private async begin(onUpdate: (update: MicTunerUpdate) => void, generation: number): Promise<void> {
    let stream: MediaStream
    try {
      stream = await this.getUserMedia(microphoneConstraints)
    } catch (reason) {
      await this.cleanup()
      throw translateMicrophoneError(reason)
    }

    if (generation !== this.generation) {
      stopTracks(stream)
      return
    }

    this.stream = stream
    try {
      const context = this.createAudioContext()
      this.context = context
      const analyser = context.createAnalyser()
      this.analyser = analyser
      const source = context.createMediaStreamSource(stream)
      this.source = source
      analyser.fftSize = 8192
      source.connect(analyser)

      this.attachTrackEndHandlers(stream)
      this.samples = new Float32Array(analyser.fftSize)
      this.update = onUpdate
      this.listening = true
      this.frameId = this.requestFrame(this.analyze)
    } catch (reason) {
      await this.cleanup()
      throw reason instanceof Error ? reason : new Error(String(reason))
    }
  }

  private attachTrackEndHandlers(stream: MediaStream): void {
    const cleanups: Array<() => void> = []
    for (const track of stream.getTracks()) {
      const onEnded = () => {
        void this.cleanup()
      }
      track.addEventListener('ended', onEnded)
      cleanups.push(() => track.removeEventListener('ended', onEnded))
    }
    this.trackCleanups = cleanups
  }

  private readonly analyze: FrameRequestCallback = () => {
    this.frameId = undefined
    if (!this.listening || !this.analyser || !this.context || !this.samples || !this.update) return
    const onUpdate = this.update
    try {
      this.analyser.getFloatTimeDomainData(this.samples)
      const pitch = this.detectPitch(this.samples, this.context.sampleRate)
      if (!this.listening) return
      onUpdate(pitch ? { status: 'pitch', pitch } : { status: 'no-signal' })
      if (this.listening) this.frameId = this.requestFrame(this.analyze)
    } catch (reason) {
      const error = reason instanceof Error ? reason : new Error(String(reason))
      void this.cleanup()
      onUpdate({ status: 'error', error })
    }
  }

  async stop(): Promise<void> {
    this.generation += 1
    this.startPromise = undefined
    await this.cleanup()
  }

  private async cleanup(): Promise<void> {
    this.listening = false

    const frameId = this.frameId
    this.frameId = undefined
    if (frameId !== undefined) this.cancelFrame(frameId)

    const trackCleanups = this.trackCleanups
    this.trackCleanups = []
    for (const remove of trackCleanups) remove()

    const source = this.source
    this.source = undefined
    try {
      source?.disconnect()
    } catch {
      // Already disconnected.
    }

    const analyser = this.analyser
    this.analyser = undefined
    try {
      analyser?.disconnect()
    } catch {
      // Already disconnected.
    }

    const stream = this.stream
    this.stream = undefined
    stopTracks(stream)

    const context = this.context
    this.context = undefined
    this.samples = undefined
    this.update = undefined

    if (context) {
      try {
        await context.close()
      } catch {
        // Already closed.
      }
    }
  }
}
