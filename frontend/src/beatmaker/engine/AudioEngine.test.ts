import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BandSong, Tick } from '../conductor'
import { getGenre } from '../genres'
import { parseDrumPattern } from '../pattern'

const mockState = vi.hoisted(() => {
  const synthInstances: Array<{
    patchName: string
    play: ReturnType<typeof vi.fn>
    press: ReturnType<typeof vi.fn>
    release: ReturnType<typeof vi.fn>
    releaseAll: ReturnType<typeof vi.fn>
    applyPatch: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
  }> = []
  const drumInstances: Array<{
    hit: ReturnType<typeof vi.fn>
    applyKit: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
  }> = []
  let scheduledCallback: ((time: number) => void) | undefined
  const transport = {
    state: 'stopped',
    bpm: { value: 120 },
    swing: 0,
    swingSubdivision: '16n',
    position: 0,
    PPQ: 192,
    scheduleRepeat: vi.fn((callback: (time: number) => void) => {
      scheduledCallback = callback
      return 1
    }),
    start: vi.fn(() => {
      transport.state = 'started'
    }),
    stop: vi.fn(() => {
      transport.state = 'stopped'
    }),
    clear: vi.fn(),
    getTicksAtTime: vi.fn(() => 0),
  }
  const drawSchedule = vi.fn((callback: () => void) => callback())
  return {
    synthInstances,
    drumInstances,
    transport,
    drawSchedule,
    getScheduledCallback: () => scheduledCallback,
    reset: () => {
      synthInstances.length = 0
      drumInstances.length = 0
      scheduledCallback = undefined
      transport.state = 'stopped'
      transport.scheduleRepeat.mockClear()
      transport.start.mockClear()
      transport.stop.mockClear()
      transport.clear.mockClear()
      drawSchedule.mockClear()
    },
  }
})

vi.mock('tone', () => {
  class MockNode {
    mute = false
    volume = { value: 0 }
    connect = vi.fn(() => this)
    chain = vi.fn(() => this)
    dispose = vi.fn()
  }
  class MockRecorder extends MockNode {
    start = vi.fn(async () => undefined)
    stop = vi.fn(async () => new Blob())
  }
  return {
    Limiter: MockNode,
    Volume: MockNode,
    Recorder: MockRecorder,
    start: vi.fn(async () => undefined),
    getContext: vi.fn(() => ({ lookAhead: 0 })),
    getDestination: vi.fn(() => new MockNode()),
    getTransport: vi.fn(() => mockState.transport),
    getDraw: vi.fn(() => ({ schedule: mockState.drawSchedule })),
    Time: vi.fn(() => ({ toSeconds: () => 0.125 })),
    immediate: vi.fn(() => 0),
    gainToDb: vi.fn((level: number) => 20 * Math.log10(level)),
  }
})

vi.mock('./DrumKit', () => ({
  DrumKit: class MockDrumKit {
    output = { connect: vi.fn() }
    hit = vi.fn()
    applyKit = vi.fn()
    dispose = vi.fn()
    constructor() {
      mockState.drumInstances.push(this)
    }
  },
}))

vi.mock('./SynthChannel', () => ({
  SynthChannel: class MockSynthChannel {
    output = { connect: vi.fn() }
    patchName: string
    play = vi.fn()
    press = vi.fn()
    release = vi.fn()
    releaseAll = vi.fn()
    applyPatch = vi.fn()
    dispose = vi.fn()
    constructor(patch: { name: string }) {
      this.patchName = patch.name
      mockState.synthInstances.push(this)
    }
  },
}))

import { AudioEngine } from './AudioEngine'

function makeSong(): BandSong {
  const genre = getGenre('post-punk')
  return {
    genre,
    grids: {
      main: parseDrumPattern(genre.drums.main),
      alt: parseDrumPattern(genre.drums.alt),
    },
    variation: 'main',
    progression: [...genre.progression],
    root: genre.key.root,
    scale: genre.key.scale,
    parts: { drums: true, bass: true, chords: true },
  }
}

describe('AudioEngine event routing', () => {
  beforeEach(() => {
    mockState.reset()
  })

  it('routes riff events to the dedicated riff channel without touching lead, bass, or chords', async () => {
    const song = makeSong()
    const ticks: Tick[] = []
    const engine = await AudioEngine.create(
      () => song,
      { bass: song.genre.sounds.bass, chords: song.genre.sounds.chords, lead: song.genre.sounds.lead },
      song.genre.sounds.kit,
      (tick) => ticks.push(tick),
    )

    // Channel creation order: bass (0), chords (1), lead (2), riff (3), liveChords (4), liveBass (5)
    const [bass, chords, lead, riff] = mockState.synthInstances
    const [bandKit] = mockState.drumInstances
    expect(riff.patchName).toBe(song.genre.sounds.riff?.name ?? song.genre.sounds.lead.name)

    vi.spyOn(engine.conductor, 'tick').mockReturnValue({
      step: 0,
      bar: 0,
      degree: 1,
      fill: false,
      events: [
        { part: 'drums', voice: 'kick', velocity: 1 },
        { part: 'bass', notes: [40], steps: 2, velocity: 0.8 },
        { part: 'chords', notes: [52, 55, 59], steps: 2, velocity: 0.7, muted: true },
        { part: 'riff', notes: [64], steps: 4, velocity: 0.9 },
      ],
    })

    engine.play()
    mockState.getScheduledCallback()?.(1.5)

    expect(bandKit.hit).toHaveBeenCalledWith('kick', 1.5, 1)
    expect(bass.play).toHaveBeenCalledWith([40], 0.125 * 2 * 0.95, 1.5, 0.8)
    expect(chords.play).toHaveBeenCalledWith([52, 55, 59], 0.125 * 0.45, 1.5, 0.7)
    expect(riff.play).toHaveBeenCalledWith([64], 0.125 * 4 * 0.95, 1.5, 0.9)
    expect(lead.play).not.toHaveBeenCalled()
    expect(ticks).toHaveLength(1)

    engine.pressLead(67, 0.85)
    engine.releaseLead(67)
    expect(lead.press).toHaveBeenCalledWith([67], 0.85)
    expect(lead.release).toHaveBeenCalledWith([67])
    expect(riff.press).not.toHaveBeenCalled()

    engine.stop()
    expect(riff.releaseAll).toHaveBeenCalledOnce()

    engine.dispose()
    expect(riff.dispose).toHaveBeenCalledOnce()
  })
})
