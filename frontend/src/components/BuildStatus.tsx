import { useEffect, useState } from 'react'
import { probeLive } from '../assistant/live'
import { hrefFor } from '../lib/route'
import { SERVICE_LABELS, STATUS_SECTIONS, STATUS_UPDATED, type ServiceCheck, type StatusSection } from '../lib/buildStatus'
import { probeInspiration } from '../lyrics/inspiration'
import { serverAvailable } from '../studio/vocalSplit'

type CheckState = 'checking' | 'on' | 'off'

async function probeFreesound(): Promise<boolean> {
  try {
    const response = await fetch('/api/sounds', { headers: { accept: 'application/json' } })
    if (!response.ok) return false
    const body = (await response.json()) as { configured?: boolean }
    return body.configured === true
  } catch {
    return false
  }
}

const PROBES: Record<ServiceCheck, () => Promise<boolean>> = {
  liveAi: () => probeLive(),
  freesound: probeFreesound,
  firecrawl: () => probeInspiration(),
  stemServer: serverAvailable,
}

const TONE: Record<StatusSection['tone'], { badge: string; label: string }> = {
  warn: { badge: 'border-amber-400/40 bg-amber-400/10 text-amber-300', label: 'Untested' },
  off: { badge: 'border-foreground/20 bg-foreground/5 text-foreground/70', label: 'Needs setup' },
  info: { badge: 'border-sky-400/40 bg-sky-400/10 text-sky-300', label: 'Good to know' },
  todo: { badge: 'border-rose-400/40 bg-rose-400/10 text-rose-300', label: 'Missing' },
}

function CheckBadge({ check, state }: { check: ServiceCheck; state: CheckState }) {
  const style = state === 'on' ? 'border-secondary/50 bg-secondary/15 text-secondary' : state === 'off' ? 'border-foreground/20 text-foreground/55' : 'border-foreground/10 text-foreground/40'
  const text = state === 'checking' ? 'checking…' : state === 'on' ? 'on' : 'off here'
  return (
    <span data-testid={`check-${check}`} className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider ${style}`}>
      {SERVICE_LABELS[check]}: {text}
    </span>
  )
}

/** The honest list of what is unfinished, untested or missing. Linked from the banner, nav badge and footer. */
export function BuildStatus() {
  const [checks, setChecks] = useState<Record<ServiceCheck, CheckState>>({ liveAi: 'checking', freesound: 'checking', firecrawl: 'checking', stemServer: 'checking' })

  useEffect(() => {
    let alive = true
    for (const key of Object.keys(PROBES) as ServiceCheck[]) {
      void PROBES[key]().then((ok) => { if (alive) setChecks((now) => ({ ...now, [key]: ok ? 'on' : 'off' })) })
    }
    return () => { alive = false }
  }, [])

  const updated = new Date(`${STATUS_UPDATED}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16" data-testid="build-status">
      <section className="rounded-[2rem] border border-amber-400/30 bg-surface px-6 py-8 sm:px-10">
        <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">Work in progress</p>
        <h1 className="mt-2 font-display text-3xl font-black uppercase leading-tight text-foreground sm:text-5xl">Riffmancer is still being built</h1>
        <p className="mt-4 text-base leading-7 text-foreground/70">
          This is an early version. A lot of it works in testing, but much of it has not been used with real MIDI keyboards, mics, instruments or songs yet, and some features are missing or need setup.
          We would rather tell you up front than have you find out mid-session. Here is exactly where things stand.
        </p>
        <p className="mt-3 text-sm text-foreground/45">Last updated {updated}.</p>
        <nav aria-label="On this page" className="mt-5 flex flex-wrap gap-2">
          {STATUS_SECTIONS.map((section) => (
            <a key={section.id} href={`#/status`} onClick={(event) => { event.preventDefault(); document.getElementById(`status-${section.id}`)?.scrollIntoView({ behavior: 'smooth' }) }} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-black text-foreground/70 transition hover:border-primary hover:text-primary">
              {section.heading}
            </a>
          ))}
        </nav>
      </section>

      {STATUS_SECTIONS.map((section) => (
        <section key={section.id} id={`status-${section.id}`} aria-labelledby={`status-${section.id}-title`} className="scroll-mt-24 rounded-3xl border border-foreground/10 bg-surface p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-3">
            <h2 id={`status-${section.id}-title`} className="font-display text-xl font-black uppercase text-foreground sm:text-2xl">{section.heading}</h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider ${TONE[section.tone].badge}`}>{TONE[section.tone].label}</span>
          </div>
          <p className="mt-2 text-sm leading-6 text-foreground/60">{section.intro}</p>
          <ul className="mt-4 divide-y divide-foreground/10">
            {section.items.map((item) => (
              <li key={item.title} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-black text-foreground">{item.title}</span>
                  {item.check && <CheckBadge check={item.check} state={checks[item.check]} />}
                </div>
                <p className="mt-1 text-sm leading-6 text-foreground/65">{item.detail}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="rounded-3xl border border-primary/30 bg-primary/5 p-5 sm:p-7">
        <h2 className="font-display text-xl font-black uppercase text-foreground">Found something broken?</h2>
        <p className="mt-2 text-sm leading-6 text-foreground/65">
          That helps a lot. Tell us what you did, which browser you used and what happened, on the{' '}
          <a className="font-black text-primary underline underline-offset-4" href="https://github.com/abelxmendoza/Riffmancer/issues" target="_blank" rel="noreferrer">GitHub issues page</a>.
          You can also ask Fret "what's not done yet?" any time.
        </p>
        <a href={hrefFor('home')} className="mt-4 inline-block text-sm font-black text-primary">← Back home</a>
      </section>
    </div>
  )
}
