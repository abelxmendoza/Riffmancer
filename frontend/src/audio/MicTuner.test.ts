import { describe, expect, it, vi } from 'vitest'
import { MicTuner, type MicTunerOptions, type MicTunerUpdate } from './MicTuner'

const SAMPLE_RATE = 48_000

function makeHarness(frequency?: number) {
  let endedListener: (() => void) | undefined
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'ended') endedListener = listener
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'ended' && endedListener === listener) endedListener = undefined
    }),
  }
  const stream = { getTracks: () => [track] } as unknown as MediaStream
  const analyser = {
    fftSize: 0,
    disconnect: vi.fn(),
    getFloatTimeDomainData: vi.fn((samples: Float32Array) => {
      samples.forEach((_, index) => {
        samples[index] = frequency
          ? 0.4 * Math.sin(2 * Math.PI * frequency * index / SAMPLE_RATE)
          : 0
      })
    }),
  }
  const source = { connect: vi.fn(), disconnect: vi.fn() }
  const destination = { name: 'must-not-be-connected' }
  const context = {
    sampleRate: SAMPLE_RATE,
    destination,
    createAnalyser: vi.fn(() => analyser),
    createMediaStreamSource: vi.fn(() => source),
    close: vi.fn(async () => undefined),
  }
  const frames = new Map<number, FrameRequestCallback>()
  let nextFrame = 1
  const options: MicTunerOptions = {
    getUserMedia: vi.fn(async () => stream),
    createAudioContext: vi.fn(() => context),
    requestFrame: vi.fn((callback) => {
      const id = nextFrame++
      frames.set(id, callback)
      return id
    }),
    cancelFrame: vi.fn((id) => frames.delete(id)),
  }

  const runFrame = () => {
    const entry = frames.entries().next().value as [number, FrameRequestCallback] | undefined
    if (!entry) throw new Error('No animation frame was scheduled')
    frames.delete(entry[0])
    entry[1](0)
  }

  const endTrack = () => endedListener?.()

  return { analyser, context, destination, endTrack, frames, options, runFrame, source, stream, track }
}

describe('MicTuner analysis lifecycle', () => {
  it('requests raw mono microphone audio and never connects it to output', async () => {
    const harness = makeHarness(110)
    const tuner = new MicTuner(harness.options)

    await tuner.start(vi.fn())

    expect(harness.options.getUserMedia).toHaveBeenCalledWith({
      audio: {
        autoGainControl: false,
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
      },
      video: false,
    })
    expect(harness.source.connect).toHaveBeenCalledOnce()
    expect(harness.source.connect).toHaveBeenCalledWith(harness.analyser)
    expect(harness.source.connect).not.toHaveBeenCalledWith(harness.destination)
    expect(harness.analyser.fftSize).toBe(8192)
    expect(tuner.isListening).toBe(true)
  })

  it('emits detected pitches and no-signal frames from the real detector', async () => {
    const pitched = makeHarness(110)
    const pitchUpdates: MicTunerUpdate[] = []
    await new MicTuner(pitched.options).start((update) => pitchUpdates.push(update))
    pitched.runFrame()

    expect(pitchUpdates[0]).toMatchObject({ status: 'pitch', pitch: { note: 'A2' } })

    const silent = makeHarness()
    const silentUpdates: MicTunerUpdate[] = []
    await new MicTuner(silent.options).start((update) => silentUpdates.push(update))
    silent.runFrame()

    expect(silentUpdates).toEqual([{ status: 'no-signal' }])
  })

  it('does not create duplicate microphone streams when start is repeated', async () => {
    const harness = makeHarness(82.4069)
    const tuner = new MicTuner(harness.options)

    await Promise.all([tuner.start(vi.fn()), tuner.start(vi.fn())])
    await tuner.start(vi.fn())

    expect(harness.options.getUserMedia).toHaveBeenCalledOnce()
    expect(harness.options.createAudioContext).toHaveBeenCalledOnce()
    expect(harness.frames.size).toBe(1)
  })
})

