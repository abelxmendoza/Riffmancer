import { useEffect, useState } from 'react'

export type Route = 'home' | 'create' | 'riff' | 'beats' | 'studio' | 'player' | 'stems' | 'live' | 'workstation' | 'library' | 'status' | 'learn' | 'lyrics' | 'instruments' | 'drums' | 'practice' | 'account'

const ROUTES: Record<string, Route> = { '': 'home', '#/': 'home', '#/create': 'create', '#/riff': 'riff', '#/studio': 'studio', '#/player': 'player', '#/live': 'live', '#/library': 'library', '#/status': 'status', '#/learn': 'learn', '#/lyrics': 'lyrics', '#/instruments': 'instruments', '#/practice': 'practice', '#/account': 'account' }

/** Pages that were merged into others: the Jam keyboard lives in Create, stem splitting in the Player, the Keys workstation in Instruments. */
const MOVED: Partial<Record<Route, Route>> = { beats: 'create', stems: 'player', workstation: 'instruments', drums: 'instruments' }

export function routeFromHash(full: string): Route {
  // A song link carries its song after a ? (agent/songLink.ts).
  const hash = full.replace(/\?.*$/, '')
  const named = hash.replace(/^#\//, '') as Route
  return ROUTES[hash] ?? MOVED[named] ?? 'home'
}

export const hrefFor = (route: Route) => {
  const target = MOVED[route] ?? route
  return target === 'home' ? '#/' : `#/${target}`
}

/** Tiny hash router: works on static hosting (Vercel, file previews) with no server rewrites. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash))
  useEffect(() => {
    // Old links (#/beats, #/stems) land on the page that has those features now.
    const tidy = () => { const href = hrefFor(routeFromHash(window.location.hash)); if (window.location.hash && window.location.hash !== href) window.history.replaceState(null, '', href) }
    tidy()
    const onChange = () => {
      tidy()
      setRoute(routeFromHash(window.location.hash))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
