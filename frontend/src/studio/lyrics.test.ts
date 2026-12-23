import { describe, expect, it } from 'vitest'
import { currentLineIndex, deliveryTip, lineProgress, parseLyrics, placeLyrics, placeLyricsAt, readTimedLyrics } from './lyrics'
import { draftLyrics, editLyrics, singingTip } from './lyricEdit'
import { respondStudio } from '../assistant/studioBrain'

const TEXT = `[Verse]
First line here
Second line here

[Chorus]
Big hook line
Sing it again`

describe('lyrics placement', () => {
  it('parses sections and places lines across the song, labeled estimated', () => {
    expect(parseLyrics(TEXT).map((section) => section.name)).toEqual(['Verse', 'Chorus'])
    const placed = placeLyrics(TEXT, 40, 'metal-thrash')
    expect(placed.estimated).toBe(true)
    expect(placed.lines).toHaveLength(4)
    expect(placed.lines[0].start).toBe(0)
    expect(placed.lines.at(-1)?.end).toBeCloseTo(40)
    expect(placed.lines[2].section).toBe('Chorus')
    expect(placed.lines[2].tip).toContain('hook')
    expect(currentLineIndex(placed, 5)).toBe(0)
    expect(currentLineIndex(placed, 25)).toBe(2)
    expect(lineProgress(placed.lines[0], 5)).toBeCloseTo(0.5)
  })

  it('delivery tips vary by section and genre', () => {
    expect(deliveryTip('Chorus', 'darkwave')).not.toBe(deliveryTip('Verse', 'darkwave'))
    expect(deliveryTip('Verse', 'metal-doom')).toContain('screams')
  })
})

describe('Fret lyric editing (rule-based, honest)', () => {
  it('darker/brighter/shorter transforms change words and say how', () => {
    const darker = editLyrics('[Verse]\nI love the light of day', 'darker')
    expect(darker.lyrics).toContain('hunger')
    expect(darker.lyrics).toContain('dark')
    expect(darker.summary).toContain('rule-based')
    expect(editLyrics('just really very free', 'shorter').lyrics).toBe('free')
    expect(editLyrics('', 'darker').summary).toContain('no lyrics yet')
  })

  it('rhyme check and hook builder work without inventing certainty', () => {
    expect(editLyrics('line one ends in fire\nline two ends in desire', 'rhyme').summary).toContain('line up')
    expect(editLyrics('line one ends in fire\nline two ends in banana', 'rhyme').summary).toContain("don't rhyme")
    const hook = editLyrics(TEXT, 'hook')
    expect(hook.lyrics).toContain('[Chorus]\nBig hook line\nBig hook line')
  })

  it('drafts a scaffold and gives singing tips', () => {
    expect(draftLyrics('the freeway at 2am', 'darkwave')).toContain('the freeway at 2am')
    expect(singingTip(0)).toBeTruthy()
  })

  it('studio brain parses lyric commands and tips', () => {
    const context = { route: 'studio' as const, beat: { ready: true, genreId: 'metal', playing: false, bpm: 160, root: 4, scale: 'phrygian' as const } }
    expect(respondStudio('make the lyrics darker', context)?.studioActions).toEqual([{ type: 'lyrics', op: 'darker' }])
    expect(respondStudio('check the rhyme in my lyrics', context)?.studioActions).toEqual([{ type: 'lyrics', op: 'rhyme' }])
    expect(respondStudio('write lyrics about the garage', context)?.studioActions).toEqual([{ type: 'draftLyrics', topic: 'the garage' }])
    expect(respondStudio('singing tips', context)?.text).toContain('🎤')
  })
})

describe('shared karaoke timing', () => {
  it('puts lines on the given start times and ends each where the next begins', () => {
    const placed = placeLyricsAt(placeLyrics(TEXT, 40), [5, 9, 20, 30], false)
    expect(placed.lines.map((line) => [line.start, line.end])).toEqual([[5, 9], [9, 20], [20, 30], [30, 34]])
    expect(placed.estimated).toBe(false)
    expect(placed.lines[currentLineIndex(placed, 21)].text).toBe('Big hook line')
    expect(lineProgress(placed.lines[0], 2)).toBe(0)
  })

  it('keeps the estimate when the line counts differ', () => {
    const estimate = placeLyrics(TEXT, 40)
    expect(placeLyricsAt(estimate, [1, 2], false)).toBe(estimate)
  })

  it('reads times off pasted lines and leaves section headers alone', () => {
    expect(readTimedLyrics('[Verse]\n[00:11.0] First line\nSecond line\n\n[Chorus]\n[01:02.5] Big hook line')).toEqual({
      text: '[Verse]\nFirst line\nSecond line\n\n[Chorus]\nBig hook line',
      times: [11, null, 62.5],
    })
    expect(readTimedLyrics(TEXT)).toBeUndefined()
  })
})
