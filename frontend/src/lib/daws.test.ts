import { describe, expect, it } from 'vitest'
import { DAWS } from './daws'

describe('DAWS', () => {
  it('links each one to its own secure site, with a tile of its own', () => {
    for (const daw of DAWS) expect(new URL(daw.url).protocol).toBe('https:')
    expect(new Set(DAWS.map((daw) => daw.short)).size).toBe(DAWS.length)
  })
  it('has something free for a Mac, for Windows and for a browser', () => {
    for (const place of ['Mac', 'Windows', 'browser']) expect(DAWS.some((daw) => daw.cost === 'Free' && daw.runsOn.includes(place))).toBe(true)
  })
})
