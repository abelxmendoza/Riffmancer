import { describe, expect, it } from 'vitest'
import { createProject, emptyLyrics } from './project'
import { applyVocalTranscript, matchExistingLyrics, splitTranscriptSegments, restoreVocalTranscript, transcriptLines, validTranscript } from './vocalTranscript'

describe('vocal transcript review', () => {
  it('maps timed chunks into song time and drops invalid or duplicate timestamps', () => {
    expect(transcriptLines([
      { text: '  First line ', timestamp: [1, 2] },
      { text: 'duplicate', timestamp: [1, 3] },
      { text: 'untimed', timestamp: [null, null] },
      { text: 'Next  line', timestamp: [4, null] },
      { text: 'outside', timestamp: [40, 41] },
    ], 3, 20)).toEqual([{ text: 'First line', start: 4 }, { text: 'Next line', start: 7 }])
  })
  it('splits long segments while keeping the segment anchors', () => {
    const lines = splitTranscriptSegments([
      { text: 'The city sleeps. Again now', timestamp: [1, 5] },
      { text: 'Next line', timestamp: [8, null] },
    ], 10)
    expect(lines.map(line => line.text)).toEqual(['The city sleeps.', 'Again now', 'Next line'])
    expect(lines[0].timestamp[0]).toBe(1)
    expect(lines[1].timestamp[0]).toBeGreaterThan(1)
    expect(lines[2].timestamp).toEqual([8, 10])
  })
  it('aligns existing lines to recognized words and rejects unrelated text', () => {
    const heard = [{ text: 'The city sleeps', start: 4 }, { text: 'Machines remain', start: 8 }]
    const match = matchExistingLyrics('The city sleeps\nMachines remain', heard, 15)
    expect(match?.coverage).toBe(1)
    expect(match?.lines.map(line => line.text)).toEqual(['The city sleeps', 'Machines remain'])
    expect(match?.lines[1].start).toBeCloseTo(8, 1)
    expect(matchExistingLyrics('Unrelated words here', heard, 15)).toBeUndefined()
  })
  it('requires ordered, nonempty lines within the song', () => {
    expect(validTranscript([{ text: 'a', start: 2 }, { text: 'b', start: 2 }], 10)).toBe(false)
    expect(validTranscript([{ text: '', start: 1 }], 10)).toBe(false)
    expect(validTranscript([{ text: 'a', start: NaN }], 10)).toBe(false)
    expect(validTranscript([{ text: 'a', start: 10 }], 10)).toBe(false)
  })
  it('keeps section headers when only the timing changes', () => {
    const base = createProject('darkwave')
    const original = { ...base, lyrics: { ...emptyLyrics(), text: '[Verse]\nFirst line' }, sing: {} }
    const result = applyVocalTranscript(original, [{ text: 'First line', start: 3 }], 10)
    expect(result.lyrics?.text).toBe(original.lyrics.text)
    expect(result.lyrics?.times).toEqual([3])
  })
  it('preserves clips and restores the original guide and selections', () => {
    const base = createProject('darkwave')
    const original = {
      ...base, lyrics: { ...emptyLyrics(), text: 'Old words', times: [2] },
      sing: { timesEstimated: true, was: { 0: 'Earlier words' } },
      tracks: base.tracks.map(track => ({ ...track, picks: { 0: 'take-1' }, lineShortlist: { 0: ['take-1'] } })),
    }
    const applied = applyVocalTranscript(original, [{ text: 'Heard words', start: 3 }, { text: 'Second line', start: 6 }], 12)
    expect(applied.lyrics?.text).toBe('Heard words\nSecond line')
    expect(applied.lyrics?.times).toEqual([3, 6])
    expect(applied.tracks[0].clips).toBe(original.tracks[0].clips)
    expect(applied.tracks[0].picks).toBeUndefined()
    const restored = restoreVocalTranscript(applied)
    expect(restored.lyrics).toEqual(original.lyrics)
    expect(restored.sing?.was).toEqual(original.sing.was)
    expect(restored.tracks[0].picks).toEqual(original.tracks[0].picks)
  })
})
