import { useState } from 'react'
import { claudeConnector, loadSession, saveSession, sessionApp, SESSION_APPS, SUNO_MCP, type SessionAi } from '../../agent/session'
import { assistantPrompt, type SongDraft } from '../../studio/songDraft'
import { useCopy } from '../ui/AskAi'
import { SUNO_URL } from '../ui/SunoLinks'

const pill = 'inline-flex min-h-11 items-center rounded-full border border-foreground/20 px-5 text-sm font-bold text-foreground/85 hover:border-primary hover:text-primary'
const CONNECT: Record<SessionAi, { href: string; then: string }> = {
  claude: { href: claudeConnector('Suno', SUNO_MCP), then: 'Press Continue, then sign in to Suno.' },
  chatgpt: { href: 'https://chatgpt.com/plugins/suno?open_in_app=1', then: 'Add it, then sign in to Suno.' },
  muse: { href: 'https://muse.ai/', then: `Ask Muse to create a connector for Suno at ${SUNO_MCP}, then sign in.` },
}
const NAMES: Record<SessionAi, string> = { claude: 'Claude', chatgpt: 'ChatGPT', muse: 'Muse' }
/** The same tick as in the AI session's setup list, so connecting in one place counts in both. */
const tick = (ai: SessionAi) => `${ai}-connect`

/**
 * One button that has the person's AI make the song through Suno's own connector: no forms to fill and
 * no "are you human" check, which gets stuck in the browsers built into AI apps. Connecting is asked once.
 */
export function SunoMaker({ draft, ready }: { draft: SongDraft; ready: boolean }) {
  const [memory, setMemory] = useState(loadSession)
  const [sent, setSent] = useState(false)
  const { copy } = useCopy()
  const ai = memory.ai, name = NAMES[ai], app = sessionApp(ai)
  const connected = memory.ticked.includes(tick(ai)) || memory.reach[ai]?.suno === true
  const setConnected = (on: boolean) => setMemory(saveSession({
    ticked: on ? [...memory.ticked.filter((id) => id !== tick(ai)), tick(ai)] : memory.ticked.filter((id) => id !== tick(ai)),
    ...(!on && { reach: { ...memory.reach, [ai]: { ...memory.reach[ai], suno: false } } }),
  }))
  const make = () => {
    const prompt = assistantPrompt(draft, true)
    void copy(prompt)
    setMemory(saveSession({ opened: memory.opened.includes(ai) ? memory.opened : [...memory.opened, ai] }))
    const phone = window.matchMedia?.('(pointer: coarse) and (max-width: 900px)').matches
    const link = phone ? undefined : app.launch(prompt)
    if (link) Object.assign(document.createElement('a'), { href: link }).click()
    else window.open(app.web, '_blank', 'noopener')
    setSent(true)
  }
  return (
    <div className="rounded-3xl bg-foreground/[0.06] p-6">
      <h2 className="text-xl font-black text-foreground">Have it made for you</h2>
      <p className="mt-1 max-w-lg leading-7 text-foreground/75">Your AI makes the song through Suno’s own connector. You pick the version you like, and it gets the files.</p>
      <div role="group" aria-label="Your AI" className="mt-4 flex flex-wrap gap-2">
        {SESSION_APPS.map((item) => <button key={item.id} type="button" aria-pressed={ai === item.id} onClick={() => { setMemory(saveSession({ ai: item.id })); setSent(false) }} className={`min-h-11 rounded-full px-5 text-sm font-bold ${ai === item.id ? 'bg-foreground text-background' : 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'}`}>{NAMES[item.id]}</button>)}
      </div>
      {!connected && (
        <div className="mt-5 border-t border-foreground/12 pt-5">
          <p className="font-bold text-foreground">First time only: connect Suno to {name}</p>
          <p className="mt-1 text-sm leading-6 text-foreground/70">{CONNECT[ai].then}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <a href={CONNECT[ai].href} target="_blank" rel="noreferrer" className={pill}>Connect Suno<span className="sr-only"> (new tab)</span></a>
            <button type="button" onClick={() => setConnected(true)} className={pill}>It’s connected</button>
          </div>
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button type="button" onClick={make} disabled={!ready || !connected} className="btn-primary px-8 py-4 disabled:opacity-40">Make it with {name}</button>
        {connected && <button type="button" onClick={() => setConnected(false)} className="text-sm font-bold text-foreground/65 underline underline-offset-4 hover:text-foreground">Not connected?</button>}
      </div>
      <p role="status" className="mt-3 max-w-lg text-sm leading-6 text-foreground/70">{sent
        ? `${ai === 'muse' ? 'Copied. Paste it into Muse and send it.' : `${name} should be open. Press send. If the box is empty, paste.`} Come back here when you have the files.`
        : 'Suno makes two versions and charges your Suno credits. Your AI asks again before it splits the stems.'}</p>
    </div>
  )
}

/** Doing it by hand: one button that copies each box in turn, so there's nothing to keep track of. */
export function CopyInTurn({ draft }: { draft: SongDraft }) {
  const [at, setAt] = useState(0)
  const [failed, setFailed] = useState(false)
  const boxes = [
    { name: 'lyrics', where: 'Lyrics', text: draft.lyrics },
    { name: 'style', where: 'Styles', text: draft.style },
    { name: 'styles to avoid', where: 'More options, Exclude styles', text: draft.exclude },
    { name: 'title', where: 'Song Title', text: draft.title },
  ].filter((box) => box.text.trim())
  const last = boxes[at - 1], next = boxes[at]
  const go = async () => {
    if (!next) { setAt(0); return }
    try { await navigator.clipboard.writeText(next.text) } catch { setFailed(true); return }
    setFailed(false)
    setAt(at + 1)
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
      <a href={SUNO_URL} target="_blank" rel="noreferrer" className={pill}>Open Suno<span className="sr-only"> (new tab)</span></a>
      <button type="button" onClick={() => void go()} disabled={!boxes.length} className="btn-primary disabled:opacity-40">{next ? `Copy the ${next.name}` : 'Start over'}</button>
      <p role="status" className="basis-full text-sm font-semibold text-foreground/80">{failed ? 'Your browser wouldn’t copy it. Copy it from the list below.' : last ? `Copied the ${last.name}. Paste it into ${last.where}${next ? ', then come back.' : ', then press Create in Suno.'}` : 'One button, one box at a time.'}</p>
    </div>
  )
}
