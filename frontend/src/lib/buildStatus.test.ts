import { describe, expect, it } from 'vitest'
import { STATUS_REQUEST, STATUS_SECTIONS, statusSummary } from './buildStatus'
import { routeFromHash } from './route'
import { respond } from '../assistant/engine'
import { respondSong } from '../assistant/songBrain'

describe('build status', () => {
  it('lists every section with items', () => {
    expect(STATUS_SECTIONS.map((section) => section.id)).toEqual(['untested', 'sound', 'setup', 'limits', 'missing'])
    for (const section of STATUS_SECTIONS) expect(section.items.length).toBeGreaterThan(0)
  })

  it('names the services that need setup', () => {
    const checks = STATUS_SECTIONS.flatMap((section) => section.items).map((item) => item.check).filter(Boolean)
    expect(checks).toEqual(['liveAi', 'freesound', 'firecrawl', 'stemServer'])
  })

  it('covers the metal kinds, Next, sing-along, Library and DAW pack honestly', () => {
    const text = STATUS_SECTIONS.flatMap((section) => section.items).map((item) => `${item.title} ${item.detail}`).join(' ')
    for (const phrase of ['Ten metal kinds', 'thrash', 'djent', 'not been checked by ear', 'Next song', 'sing-along', 'estimated', 'Library', 'DAW export pack', 'Ableton Live', 'FL Studio', 'Audacity', 'GarageBand', 'Reaper', 'no .als or .flp', 'rule-based', 'Suno']) {
      expect(text.toLowerCase()).toContain(phrase.toLowerCase())
    }
  })

  it('has its own page', () => {
    expect(routeFromHash('#/status')).toBe('status')
  })

  it.each([
    "what's not done yet?",
    'is this finished',
    'what is missing from riffmancer',
    'known bugs?',
    "what can't it do",
    'is it still being built',
  ])('recognises "%s"', (ask) => {
    expect(STATUS_REQUEST.test(ask)).toBe(true)
  })

  it.each(['make the chorus heavier', "what's the tempo", 'add a fill', 'what is missing in my verse'])('leaves "%s" alone', (ask) => {
    expect(STATUS_REQUEST.test(ask)).toBe(false)
  })

  it('Fret answers honestly and opens the page', () => {
    const reply = respond("what's not done yet?", { route: 'studio' } as Parameters<typeof respond>[1])
    expect(reply.text).toBe(statusSummary())
    expect(reply.navigate).toBe('status')
    expect(reply.text).toMatch(/still being built/)
    expect(reply.text).toMatch(/automation/)
  })

  it('Fret on Create answers too', () => {
    expect(respondSong('is this finished?', undefined).text).toMatch(/still being built/)
  })
})
