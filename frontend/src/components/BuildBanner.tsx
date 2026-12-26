import { useEffect, useState } from 'react'
import { STATUS_VERSION } from '../lib/buildStatus'
import { hrefFor } from '../lib/route'

const KEY = 'riffmancer:build-banner-closed'
const SEEN = 'riffmancer:build-banner-seen'

function seenVersion(): string | null {
  try { return window.localStorage.getItem(SEEN) } catch { return null }
}

function closedVersion(): string | null {
  try { return window.localStorage.getItem(KEY) } catch { return null }
}

/**
 * A thin "still being built" strip under the nav. Closing it hides it in this browser until the
 * status list changes; the "Beta" badge in the nav and the footer link always lead back to the full list.
 */
export function BuildBanner({ onStatusPage }: { onStatusPage: boolean }) {
  // Shown on the first visit after the status list changes; after that the Beta badge is enough.
  const [closed, setClosed] = useState(() => closedVersion() === STATUS_VERSION || seenVersion() === STATUS_VERSION)
  useEffect(() => { try { window.localStorage.setItem(SEEN, STATUS_VERSION) } catch { /* private mode */ } }, [])
  if (closed || onStatusPage) return null
  const close = () => {
    setClosed(true)
    try { window.localStorage.setItem(KEY, STATUS_VERSION) } catch { /* private mode: it just shows again next time */ }
  }
  return (
    <div role="note" aria-label="Work in progress" data-testid="build-banner" className="relative z-10 border-b border-amber-400/25 bg-amber-400/10">
      <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-4 py-1.5 text-sm text-foreground/80 sm:items-center sm:px-6">
        <span aria-hidden="true">🚧</span>
        <p className="min-w-0 flex-1 truncate leading-6">
          <strong className="font-black text-amber-300">Still being built.</strong>{' '}
          Much of it is untested with real gear, and your work saves only in this browser.{' '}
          <a href={hrefFor('status')} className="whitespace-nowrap font-black text-amber-300 underline underline-offset-4">See what's not done →</a>
        </p>
        <button type="button" onClick={close} aria-label="Hide this notice" className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-foreground/50 hover:bg-foreground/10 hover:text-foreground">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
    </div>
  )
}
