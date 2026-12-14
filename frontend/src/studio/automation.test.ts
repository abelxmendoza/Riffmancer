import { describe, expect, it } from 'vitest'
import { respond, type EngineContext } from '../assistant/engine'
import { AUTO_MIN_DB, applyAutomationAsk, autoValueAt, moveAutoPoint, parseAutomationAsk, parseClock, rampAutomation, removeAutoPoint, setAutoPoint } from './automation'
import { addInstrumentalTrack, addTakes, createProject, projectDuration } from './project'

const song = () => {
  let project = addInstrumentalTrack(createProject(), 'Beat', 'beat-audio', 120)
  const vocal = project.tracks.find((track) => track.kind === 'vocal')!
  project = addTakes(project, vocal.id, 10, [{ id: 't1', audioId: 'v1', duration: 60, name: 'Take 1', createdAt: 0 }])
  return project
}

describe('volume automation points', () => {
  it('moves in a straight line between points and holds past the ends', () => {
    const points = [{ time: 10, db: 0 }, { time: 20, db: -10 }]
    expect(autoValueAt(undefined, 5)).toBe(0)
    expect(autoValueAt(points, 0)).toBe(0)
    expect(autoValueAt(points, 15)).toBe(-5)
    expect(autoValueAt(points, 99)).toBe(-10)
  })

  it('adds, moves and removes points, kept in time order', () => {
    let points = setAutoPoint(undefined, { time: 8, db: -3 })
    points = setAutoPoint(points, { time: 2, db: 2 })
    expect(points.map((point) => point.time)).toEqual([2, 8])
    // A point within 50 ms replaces the old one; dB is clamped.
    points = setAutoPoint(points, { time: 8.02, db: 40 })
    expect(points).toEqual([{ time: 2, db: 2 }, { time: 8.02, db: 6 }])
    points = moveAutoPoint(points, 0, { time: 12, db: -6 })
    expect(points.map((point) => point.time)).toEqual([8.02, 12])
    expect(removeAutoPoint(points, 0)).toEqual([{ time: 12, db: -6 }])
  })

  it('ramps to a level, holds it and comes back', () => {
    const points = rampAutomation(undefined, { from: 9.6, to: 10, db: -6, hold: 20, back: 20.4 })
    expect(autoValueAt(points, 5)).toBe(0)
    expect(autoValueAt(points, 15)).toBe(-6)
    expect(autoValueAt(points, 25)).toBe(0)
  })
})

describe('automation in words', () => {
  it('reads clocks', () => {
    expect(parseClock('1:20')).toBe(80)
    expect(parseClock('45s')).toBe(45)
    expect(parseClock('90 seconds')).toBe(90)
  })

  it('understands fades, rides, ducks and clearing', () => {
    expect(parseAutomationAsk('fade out the beat at the end over 8 seconds')).toMatchObject({ kind: 'fadeOut', track: 'beat', seconds: 8 })
    expect(parseAutomationAsk('turn the vocal up 3 dB from 1:00 to 1:30')).toMatchObject({ kind: 'ride', track: 'vocal', from: 60, to: 90, db: 3 })
    expect(parseAutomationAsk('duck the instrumental 6 dB from 0:40 to 0:55')).toMatchObject({ kind: 'ride', track: 'instrumental', from: 40, to: 55, db: -6 })
    expect(parseAutomationAsk('clear the automation')).toMatchObject({ kind: 'clear', track: 'everything' })
    expect(parseAutomationAsk('make it sound better')).toBeUndefined()
  })

  it('applies a fade out at the end of the song', () => {
    const project = song()
    const end = projectDuration(project)
    const { project: next, said } = applyAutomationAsk(project, { track: 'song', kind: 'fadeOut', seconds: 8 })
    expect(said).toMatch(/Faded out the whole song/)
    for (const track of next.tracks) {
      expect(autoValueAt(track.automation, end - 9)).toBe(0)
      expect(autoValueAt(track.automation, end)).toBe(AUTO_MIN_DB)
    }
  })

  it('ducks only the beat for a range, then clears it', () => {
    const project = song()
    const ducked = applyAutomationAsk(project, { track: 'beat', kind: 'ride', from: 40, to: 55, db: -6 }).project
    const beat = ducked.tracks.find((track) => track.kind === 'instrumental')!
    const vocal = ducked.tracks.find((track) => track.kind === 'vocal')!
    expect(autoValueAt(beat.automation, 30)).toBe(0)
    expect(autoValueAt(beat.automation, 47)).toBe(-6)
    expect(autoValueAt(beat.automation, 60)).toBe(0)
    expect(vocal.automation).toBeUndefined()
    const cleared = applyAutomationAsk(ducked, { track: 'everything', kind: 'clear' }).project
    expect(cleared.tracks.every((track) => !track.automation)).toBe(true)
  })
})

describe('Fret automates the Studio', () => {
  const beat = {} as EngineContext['beat']
  const studio = { ready: true, playing: false, recording: false, genre: 'metal', bpm: 140, tracks: 2 }
  const ask = (text: string) => respond(text, { route: 'studio', beat, studio }).studioActions
  it('sends song-level moves to automation and leaves clip fades alone', () => {
    expect(ask('fade the song out at the end')).toEqual([{ type: 'automate', ask: expect.objectContaining({ kind: 'fadeOut', track: 'song' }) }])
    expect(ask('turn the vocal up 3 dB from 1:00 to 1:30')).toEqual([{ type: 'automate', ask: expect.objectContaining({ kind: 'ride', from: 60, to: 90, db: 3 }) }])
    expect(ask('clear the automation')).toEqual([{ type: 'automate', ask: expect.objectContaining({ kind: 'clear' }) }])
    expect(ask('fade out the vocal over 2 seconds')).toEqual([{ type: 'edit', op: 'fadeOut', seconds: 2 }])
  })
})
