import { describe, expect, it } from 'vitest'
import { pitchHint } from './SingHighway'

describe('pitchHint', () => {
  it('says which way to move, in any octave', () => {
    expect(pitchHint(60, 60)).toBe('on')
    expect(pitchHint(60.2, 60)).toBe('on')
    expect(pitchHint(60.6, 60)).toBe('lower')
    expect(pitchHint(59.4, 60)).toBe('higher')
    expect(pitchHint(48.6, 60)).toBe('lower')
  })
  it('says nothing without a note or a voice', () => {
    expect(pitchHint(undefined, 60)).toBeUndefined()
    expect(pitchHint(60, undefined)).toBeUndefined()
  })
})
