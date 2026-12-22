import { describe, expect, it } from 'vitest'
import { practiceCommand } from './practiceChat'

describe('Fret on the Practice page', () => {
  it('turns rehearsal words into Practice actions', () => {
    expect(practiceCommand('karaoke mode')?.actions).toEqual([{ type: 'stemPreset', presetId: 'mute-vocals' }])
    expect(practiceCommand('mute the bass')?.actions).toEqual([{ type: 'stemPreset', presetId: 'mute-bass' }])
    expect(practiceCommand('drop it 2 semitones')?.actions).toEqual([{ type: 'pitchShift', delta: -2 }])
    expect(practiceCommand('slow it to 75%')?.actions).toEqual([{ type: 'speed', rate: 0.75 }])
    expect(practiceCommand('help me sing')?.actions).toEqual([{ type: 'stemPreset', presetId: 'vocals-down' }, { type: 'openVocalTuner' }])
    expect(practiceCommand('get the lyrics')?.actions).toEqual([{ type: 'extractLyrics' }])
  })

  it('leaves other talk alone', () => {
    expect(practiceCommand('make a punk song')).toBeUndefined()
    expect(practiceCommand('different drums')).toBeUndefined()
  })
})
