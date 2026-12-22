import { beforeEach, describe, expect, it } from 'vitest'
import { Conductor, quantizeStep, type BandSong } from './conductor'
import { getGenre } from './genres'
import { sessionForGenre } from './session'

function song(id = 'post-punk'): BandSong {
  const session = sessionForGenre(getGenre(id))
  return { genre: getGenre(id), grids: session.grids, variation: 'main', progression: session.progression, root: session.root, scale: session.scale, parts: session.parts }
}

const runBar = (conductor: Conductor) => Array.from({ length: 16 }, () => conductor.tick())

describe('Conductor', () => {
  it('moves through the chord progression one bar at a time', () => {
    const conductor = new Conductor(() => song())
    const degrees = Array.from({ length: 5 }, () => runBar(conductor)[0].degree)
    expect(degrees).toEqual([1, 6, 3, 7, 1])
  })

  it('follows the chord the player picked', () => {
    const conductor = new Conductor(() => song())
    conductor.liveDegree = 4
    expect(runBar(conductor)[0].degree).toBe(4)
    expect(runBar(conductor)[0].degree).toBe(4)
  })

  it('plays a fill on the next bar and then a crash', () => {
    const conductor = new Conductor(() => song())
    runBar(conductor)
    conductor.queueFill()
    const fillBar = runBar(conductor)
    expect(fillBar.every((tick) => tick.fill)).toBe(true)
    const after = runBar(conductor)
    expect(after[0].fill).toBe(false)
    expect(after[0].events).toContainEqual({ part: 'drums', voice: 'crash', velocity: 1 })
  })

  it('quantizes the transport position to the nearest 16th', () => {
    expect(quantizeStep(0, 192)).toBe(0)
    expect(quantizeStep(47, 192)).toBe(1)
    expect(quantizeStep(48 * 15 + 30, 192)).toBe(0)
  })

  it('plays section-aware arrangements with riff events and automatic fills into new sections', () => {
    const session = sessionForGenre(getGenre('post-punk'))
    const arrangement = session.arrangement
    const conductor = new Conductor(() => ({
      ...song('post-punk'),
      arrangement,
      arrangementMode: true,
      autoTransitions: true,
    }))

    const firstSectionBars = arrangement.sections[0].bars
    let lastBarTicks = runBar(conductor)
    expect(lastBarTicks[0].sectionIndex).toBe(0)
    expect(lastBarTicks[0].sectionKind).toBe(arrangement.sections[0].kind)
    // Plays section riff events
    expect(lastBarTicks.some((t) => t.events.some((e) => e.part === 'riff'))).toBe(true)

    for (let b = 1; b < firstSectionBars; b += 1) {
      lastBarTicks = runBar(conductor)
    }
    // Final bar of first section triggers automatic transition fill into section 1
    expect(lastBarTicks.every((t) => t.fill)).toBe(true)

    const nextSectionBar0 = runBar(conductor)
    expect(nextSectionBar0[0].sectionIndex).toBe(1)
    expect(nextSectionBar0[0].barInSection).toBe(0)
    expect(nextSectionBar0[0].events).toContainEqual({ part: 'drums', voice: 'crash', velocity: 1 })
  })

  it('loops a single locked section when loopSectionIndex is set', () => {
    const session = sessionForGenre(getGenre('post-punk'))
    const conductor = new Conductor(() => ({
      ...song('post-punk'),
      arrangement: session.arrangement,
      arrangementMode: true,
      loopSectionIndex: 1,
    }))

    const barsToRun = session.arrangement.sections[1].bars + 2
    for (let b = 0; b < barsToRun; b += 1) {
      const barTicks = runBar(conductor)
      expect(barTicks[0].sectionIndex).toBe(1)
      expect(barTicks[0].fill).toBe(false)
    }
  })
})
