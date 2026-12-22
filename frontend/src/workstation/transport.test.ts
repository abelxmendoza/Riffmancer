import { describe, expect, it, vi } from 'vitest'
import { ProjectTransport } from './transport'

describe('ProjectTransport single-clock coordinator', () => {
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
