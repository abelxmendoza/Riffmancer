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

  it('checks your latest take', () => {
    for (const text of ['how did I do?', 'how did i sound', 'check my take', 'analyze my vocals', 'vocal coach']) {
      expect(practiceCommand(text)?.actions, text).toEqual([{ type: 'analyzeVocalTake' }])
    }
    expect(practiceCommand('check my pitch')?.actions).toEqual([{ type: 'openVocalTuner' }])
  })

  it('writes out bass or guitar tab', () => {
    expect(practiceCommand('tab out the bass')?.actions).toEqual([{ type: 'transcribeChart', target: 'bass' }])
    expect(practiceCommand('give me the guitar tab')?.actions).toEqual([{ type: 'transcribeChart', target: 'guitar' }])
    expect(practiceCommand('transcribe the lyrics')?.actions).toEqual([{ type: 'extractLyrics' }])
  })
})

describe('sing over a Suno song', () => {
  it('splits the song and mutes the singer', () => {
    const result = practiceCommand('sing over my suno song')
    expect(result?.actions).toEqual([{ type: 'splitSong' }, { type: 'stemPreset', presetId: 'mute-vocals' }])
    expect(result?.said).toMatch(/splitting the singer/)
  })

  it('splits without muting when only asked to split', () => {
    expect(practiceCommand('split the song')?.actions).toEqual([{ type: 'splitSong' }])
  })

  it('still mutes vocals for plain karaoke', () => {
    expect(practiceCommand('karaoke')?.actions).toEqual([{ type: 'stemPreset', presetId: 'mute-vocals' }])
  })
})