describe('MicTuner cleanup and errors', () => {
  it('releases every browser resource exactly once when stopped repeatedly', async () => {
    const harness = makeHarness(110)
    const tuner = new MicTuner(harness.options)
    await tuner.start(vi.fn())

    await tuner.stop()
    await tuner.stop()

    expect(tuner.isListening).toBe(false)
    expect(harness.options.cancelFrame).toHaveBeenCalledOnce()
    expect(harness.source.disconnect).toHaveBeenCalledOnce()
    expect(harness.analyser.disconnect).toHaveBeenCalledOnce()
    expect(harness.context.close).toHaveBeenCalledOnce()
    expect(harness.track.stop).toHaveBeenCalledOnce()
    expect(harness.track.removeEventListener).toHaveBeenCalledOnce()
    expect(harness.frames.size).toBe(0)
  })

  it('allows stop before start without touching browser resources', async () => {
    const harness = makeHarness()
    const tuner = new MicTuner(harness.options)

    await tuner.stop()
    await tuner.stop()

    expect(tuner.isListening).toBe(false)
    expect(harness.options.getUserMedia).not.toHaveBeenCalled()
    expect(harness.options.cancelFrame).not.toHaveBeenCalled()
  })

  it('does not resurrect a stream when stop wins a pending start', async () => {
    const harness = makeHarness(110)
    let releaseStream: ((stream: MediaStream) => void) | undefined
    harness.options.getUserMedia = vi.fn(() => new Promise<MediaStream>((resolve) => {
      releaseStream = resolve
    }))
    const tuner = new MicTuner(harness.options)

    const starting = tuner.start(vi.fn())
    await tuner.stop()
    releaseStream?.(harness.stream)
    await starting

    expect(tuner.isListening).toBe(false)
    expect(harness.track.stop).toHaveBeenCalledOnce()
    expect(harness.options.createAudioContext).not.toHaveBeenCalled()
  })

  it('translates permission denial and remains stopped', async () => {
    const harness = makeHarness()
    harness.options.getUserMedia = vi.fn(async () => {
      throw new DOMException('blocked', 'NotAllowedError')
    })
    const tuner = new MicTuner(harness.options)

    await expect(tuner.start(vi.fn())).rejects.toThrow(/microphone permission was denied/i)

    expect(tuner.isListening).toBe(false)
    expect(harness.options.createAudioContext).not.toHaveBeenCalled()
  })

  it('stops an acquired stream when audio setup fails', async () => {
    const harness = makeHarness()
    harness.options.createAudioContext = vi.fn(() => {
      throw new Error('context failed')
    })
    const tuner = new MicTuner(harness.options)

    await expect(tuner.start(vi.fn())).rejects.toThrow('context failed')

    expect(harness.track.stop).toHaveBeenCalledOnce()
    expect(tuner.isListening).toBe(false)
  })

  it('reports detector failures and cleans up the active stream', async () => {
    const harness = makeHarness(110)
    harness.options.detectPitch = vi.fn(() => {
      throw new Error('detector failed')
    })
    const updates: MicTunerUpdate[] = []
    const tuner = new MicTuner(harness.options)
    await tuner.start((update) => updates.push(update))

    expect(() => harness.runFrame()).not.toThrow()
    await Promise.resolve()

    expect(updates[0]).toMatchObject({ status: 'error', error: { message: 'detector failed' } })
    expect(tuner.isListening).toBe(false)
    expect(harness.track.stop).toHaveBeenCalledOnce()
    expect(harness.context.close).toHaveBeenCalledOnce()
  })

  it('cleans up when the browser interrupts the microphone track', async () => {
    const harness = makeHarness(82.4069)
    const tuner = new MicTuner(harness.options)
    await tuner.start(vi.fn())

    harness.endTrack()
    await Promise.resolve()

    expect(tuner.isListening).toBe(false)
    expect(harness.source.disconnect).toHaveBeenCalledOnce()
    expect(harness.analyser.disconnect).toHaveBeenCalledOnce()
    expect(harness.context.close).toHaveBeenCalledOnce()
  })
})
