export type LiveTab = 'band' | 'setlist'
export const TAB_KEY = 'riffmancer.live.tab'
export const LIVE_TAB_EVENT = 'riffmancer:live-tab'

/** Opens Live on a tab (from Fret or a link), now or the next time Live opens. */
export function showLiveTab(tab: LiveTab) {
  try { window.localStorage.setItem(TAB_KEY, tab) } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(LIVE_TAB_EVENT, { detail: tab }))
}
