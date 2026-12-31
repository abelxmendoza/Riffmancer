import { describe, expect, it } from 'vitest'
import { addInstrumentalTrack, createProject, updateTrack } from './project'
import { bandStems, matchLevel, mixedBand, stemFiles, stemName, swapInStems } from './splitBand'

const entry = (name: string) => ({ name, read: async () => new Blob() })

describe('splitting the band', () => {
  it('keeps one-instrument stems and leaves out singers and mixes', () => {
    const names = bandStems(['Song (Drums).wav', 'Song (Bass).wav', 'Song (Lead Vocals).wav', 'Song (Backing Vocals).wav', 'Song (Instrumental).wav', 'notes.txt'].map(entry)).map((e) => e.name)
    expect(names).toEqual(['Song (Drums).wav', 'Song (Bass).wav'])
  })

  it('names stems by their instrument', () => {
    expect(stemName('Some Song (Drums).wav')).toBe('Drums')
    expect(stemName('stems/Some Song (FX).wav')).toBe('FX')
    expect(stemName('Some Song - Pads.wav')).toBe('Pads')
  })

  it('swaps the mixed band for its stems in the same spot and at its level', () => {
    let project = addInstrumentalTrack(createProject('punk'), 'Band', 'a1', 100)
    const band = project.tracks.find((track) => track.name === 'Band')!
    project = updateTrack(project, band.id, { volume: -4 })
    project = addInstrumentalTrack(project, 'AI singer (guide)', 'a2', 100)
    const guide = project.tracks.find((track) => track.name === 'AI singer (guide)')!
    project = { ...project, sing: { guideId: guide.id } as never }
    expect(mixedBand(project)?.id).toBe(band.id)
    project = addInstrumentalTrack(project, 'Drums', 'a3', 100)
    project = addInstrumentalTrack(project, 'Bass', 'a4', 100)
    const ids = ['Drums', 'Bass'].map((name) => project.tracks.find((track) => track.name === name)!.id)
    const next = swapInStems(project, band.id, ids)
    const names = next.tracks.filter((track) => track.kind !== 'vocal').map((track) => track.name)
    expect(names).toEqual(['Drums', 'Bass', 'AI singer (guide)'])
    expect(next.tracks.filter((track) => ids.includes(track.id)).every((track) => track.volume === -4)).toBe(true)
    expect(mixedBand(next)).toBeUndefined()
  })

  it('skips a loose finished song but keeps zips and named stems', () => {
    const files = ['Night Bus.wav', 'Night Bus Stems.zip', 'Night Bus (Drums).wav'].map((name) => new File([], name))
    expect(stemFiles(files).map((file) => file.name)).toEqual(['Night Bus Stems.zip', 'Night Bus (Drums).wav'])
  })

  it('matches the stems to a band that setup turned down', () => {
    const stem = Float32Array.from({ length: 800 }, (_, i) => Math.sin(i / 5) * 0.6)
    const band = stem.map((value) => value * 2 * 0.5)
    expect(matchLevel(band, [stem, stem])).toBe(-6)
    expect(matchLevel(stem.map((value) => value * 2), [stem, stem])).toBe(0)
  })
})
