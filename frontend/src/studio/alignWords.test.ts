import { describe, expect, it } from 'vitest'
import { alignWords, fitWordTimes } from './alignWords'
import { placeWords } from './voiceNotes'

const chunks = (items: [string, number][]) => items.map(([text, at]) => ({ text, timestamp: [at, at + 0.2] as [number, number] }))

describe('word alignment', () => {
  it('keeps word highlights within edited line boundaries', () => {
    expect(fitWordTimes([2, 3], [{ text: 'a b', at: [0, 2] }, { text: 'c', at: [0] }], 8)[0].at).toEqual([0, 0.99])
  })
  it('uses actual word starts across intros, pauses and repeated choruses', () => {
    const text = '[Verse]\nNight falls\n[Chorus]\nStay here\n[Verse]\nDay breaks\n[Chorus]\nStay here'
    const result = alignWords(text, chunks([
      ['Night', 7], ['falls', 7.7], ['Stay', 21], ['here', 22.2],
      ['Day', 35], ['breaks', 35.4], ['Stay', 49], ['here', 50.3],
    ]), 3, 60)
    expect(result?.times).toEqual([10, 24, 38, 52])
    expect(result?.coverage).toBe(1)
    expect(result?.uncertainLines).toEqual([1, 3])
    expect(result?.words[1].at).toEqual([0, 1.2])
    expect(placeWords([{ text: 'Stay here' }], [24], [], 63, [result!.words[1]])[1].at).toBe(25.2)
  })
  it('ignores extra recognized words without replacing the supplied lyrics', () => {
    const result = alignWords('Hold on\nHold tight', chunks([
      ['Oh', 1], ['Hold', 4], ['on', 4.6], ['yeah', 6], ['Hold', 11], ['tight', 11.8],
    ]), 0, 20)
    expect(result?.times).toEqual([4, 11])
    expect(result?.words.map(line => line.text)).toEqual(['Hold on', 'Hold tight'])
  })
  it('rejects unrelated, untimed and out-of-range output', () => {
    expect(alignWords('Hold on\nHold tight', chunks([['hello', 1], ['world', 3]]), 0, 10)).toBeUndefined()
    expect(alignWords('Hold on', [{ text: 'Hold', timestamp: [null, null] }], 0, 10)).toBeUndefined()
    expect(alignWords('Hold on', chunks([['Hold', 15], ['on', 17]]), 0, 10)).toBeUndefined()
  })
  it('marks missing lines by interpolation only when most lines have anchors', () => {
    const result = alignWords('One two\nThree four\nFive six\nSeven eight\nNine ten', chunks([
      ['One', 2], ['two', 3], ['Three', 6], ['four', 7],
      ['Seven', 14], ['eight', 15], ['Nine', 18], ['ten', 19],
    ]), 0, 25)
    expect(result?.times).toEqual([2, 6, 10, 14, 18])
  })
})
