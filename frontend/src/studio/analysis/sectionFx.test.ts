import { describe, expect, it } from 'vitest'
import { analyzeSections, sectionAt, sectionRanges } from './sectionFx'
import { parseVocalAsk } from '../vocalCheck'

describe('section FX', () => {
  it('uses timed lyric headers and keeps repeated sections separate', () => {
    const ranges = sectionRanges('[Verse]\nOne\nTwo\n[Chorus]\nThree\n[Verse]\nFour', [1, 4, 8, 14], 20, 120, 4)
    expect(ranges).toEqual([
      { label: 'Verse', start: 1, end: 8 },
      { label: 'Chorus', start: 8, end: 14 },
      { label: 'Verse', start: 14, end: 20 },
    ])
    const plan = ranges.map(r => ({ ...r, changes: {}, notes: [] }))
    expect(sectionAt(plan, 8)?.label).toBe('Chorus')
    expect(sectionAt(plan, 0)).toBeUndefined()
    expect(sectionAt(plan, 20)).toBeUndefined()
  })

  it('uses labeled time blocks when timestamps are incomplete or invalid', () => {
    expect(sectionRanges('[Verse]\nOne\n[Chorus]\nTwo', [0, null], 18, 120, 4)).toEqual([
      { label: 'Block 1', start: 0, end: 16 }, { label: 'Block 2', start: 16, end: 18 },
    ])
    expect(sectionRanges('', [], 0, 120, 4)).toEqual([])
  })

  it('keeps silent and short sections unmodified with an explanation', () => {
    const plan = analyzeSections({ sampleRate: 22050, channels: [new Float32Array(5 * 22050)] }, [
      { label: 'Intro', start: 0, end: 4 }, { label: 'End', start: 4, end: 5 },
    ])
    expect(plan[0]).toMatchObject({ changes: {}, notes: ['No clear vocal to analyze'] })
    expect(plan[1]).toMatchObject({ changes: {}, notes: ['Too short to estimate'] })
  })

  it('recognizes a request to match effects by section', () => {
    expect(parseVocalAsk('match the effects per section')).toEqual({ kind: 'sections' })
  })
})
