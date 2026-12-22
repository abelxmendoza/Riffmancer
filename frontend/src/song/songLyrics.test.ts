import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDict } from '../lyrics/words'
import { generateSong } from './generate'
import { checkSectionLyrics, hasLyrics, rhymeIdeas, rhymeLetters, songLyricsText, withSectionLyrics } from './songLyrics'
import { isSongSpec } from './spec'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))
const song = generateSong('post-punk', { seed: 5 })
const verse = song.sections.findIndex((section) => section.kind === 'verse')

describe('lyrics on the song', () => {
  it('stores lyrics per section and stays a valid song', () => {
    const next = withSectionLyrics(song, verse, 'the streetlights hum\nI walk alone')
    expect(next.sections[verse].lyrics).toContain('streetlights')
    expect(song.sections[verse].lyrics).toBeUndefined()
    expect(isSongSpec(next)).toBe(true)
    expect(hasLyrics(next)).toBe(true)
  })

  it('writes the whole song as a lyric sheet with section headers', () => {
    const next = withSectionLyrics(song, verse, 'the streetlights hum')
    expect(songLyricsText(next)).toMatch(/^\[Verse( 1)?\]\nthe streetlights hum$/)
  })

  it('letters lines that rhyme and leaves loners blank', () => {
    expect(rhymeLetters(['I lost my mind', 'the sky is grey', 'I left behind', 'the shoes I wear'], dict)).toEqual(['A', undefined, 'A', undefined])
  })

  it('flags a line too long for its share of the bars', () => {
    const crowded = withSectionLyrics(song, verse, ['and then I told the officer that everybody in the building was innocent', ...Array(7).fill('cold light')].join('\n'))
    const [line] = checkSectionLyrics(crowded, verse, dict)
    expect(line.fit).toBe('over')
    expect(line.issues[0]).toMatch(/syllables/)
  })

  it('passes a line that fits and counts its syllables', () => {
    const next = withSectionLyrics(song, verse, 'cold light on the floor\n\nnobody home anymore')
    const checks = checkSectionLyrics(next, verse, dict)
    expect(checks[0]).toMatchObject({ syllables: 5, fit: 'ok' })
    expect(checks[1].fit).toBe('empty')
    expect(checks[0].beats).toBe(checks[2].beats)
  })

  it('catches clichés', () => {
    const next = withSectionLyrics(song, verse, 'and I am all alone')
    expect(checkSectionLyrics(next, verse, dict)[0].issues.join(' ')).toMatch(/cliché/)
  })

  it('keeps lyrics when Next writes a new song', async () => {
    const { applyEdits } = await import('./edit')
    const written = withSectionLyrics(song, verse, 'cold light on the floor')
    const next = applyEdits(written, [{ type: 'next_song' }]).song
    expect(next.title).not.toBe(written.title)
    const nextVerse = next.sections.findIndex((section) => section.kind === 'verse')
    expect(next.sections[nextVerse].lyrics).toBe('cold light on the floor')
  })

  it('offers rhymes for the last word, perfect ones first', () => {
    const ideas = rhymeIdeas('I walked into the fire', dict)
    expect(ideas[0].type).toBe('perfect')
    expect(ideas[0].words.length).toBeGreaterThan(0)
    expect(rhymeIdeas('', dict)).toEqual([])
  })
})

describe('Spanish lines on the song card', () => {
  it('counts Spanish by its own rules and letters its rhymes', async () => {
    const { generateSong } = await import('./generate')
    const { withSectionLyrics, checkSectionLyrics: check } = await import('./songLyrics')
    const base = generateSong('reggaeton', { seed: 2 })
    const verse = base.sections.findIndex((section) => section.kind === 'verse')
    const song = withSectionLyrics(base, verse, 'mi vida es tuya\nme robas el corazón\ny bailas en la noche\ncantando esta canción')
    const checks = check(song, verse, dict)
    expect(checks[0].syllables).toBe(5)
    expect(checks[1].rhyme).toBeDefined()
    expect(checks[1].rhyme).toBe(checks[3].rhyme)
  })
})
