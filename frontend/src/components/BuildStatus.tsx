import { useEffect, useState } from 'react'
import { probeLive } from '../assistant/live'
import { hrefFor } from '../lib/route'
import { SERVICE_LABELS, STATUS_SECTIONS, STATUS_UPDATED, type ServiceCheck } from '../lib/buildStatus'
import { probeInspiration } from '../lyrics/inspiration'
import { PAGE_TITLE } from './ui/PlayButton'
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

/** Whether a service is on right now, in words as well as colour. */
function CheckState({ check, state }: { check: ServiceCheck; state: CheckState }) {
  return (
    <span data-testid={`check-${check}`} className="mt-1 flex items-center gap-2 text-sm text-foreground/60">
      <span aria-hidden className={`h-2 w-2 rounded-full ${state === 'on' ? 'bg-secondary' : 'border border-foreground/50'}`} />
      <span className="sr-only">{SERVICE_LABELS[check]}: </span>{state === 'checking' ? 'Checking' : state === 'on' ? 'On' : 'Off here'}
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
    <div className="mx-auto max-w-4xl pb-28" data-testid="build-status">
      <h1 className={PAGE_TITLE}>Still being built</h1>
      <p className="mt-4 max-w-2xl text-lg leading-8 text-foreground/75">Riffmancer works, but it’s early. Most of it hasn’t met real gear or real songs yet. Here’s the short version.</p>

      <div className="mt-10 space-y-12">
        {STATUS_SECTIONS.map((section) => (
          <section key={section.id} id={`status-${section.id}`} aria-labelledby={`status-${section.id}-title`}>
            <h2 id={`status-${section.id}-title`} className="text-xl font-black text-foreground">{section.heading}</h2>
            <dl className="mt-3 border-b border-foreground/10">
              {section.items.map((item) => (
                <div key={item.title} className="grid gap-x-8 gap-y-1 border-t border-foreground/10 py-3.5 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
                  <dt className="font-bold leading-6 text-foreground">{item.title}{item.check && <CheckState check={item.check} state={checks[item.check]} />}</dt>
                  <dd className="leading-6 text-foreground/70">{item.detail}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>

      <p className="mt-10 max-w-2xl leading-7 text-foreground/70">
        Found something broken? <a className="font-bold text-primary underline underline-offset-4" href="https://github.com/abelxmendoza/Riffmancer/issues" target="_blank" rel="noreferrer">Report it on GitHub</a> with what you did and which browser you used.
      </p>
      <p className="mt-4 text-sm text-foreground/60">Updated {updated}. <a href={hrefFor('home')} className="font-bold text-primary underline underline-offset-4">Back home</a></p>
    </div>
  )
}
