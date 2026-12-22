import { describe, expect, it, vi } from 'vitest'
import { ProjectTransport } from './transport'

describe('ProjectTransport single-clock coordinator', () => {
  it('waits for count-in and cancels pending playback on stop', async () => {
    let finishCountIn!: () => void
    const countIn = vi.fn(() => new Promise<void>((resolve) => { finishCountIn = resolve }))
    const transport = new ProjectTransport({ countIn })
    const project = { play: vi.fn(), stop: vi.fn() }
    transport.registerSource('project', project)
    transport.setActiveSource('project')
    transport.setCountInBars(2)

    const pending = transport.play('project')
    expect(countIn).toHaveBeenCalledWith(2, 142)
    expect(project.play).not.toHaveBeenCalled()
    transport.stop()
    finishCountIn()
    await pending
    expect(project.play).not.toHaveBeenCalled()
  })

  it('propagates seek, loop, and time/pitch to the active project adapter', () => {
    const transport = new ProjectTransport()
    const project = { play: vi.fn(), stop: vi.fn(), seek: vi.fn(), setLoop: vi.fn(), setTimePitch: vi.fn() }
    transport.registerSource('project', project)
    transport.seek(12)
    transport.setLoop({ start: 4, end: 8 })
    transport.setTimePitch(1.7, 9)
    expect(project.seek).toHaveBeenCalledWith(12)
    expect(project.setLoop).toHaveBeenCalledWith({ start: 4, end: 8 })
    expect(project.setTimePitch).toHaveBeenCalledWith(1.5, 6)
  })

  it('stops the competing source when another source starts playing', () => {
    const transport = new ProjectTransport()
    const band = { play: vi.fn(), stop: vi.fn() }
    const project = { play: vi.fn(), stop: vi.fn() }

    transport.registerSource('band', band)
    transport.registerSource('project', project)

    transport.play('band')
    expect(band.play).toHaveBeenCalledOnce()
    expect(project.stop).toHaveBeenCalledOnce()

    transport.notifySourcePlaying('project')
    expect(band.stop).toHaveBeenCalledOnce()
    expect(transport.getSnapshot().activeSource).toBe('project')
    expect(transport.getSnapshot().playing).toBe(true)

    transport.stop()
    expect(band.stop).toHaveBeenCalledTimes(2)
    expect(project.stop).toHaveBeenCalledTimes(2)
    expect(transport.getSnapshot().playing).toBe(false)
    expect(transport.getSnapshot().positionSeconds).toBe(0)
  })

  it('cycles loop and count-in settings and notifies subscribers', () => {
    const transport = new ProjectTransport()
    const seen: number[] = []
    const unsubscribe = transport.subscribe((snap) => seen.push(snap.countInBars))

    expect(transport.getSnapshot().loopEnabled).toBe(true)
    transport.toggleLoop()
    expect(transport.getSnapshot().loopEnabled).toBe(false)

    expect(transport.getSnapshot().countInBars).toBe(0)
    transport.cycleCountIn()
    expect(transport.getSnapshot().countInBars).toBe(1)
    transport.cycleCountIn()
    expect(transport.getSnapshot().countInBars).toBe(2)
    transport.cycleCountIn()
    expect(transport.getSnapshot().countInBars).toBe(0)

    unsubscribe()
    expect(seen).toEqual([0, 1, 2, 0])
  })

  it('clears project availability when the project adapter unregisters', () => {
    const transport = new ProjectTransport()
    const unregister = transport.registerSource('project', { play: vi.fn(), stop: vi.fn() })
    expect(transport.getSnapshot().canPlayProject).toBe(true)

    transport.notifySourcePlaying('project')
    unregister()
    expect(transport.getSnapshot().canPlayProject).toBe(false)
    expect(transport.getSnapshot().playing).toBe(false)
  })
})
