import { describe, expect, it } from 'vitest'
import { groupOf, NAV_GROUPS } from './navGroups'

describe('nav groups', () => {
  it('has four tabs that cover every page once', () => {
    expect(NAV_GROUPS.map((group) => group.label)).toEqual(['Make', 'Play', 'Record', 'Listen'])
    const routes = NAV_GROUPS.flatMap((group) => group.pages.map((page) => page.route))
    expect(new Set(routes).size).toBe(routes.length)
    expect(routes.sort()).toEqual(['create', 'instruments', 'learn', 'library', 'live', 'lyrics', 'player', 'practice', 'riff', 'studio'])
  })
  it('finds the tab for a page', () => {
    expect(groupOf('learn')?.label).toBe('Play')
    expect(groupOf('home')).toBeUndefined()
  })
})
