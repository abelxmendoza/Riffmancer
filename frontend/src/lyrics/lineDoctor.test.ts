import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { doctorLine, lineSyllables, parseLiveRewrites } from './lineDoctor'
import { imageFamily, imagePrompts } from './images'
import { parseDict } from './words'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))

describe('line doctor', () => {
  it('gives darker, plainer and stranger takes that keep the last word', () => {
    const line = 'I see the light in your happy smile tonight'
    const [dark, plain, strange] = doctorLine(line, { dict, genreId: 'post-punk' })
    expect(dark.mode).toBe('darker')
    expect(dark.unchanged).toBe(false)
    expect(dark.text).not.toBe(line)
    expect(dark.keepsRhyme).toBe(true)
    expect(dark.syllables).toBe(dark.original)
    expect(plain.keepsRhyme).toBe(true)
    expect(strange.keepsRhyme).toBe(true)
  })

  it('cuts filler and worn-out phrases when plainer', () => {
    const [, plain] = doctorLine('Oh baby I am all alone in the dark', { dict })
    expect(plain.text.toLowerCase()).not.toContain('all alone')
    expect(plain.text).toMatch(/dark$/)
  })

  it('swaps an abstract word for a genre picture when stranger', () => {
    const [, , strange] = doctorLine('My love is gone and the night is long', { dict, genreId: 'metal-doom' })
    expect(strange.unchanged).toBe(false)
    expect(strange.text).toMatch(/long$/)
  })

  it('never changes the rhyme word, even when it could', () => {
    for (const result of doctorLine('Hold me close and give me love', { dict })) expect(result.text).toMatch(/love$/)
  })

  it('reads the live answer and checks it', () => {
    const line = 'Walking home alone tonight'
    const results = parseLiveRewrites('Here: {"darker":"Crawling to my grave tonight","plainer":"Going home by myself tonight","stranger":"Static on the stairs tonight"}', line, dict)
    expect(results.map((result) => result.mode)).toEqual(['darker', 'plainer', 'stranger'])
    expect(results.every((result) => result.keepsRhyme && result.source === 'live')).toBe(true)
    expect(results[0].original).toBe(lineSyllables(line, dict))
    expect(parseLiveRewrites('no json here', line, dict)).toEqual([])
  })
})

describe('image banks', () => {
  it('maps genres to their worlds', () => {
    expect(imageFamily('darkwave')).toBe('goth')
    expect(imageFamily('metal-black')).toBe('metal')
    expect(imageFamily('norteno')).toBe('road')
    expect(imageFamily('unknown')).toBe('plain')
    expect(imagePrompts('punk', 2)).toHaveLength(3)
  })
})
