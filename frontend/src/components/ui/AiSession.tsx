import { VisualSelect } from './VisualSelect'
import { useEffect, useRef, useState } from 'react'
import { DAWS } from '../../lib/daws'
import { SITE } from '../../agent/songLink'
import { isLearned, loadSession, onDesktop, saveSession, SESSION_APPS, sessionApp, sessionPrompt, type SessionMemory } from '../../agent/session'
import { useGuest } from '../../agent/guest'
import { useCopy } from './AskAi'

const pill = 'inline-flex min-h-11 items-center rounded-full border px-5 text-sm font-bold'
const quiet = `${pill} border-foreground/20 text-foreground/85 hover:border-primary hover:text-primary`
const IDEAS = ['Make a new song and get me ready to sing it', 'Finish the vocal I recorded and check the mix', 'Mix the song that’s open'] as const

/** The song open here lives in this browser, so a copy on someone's own computer sends the AI back to itself. */
const home = () => (/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) ? window.location.origin : SITE)
const onPhone = () => window.matchMedia?.('(pointer: coarse) and (max-width: 900px)').matches ?? false

/** One button that puts the person's own AI to work across Suno, Riffmancer and a DAW. */
export default function AiSession({ asked, onClosed }: { asked: number; onClosed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const plan = useRef<HTMLTextAreaElement>(null)
  const [memory, setMemory] = useState(loadSession)
  const [started, setStarted] = useState(false)
  const [setup, setSetup] = useState(false)
  const { state, copy } = useCopy()
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal?.(); plan.current?.focus() }, [asked])
  // The AI got here: step out of its way.
  const arrived = useGuest().on
  useEffect(() => { if (arrived && started) dialog.current?.close() }, [arrived, started])
  const change = (changes: Partial<SessionMemory>) => setMemory(saveSession(changes))
  const app = sessionApp(memory.ai), learned = isLearned(memory)
  const steps = app.setup(memory.daw), limit = app.limit?.(memory.daw)
  // Opened before, but nothing says it worked: ask once instead of showing the whole list again.
  const [unsure, setUnsure] = useState(() => memory.opened.includes(memory.ai) && !memory.works.includes(memory.ai))
  const showSetup = !unsure && (setup || !learned)
  const prompt = sessionPrompt(memory, home())
  const tickId = (id: string) => `${memory.ai}-${id}${id === 'computer' ? `-${memory.daw}` : ''}`

  const start = () => {
    void copy(prompt)
    change({ opened: memory.opened.includes(memory.ai) ? memory.opened : [...memory.opened, memory.ai] })
    const link = onPhone() ? undefined : app.launch(prompt)
    if (link) Object.assign(document.createElement('a'), { href: link }).click()
    else window.open(app.web, '_blank', 'noopener')
    setStarted(true)
  }

  return (
    <dialog ref={dialog} aria-labelledby="session-title" onClose={onClosed} onClick={(event) => { if (event.target === dialog.current) dialog.current?.close() }}
      className="m-auto max-h-[92vh] w-[min(46rem,94vw)] overflow-y-auto rounded-3xl border border-foreground/15 bg-surface p-0 text-foreground backdrop:bg-black/70">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="session-title" className="font-display text-2xl font-black uppercase">Put your AI to work</h2>
          <button type="button" onClick={() => dialog.current?.close()} className={quiet}>Close</button>
        </div>
        <p className="mt-2 max-w-xl leading-7 text-foreground/75">It runs Suno, Riffmancer and your DAW for you. An AI can press buttons but can’t judge sound, so Riffmancer measures the timing, melody and mix.</p>

        {started ? (
          <div className="mt-6" role="status">
            <p className="text-xl font-black">{app.launch('') !== undefined && !onPhone() ? `${app.name} should be open. Press send.` : `Paste it into ${app.name}.`}</p>
            <p className="mt-2 max-w-xl leading-7 text-foreground/75">The whole job is {app.launch('') !== undefined && !onPhone() ? 'typed in, and copied too' : 'copied'}. It starts with a plan and waits for your OK. Keep this tab open: when it works in here, it turns into Fret.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={() => void copy(prompt)} className={quiet}><span aria-live="polite">{state ? (state.ok ? 'Copied' : 'Couldn’t copy') : 'Copy it again'}</span></button>
              <a href={app.web} target="_blank" rel="noreferrer" className={quiet}>Nothing opened? Use the website</a>
              <button type="button" onClick={() => setStarted(false)} className={quiet}>Back</button>
            </div>
          </div>
        ) : (
          <form className="mt-6 space-y-6" onSubmit={(event) => { event.preventDefault(); start() }}>
            <div>
              <label htmlFor="session-plan" className="text-lg font-black">What are we doing?</label>
              <textarea ref={plan} id="session-plan" rows={2} maxLength={1500} value={memory.plan} onChange={(event) => change({ plan: event.target.value })}
                onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); start() } }}
                placeholder="A slow darkwave song about leaving, then I sing it" className="mt-2 w-full resize-y rounded-2xl border border-foreground/20 bg-background p-4 text-lg leading-7 text-foreground placeholder:text-foreground/50" />
              <div className="mt-2 flex flex-wrap gap-2">
                {IDEAS.map((idea) => <button key={idea} type="button" onClick={() => change({ plan: idea })} className="min-h-10 rounded-full bg-foreground/8 px-4 text-left text-sm font-semibold text-foreground/80 hover:bg-foreground/15">{idea}</button>)}
              </div>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              <fieldset>
                <legend className="text-lg font-black">Your AI</legend>
                <div className="mt-2 grid gap-2">
                  {SESSION_APPS.map((item) => (
                    <label key={item.id} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary ${memory.ai === item.id ? 'border-primary bg-primary/10' : 'border-foreground/15 hover:border-foreground/40'}`}>
                      <input type="radio" name="session-ai" checked={memory.ai === item.id} onChange={() => { change({ ai: item.id }); setSetup(false); setUnsure(memory.opened.includes(item.id) && !memory.works.includes(item.id)) }} className="h-5 w-5 accent-[var(--color-primary)]" />
                      <span className="flex-1 font-bold">{item.name}</span>
                      <span className="text-sm text-foreground/60">{memory.works.includes(item.id) ? 'Ready' : item.where}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div>
                <label htmlFor="session-daw" className="text-lg font-black">Mix it in</label>
                <VisualSelect art="general" id="session-daw" value={memory.daw} onChange={(event) => change({ daw: event.target.value })} className="mt-2 min-h-12 w-full rounded-2xl border border-foreground/20 bg-background px-4 font-bold text-foreground">
                  <option>Suno Studio</option>
                  {DAWS.map((daw) => <option key={daw.name}>{daw.name}</option>)}
                  <option value="">Just Riffmancer</option>
                </VisualSelect>
                {limit && <p role="note" className="mt-2 text-sm leading-6 text-amber-300">{limit}</p>}
              </div>
            </div>

            {unsure && (
              <div className="rounded-2xl bg-background/70 p-5">
                <p className="text-lg font-black">Did {app.name} get going last time?</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <button type="button" onClick={() => { change({ works: [...memory.works, memory.ai], ...(onDesktop(memory.daw) && { reachDaw: memory.daw, reach: { ...memory.reach, [memory.ai]: { ...memory.reach[memory.ai], daw: true } } }) }); setUnsure(false) }} className={quiet}>Yes, skip the setup</button>
                  <button type="button" onClick={() => { setUnsure(false); setSetup(true) }} className={quiet}>No, show me the setup</button>
                </div>
              </div>
            )}
            {showSetup && (
              <div className="rounded-2xl bg-background/70 p-5">
                <p className="text-lg font-black">Set up {app.name} once</p>
                <ul className="mt-3 space-y-4">
                  {steps.map((step) => {
                    const id = tickId(step.id), done = memory.ticked.includes(id)
                    return (
                      <li key={id} className="flex gap-3">
                        <input id={id} type="checkbox" checked={done} onChange={() => change({ ticked: done ? memory.ticked.filter((item) => item !== id) : [...memory.ticked, id] })} className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-primary)]" />
                        <div className="min-w-0">
                          <label htmlFor={id} className={`leading-7 ${done ? 'text-foreground/55 line-through' : 'text-foreground/90'}`}>{step.text}</label>
                          {!done && step.links && <div className="mt-2 flex flex-wrap gap-2">{step.links.map((link) => <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className={quiet}>{link.label}<span className="sr-only"> (new tab)</span></a>)}</div>}
                          {!done && step.copy && <button type="button" onClick={() => void copy(step.copy!, id)} className={`${quiet} mt-2`}><span aria-live="polite">{state?.key === id ? (state.ok ? 'Copied' : 'Couldn’t copy') : 'Copy the message'}</span></button>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-4 text-sm leading-6 text-foreground/65">Not sure? Start anyway. Your AI checks what it can reach the first time, tells you what’s missing, and Riffmancer remembers.</p>
              </div>
            )}

            <div className="sticky bottom-0 -mx-6 flex flex-wrap items-center gap-4 border-t border-foreground/10 bg-surface px-6 py-4 sm:-mx-8 sm:px-8">
              <button type="submit" className="btn-primary px-8 py-4">Start {app.name}</button>
              {learned && !setup && <button type="button" onClick={() => setSetup(true)} className="text-sm font-bold text-primary underline underline-offset-4">Setup steps</button>}
            </div>
            <details className="text-sm leading-6 text-foreground/75"><summary className="cursor-pointer font-bold text-primary">See what it’s told</summary><p className="mt-2 whitespace-pre-wrap rounded-2xl bg-background p-4">{prompt}</p></details>
            <p className="text-sm leading-6 text-foreground/65">You press Record yourself. Your AI should ask before it spends Suno credits, but assistants make mistakes, so watch the first few times.</p>
          </form>
        )}
      </div>
    </dialog>
  )
}
