import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeLyrics, autoTimes, lineAt, parseLyrics } from './analyze'
import { FEELINGS, findFeeling, hookIdeas, metaphors, shapeFor, TECHNIQUES } from './brainstorm'
import { dispatchLyrics, LYRICS_REQUEST, parseLyricsAsk, registerLyricsHandler } from './bus'
import { findRhymes, guessSyllables, parseDict, rhymeKind, stresses, syllables } from './words'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))

describe('rhyme dictionary', () => {
  it('loads tens of thousands of words', () => {
    expect(dict.words.size).toBeGreaterThan(25000)
  })

  it('counts syllables and stress', () => {
    expect(syllables('desire', dict)).toBe(3)
    expect(syllables('fire', dict)).toBe(2)
    expect(stresses('desire', dict)).toEqual([0, 1, 0])
    expect(guessSyllables('streetlight')).toBe(2)
    expect(syllables('zorbleflax')).toBeGreaterThan(1)
  })

  it('finds perfect and near rhymes', () => {
    const fire = findRhymes('fire', dict)
    expect(fire.known).toBe(true)
    expect(fire.perfect).toEqual(expect.arrayContaining(['higher', 'desire']))
    expect(fire.perfect).not.toContain('fire')
    expect(fire.near.length).toBeGreaterThan(0)
    expect(findRhymes('zorbleflax', dict).known).toBe(false)
  })

  it('tells rhymes apart', () => {
    expect(rhymeKind('night', 'light', dict)).toBe('perfect')
    expect(rhymeKind('home', 'alone', dict)).toBe('near')
    expect(rhymeKind('night', 'chair', dict)).toBeUndefined()
  })
})

const SONG = `[Verse]
Cold coffee on the counter by the door
Your jacket still hangs where it hung before
The radio hums a station that is gone
I leave the kitchen light on until dawn

[Chorus]
Nobody sleeps in this house anymore
Nobody sleeps in this house anymore`

describe('lyrics reader', () => {
  it('splits sections', () => {
    const sections = parseLyrics(SONG)
    expect(sections.map((section) => section.name)).toEqual(['Verse', 'Chorus'])
    expect(sections[0].lines).toHaveLength(4)
  })

  it('finds the rhyme scheme, the hook, imagery and timing', () => {
    const report = analyzeLyrics(SONG, { bpm: 120, genreId: 'post-punk', dict })
    expect(report.sections[0].scheme).toBe('AABB')
    expect(report.hook).toBe('Nobody sleeps in this house anymore')
    expect(report.repeatedLines[0].count).toBe(2)
    expect(report.imagery).toBeGreaterThan(0.5)
    expect(report.lines[0].syllables).toBe(10)
    expect(report.lines[0].bars).toBeGreaterThan(0.5)
  })

  it('flags clichés, telling words and crowded lines', () => {
    const report = analyzeLyrics('I have a broken heart and pain inside\nmy soul is lost and love has died\nall the feelings of my sadness and my misery and despair and hurt and everything I ever had\nlove', { bpm: 140, genreId: 'metal', dict })
    expect(report.cliches).toEqual(expect.arrayContaining(['broken heart', 'pain inside']))
    expect(report.imagery).toBeLessThan(0.35)
    expect(report.tips.join(' ')).toMatch(/Show it instead/)
    expect(report.lines[2].notes.join(' ')).toMatch(/Crowded|bars/)
  })

  it('times lines for karaoke and follows the playhead', () => {
    const report = analyzeLyrics(SONG, { bpm: 120, dict })
    const times = autoTimes(report, { bpm: 120, startBar: 2 })
    expect(times[0]).toBe(2)
    expect(times.every((time, index) => index === 0 || time > times[index - 1])).toBe(true)
    expect(lineAt(times, 0)).toBe(-1)
    expect(lineAt(times, times[2] + 0.1)).toBe(2)
    expect(lineAt([0, null, 5], 3)).toBe(0)
  })

  it('handles empty lyrics', () => {
    const report = analyzeLyrics('', { bpm: 100 })
    expect(report.lines).toHaveLength(0)
    expect(report.tips[0]).toMatch(/one true line/)
  })
})

describe('brainstorm kit', () => {
  it('matches feelings from plain words', () => {
    expect(findFeeling('she left and I miss her')?.id).toBeDefined()
    expect(findFeeling('I am so angry at them')?.id).toBe('anger')
  })

  it('makes metaphors, hooks, techniques and song shapes', () => {
    let seed = 1
    const random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
    const ideas = metaphors(FEELINGS[0], random, 5)
    expect(ideas).toHaveLength(5)
    expect(new Set(ideas).size).toBe(5)
    expect(hookIdeas('Nobody sleeps in this house anymore').length).toBeGreaterThan(1)
    expect(TECHNIQUES.length).toBeGreaterThanOrEqual(8)
    for (const genre of ['post-punk', 'metal', 'punk', 'dnb', 'reggaeton']) expect(shapeFor(genre).parts.length).toBeGreaterThan(3)
  })
})

describe('Fret lyrics requests', () => {
  it('recognizes lyrics requests without stealing song requests', () => {
    for (const text of ['rhymes for fire', 'help with my lyrics', 'karaoke on', 'metaphors for loneliness', 'write a verse']) expect(LYRICS_REQUEST.test(text.toLowerCase()), text).toBe(true)
    for (const text of ['make a post punk song', 'tab my riff', 'make it heavier']) expect(LYRICS_REQUEST.test(text), text).toBe(false)
  })

  it('parses what is asked', () => {
    expect(parseLyricsAsk('Rhymes for fire')).toEqual({ kind: 'rhymes', word: 'fire' })
    expect(parseLyricsAsk('what rhymes with "night"')).toEqual({ kind: 'rhymes', word: 'night' })
    expect(parseLyricsAsk('karaoke on')).toEqual({ kind: 'karaoke' })
    expect(parseLyricsAsk('metaphors for my anger')).toEqual({ kind: 'metaphor', feeling: 'anger' })
    expect(parseLyricsAsk('how do I make my chorus hit harder?').kind).toBe('coach')
  })

  it('holds a request until the Studio opens', async () => {
    dispatchLyrics('rhymes for fire')
    const got: string[] = []
    const stop = registerLyricsHandler((text) => got.push(text))
    await new Promise((resolve) => setTimeout(resolve, 5))
    dispatchLyrics('karaoke')
    stop()
    expect(got).toEqual(['rhymes for fire', 'karaoke'])
  })
})
