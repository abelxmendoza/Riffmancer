import { useEffect, useState } from 'react'

export type WorkspaceTab = 'create' | 'practice' | 'mix' | 'tools'
export type Route = 'home' | 'beats' | 'stems' | WorkspaceTab

const ROUTES: Record<string, Route> = {
  '': 'home',
  '#/': 'home',
  '#/beats': 'beats',
  '#/stems': 'stems',
  '#/workstation': 'create',
  '#/create': 'create',
  '#/practice': 'practice',
  '#/mix': 'mix',
  '#/tools': 'tools',
}

export function routeFromHash(hash: string): Route {
  return ROUTES[hash] ?? 'home'
}

export const hrefFor = (route: Route) => (route === 'home' ? '#/' : `#/${route}`)

export function workspaceForRoute(route: Route): WorkspaceTab | null {
  switch (route) {
    case 'home':
      return null
    case 'beats':
    case 'create':
      return 'create'
    case 'stems':
    case 'practice':
      return 'practice'
    case 'mix':
      return 'mix'
    case 'tools':
      return 'tools'
  }
}

export function isBeatRoute(route: Route): boolean {
  return route === 'beats' || route === 'create'
}

/** Tiny hash router: works on static hosting (Vercel, file previews) with no server rewrites. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash))
  useEffect(() => {
    const onChange = () => {
      setRoute(routeFromHash(window.location.hash))
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}
