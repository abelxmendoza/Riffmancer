import { describe, expect, it } from 'vitest'
import { respond, type EngineContext } from '../assistant/engine'
import { addTakes, clipEnd, clipLength, createProject, setClipFades, splitClip, trimClip, type StudioProject } from './project'

const withTakes = (): { project: StudioProject; trackId: string } => {
  let project = createProject()
  const trackId = project.tracks.find((track) => track.kind === 'vocal')!.id
  project = addTakes(project, trackId, 2, [
    { id: 't1', audioId: 'a1', duration: 10, name: 'Take 1', createdAt: 0 },
    { id: 't2', audioId: 'a2', duration: 10, name: 'Take 2', createdAt: 1 },
  ])
  return { project, trackId }
}
const clips = (project: StudioProject, trackId: string) => project.tracks.find((track) => track.id === trackId)!.clips

describe('editing clips', () => {
  it('splits a clip in two that keeps the audio in place and every take', () => {
    const { project, trackId } = withTakes()
    const [clip] = clips(project, trackId)
    const split = splitClip(project, trackId, clip.id, 6)
    const [first, second] = clips(split, trackId)
    expect([first.start, clipEnd(first)]).toEqual([2, 6])
    expect([second.start, second.offset, clipEnd(second)]).toEqual([6, 4, 12])
    expect(second.takes.map((take) => take.id)).toEqual(['t1', 't2'])
    expect(second.id).not.toBe(first.id)
    // Outside the clip nothing happens.
    expect(splitClip(project, trackId, clip.id, 1)).toBe(project)
  })

  it('trims either edge without moving the audio', () => {
    const { project, trackId } = withTakes()
    const [clip] = clips(project, trackId)
    let next = trimClip(project, trackId, clip.id, { start: 3.5 })
    let [trimmed] = clips(next, trackId)
    expect([trimmed.start, trimmed.offset, clipEnd(trimmed)]).toEqual([3.5, 1.5, 12])
    next = trimClip(next, trackId, clip.id, { end: 9 })
    ;[trimmed] = clips(next, trackId)
    expect([trimmed.start, clipEnd(trimmed)]).toEqual([3.5, 9])
    // Can't go past the recorded audio.
    next = trimClip(next, trackId, clip.id, { start: 0, end: 30 })
    ;[trimmed] = clips(next, trackId)
    expect([trimmed.start, clipEnd(trimmed)]).toEqual([2, 12])
  })

  it('keeps fades inside the clip', () => {
    const { project, trackId } = withTakes()
    const [clip] = clips(project, trackId)
    const short = trimClip(project, trackId, clip.id, { end: 4 })
    const faded = setClipFades(short, trackId, clip.id, { fadeIn: 1.5, fadeOut: 5 })
    const [result] = clips(faded, trackId)
    expect(clipLength(result)).toBe(2)
    expect(result.fadeIn).toBe(1.5)
    expect(result.fadeOut).toBe(0.5)
  })

  it('records new takes into a fresh clip when the old one was trimmed', () => {
    const { project, trackId } = withTakes()
    const [clip] = clips(project, trackId)
    const trimmed = trimClip(project, trackId, clip.id, { end: 8 })
    const next = addTakes(trimmed, trackId, 2, [{ id: 't3', audioId: 'a3', duration: 5, name: 'Take 3', createdAt: 2 }])
    expect(clips(next, trackId)).toHaveLength(2)
  })
})

describe('Fret edits clips', () => {
  const beat = {} as EngineContext['beat']
  const studio = { ready: true, playing: false, recording: false, genre: 'metal', bpm: 140, tracks: 2 }
  const ask = (text: string) => respond(text, { route: 'studio', beat, studio }).studioActions
  it('understands split, trims and fades', () => {
    expect(ask('split the clip here')).toEqual([{ type: 'edit', op: 'split' }])
    expect(ask('fade out the vocal over 2 seconds')).toEqual([{ type: 'edit', op: 'fadeOut', seconds: 2 }])
    expect(ask('add a fade in')).toEqual([{ type: 'edit', op: 'fadeIn', seconds: undefined }])
    expect(ask('trim the start here')).toEqual([{ type: 'edit', op: 'trimStart' }])
    expect(ask('end it here')).toEqual([{ type: 'edit', op: 'trimEnd' }])
  })
})
