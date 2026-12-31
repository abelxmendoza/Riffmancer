import { useEffect, useRef, useState } from 'react'
import { dispatchStudio } from '../assistant/bus'
import { openAiSession } from '../agent/session'
import { hrefFor, type Route } from '../lib/route'
import { groupOf, NAV_GROUPS, type NavGroup } from '../lib/navGroups'
import { BrandMark } from './BrandMark'
import { AppUpdates } from './AppUpdates'
import { openAddAudio } from './audio/addAudioBus'
import { ThemeChoices, ThemePicker } from './ThemePicker'
import { AccountButton } from './account/AccountButton'
import { FolderNudge } from './account/FolderCard'

export function NavBar({ route }: { route: Route }) {
  const [open, setOpen] = useState(false)
  const current = groupOf(route)
  const link = (group: NavGroup, mobile = false) => {
    const active = group.id === current?.id
    return (
      <a
        key={group.id}
        href={hrefFor(group.pages[0].route)}
        aria-current={active ? 'page' : undefined}
        onClick={() => { setOpen(false); if (group.id === 'sing') dispatchStudio({ type: 'sing' }) }}
        className={mobile
          ? `block rounded-xl px-4 py-3 text-sm font-black uppercase tracking-wider ${active ? 'bg-primary text-background' : 'text-foreground/70 hover:bg-foreground/5'}`
          : `rounded-full px-5 py-2 text-xs font-black uppercase tracking-wider transition ${active ? 'bg-primary text-background' : 'text-foreground/55 hover:text-foreground'}`}
      >
        {group.label}
      </a>
    )
  }
  // Pages that stick their own bar under the nav (Create's song header) read its height from --nav-h.
  const headerRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const header = headerRef.current
    if (!header || typeof ResizeObserver === 'undefined') return
    const update = () => document.documentElement.style.setProperty('--nav-h', `${header.offsetHeight}px`)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])
  return (
    <header ref={headerRef} className="sticky top-0 z-[60] border-b border-foreground/10 bg-background/85 backdrop-blur">
      <nav aria-label="Main" className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <a href={hrefFor('home')} className="flex items-center gap-3" onClick={() => setOpen(false)}>
          <BrandMark />
          <span>
            <span className="block font-display text-base font-black uppercase tracking-wider text-foreground">Riffmancer</span>
            <span className="hidden whitespace-nowrap text-xs font-bold text-foreground/60 xl:block">Make the AI song yours</span>
          </span>
        </a>
        <a href={hrefFor('status')} title="Riffmancer is still being built. See what's not done yet." aria-current={route === 'status' ? 'page' : undefined} onClick={() => setOpen(false)} className="mr-auto rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-amber-300 transition hover:bg-amber-400/20">
          Beta
        </a>
        <AppUpdates />
        <FolderNudge />
        <div className="hidden items-center gap-1 rounded-full border border-foreground/10 bg-surface p-1 lg:flex">
          {NAV_GROUPS.map((group) => link(group))}
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <ThemePicker />
          <AccountButton route={route} />
          <button type="button" onClick={openAiSession} title="Your own AI runs Suno, Riffmancer and your DAW" className="inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full border-2 border-primary px-4 text-xs font-black uppercase tracking-wider text-primary hover:bg-primary hover:text-background">
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 fill-current"><path d="M3 2l14 7-6 2-2 6z" /></svg>Run it with AI
          </button>
          <button type="button" onClick={() => openAddAudio()} className="btn-primary whitespace-nowrap">
            + Add audio
          </button>
        </div>
        <button
          type="button"
          className="grid h-10 w-10 place-items-center rounded-xl border border-foreground/10 text-foreground lg:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((value) => !value)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </nav>
      {current && current.pages.length > 1 && (
        <div aria-label={`${current.label} pages`} role="navigation" className="mx-auto flex max-w-[1500px] gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {current.pages.map((page) => (
            <a key={page.route} href={hrefFor(page.route)} title={page.about} aria-current={page.route === route ? 'page' : undefined}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition ${page.route === route ? 'bg-foreground/10 text-foreground' : 'text-foreground/50 hover:text-foreground'}`}>
              {page.label}
            </a>
          ))}
        </div>
      )}
      {open && (
        <div id="mobile-menu" className="space-y-1 border-t border-foreground/10 px-4 py-3 lg:hidden">
          {NAV_GROUPS.map((group) => link(group, true))}
          <button type="button" onClick={() => { setOpen(false); openAiSession() }} className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-black uppercase tracking-wider text-primary hover:bg-foreground/5">
            Run it with AI
          </button>
          <button type="button" onClick={() => { setOpen(false); openAddAudio() }} className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-black uppercase tracking-wider text-foreground hover:bg-foreground/5">
            + Add audio
          </button>
          <AccountButton route={route} block onClick={() => setOpen(false)} />
          <div className="px-1 pt-2">
            <p className="mb-2 px-1 text-[10px] font-black uppercase tracking-[0.2em] text-foreground/50">Colour theme</p>
            <ThemeChoices onPick={() => setOpen(false)} />
          </div>
        </div>
      )}
    </header>
  )
}
