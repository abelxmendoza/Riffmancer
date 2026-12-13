import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeLyrics } from './analyze'
import { parseLyricsAsk, LYRICS_REQUEST } from './bus'
import { guideLine } from './guide'
import { beatLabel, checkLine, placeLine, sectionKind, stressMarks, wordStress } from './prosody'
import { parseDict, rhymesByType, rhymeType } from './words'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))

describe('rhyme types', () => {
  it('names the rhyme between two words, settled to open', () => {
    expect(rhymeType('night', 'light', dict)).toBe('perfect')
    expect(rhymeType('home', 'alone', dict)).toBe('family')
    expect(rhymeType('cup', 'bug', dict)).toBe('family')
    expect(rhymeType('free', 'freed', dict)).toBe('additive')
    expect(rhymeType('fire', 'night', dict)).toBe('assonance')
    expect(rhymeType('back', 'rock', dict)).toBe('consonance')
    expect(rhymeType('heart', 'hot', dict)).toBeUndefined()
    expect(rhymeType('night', 'chair', dict)).toBeUndefined()
  })

  it('groups rhymes for a word by type, common words first', () => {
    const groups = rhymesByType('night', dict)
    expect(groups.map((group) => group.type)).toEqual(['perfect', 'family', 'additive', 'assonance', 'consonance'])
    expect(groups[0].words).toEqual(expect.arrayContaining(['light', 'right']))
    expect(groups[1].words).toContain('side')
    for (const group of groups) {
      expect(group.words).not.toContain('night')
      for (const word of group.words) expect(rhymeType('night', word, dict)).toBe(group.type)
    }
    expect(rhymesByType('zorbleflax', dict)).toEqual([])
  })
})

describe('stress check', () => {
  it('reads stress per word, keeping short function words weak', () => {
    expect(wordStress('because', dict).map((syllable) => syllable.level)).toEqual([0, 2])
    expect(wordStress('the', dict)[0].level).toBe(0)
    expect(wordStress('to', dict)[0].level).toBe(0)
    expect(wordStress('cold', dict)[0].level).toBe(2)
  })

  it('puts every stressed syllable on a beat and weak starts before it', () => {
    const line = placeLine('Because the city never sleeps tonight', dict)
    expect(line.pickup).toBe(1)
    expect(line.syllables[0].beat).toBeLessThan(0)
    for (const syllable of line.syllables) if (syllable.level === 2) expect(Number.isInteger(syllable.beat)).toBe(true)
    expect(line.syllables.filter((syllable) => syllable.beat >= 0 && !Number.isInteger(syllable.beat)).every((syllable) => syllable.level < 2)).toBe(true)
    expect(stressMarks(line.syllables)).toBe('·●·●·●·●·●')
    expect(beatLabel(-0.5, 4)).toBe('↗')
    expect(beatLabel(5, 4)).toBe('2')
    expect(beatLabel(1.5, 4)).toBe('')
  })

  it('explains a pickup and flags lines that cannot keep stresses on the beat', () => {
    expect(checkLine('Because the city never sleeps', { beatsAvailable: 8, dict }).hint).toMatch(/“Because” is stressed on its second syllable/)
    expect(checkLine('And the city never sleeps', { beatsAvailable: 8, dict }).hint).toMatch(/“And the” is a pickup/)
    const crowded = checkLine('Cold hard black stone wall', { beatsAvailable: 4, dict })
    expect(crowded.issues[0]).toMatch(/5 stressed syllables need about 5 beats/)
    expect(checkLine('it is in the mid of it in a', { beatsAvailable: 8, dict }).issues.join(' ')).toMatch(/weak syllables in a row/)
    expect(checkLine('Cold coffee on the counter by the door', { beatsAvailable: 8, dict }).issues).toEqual([])
  })

  it('compares lines sung to the same melody across verses', () => {
    expect(sectionKind('Verse 2')).toBe('verse')
    const report = analyzeLyrics('[Verse 1]\nCold coffee by the door\nKeys on the floor\n\n[Verse 2]\nAnd in the television it is talking to an empty room\nKeys on the floor', { bpm: 100, dict, genreId: 'post-punk' })
    const second = report.lines[2]
    expect(second.prosody.issues.join(' ')).toMatch(/line 1 of Verse 1/)
    expect(second.notes.join(' ')).toMatch(/line 1 of Verse 1/)
    expect(report.lines[3].prosody.issues).toEqual([])
    expect(report.tips.join(' ')).toMatch(/Stress check/)
  })

  it('labels how settled each rhyming pair is', () => {
    const report = analyzeLyrics('[Verse]\nThe kettle sings alone\nI let it ring at home\nThe city burns all night\nI never caught the light', { bpm: 120, dict })
    expect(report.lines[0].rhymeType).toBe('family')
    expect(report.lines[2].rhymeType).toBe('perfect')
  })

  it('makes the singing guide land stresses on beats', () => {
    const report = analyzeLyrics('[Verse]\nBecause the city never sleeps tonight', { bpm: 100, dict, genreId: 'post-punk' })
    const guide = guideLine(report.lines[0], { genreId: 'post-punk', root: 4, scale: 'minor', voice: 'low', beatsPerBar: 4, dict, role: 'verse', positionInSection: 0, sectionLength: 1 })
    const placed = report.lines[0].prosody.syllables
    guide.notes.forEach((note, index) => {
      expect(note.beat).toBeGreaterThanOrEqual(0)
      if (placed[index].level === 2) expect(Number.isInteger(note.beat)).toBe(true)
    })
    expect(guide.notes[0].beat).toBe(0.5)
  })

  it('lets Fret ask for a stress check and rhyme types', () => {
    for (const text of ['check my stresses', 'stress check please', 'what are the types of rhymes', 'do fire and tired rhyme']) expect(LYRICS_REQUEST.test(text)).toBe(true)
    expect(LYRICS_REQUEST.test('i am stressed out')).toBe(false)
    expect(parseLyricsAsk('check my stresses')).toEqual({ kind: 'stress' })
    expect(parseLyricsAsk('explain the kinds of rhymes')).toEqual({ kind: 'rhymeTypes' })
    expect(parseLyricsAsk('do fire and tired rhyme?')).toEqual({ kind: 'pair', a: 'fire', b: 'tired' })
    expect(parseLyricsAsk('what rhymes with night')).toEqual({ kind: 'rhymes', word: 'night' })
  })
})
