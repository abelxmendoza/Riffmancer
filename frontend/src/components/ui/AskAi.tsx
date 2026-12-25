import { useEffect, useRef, useState } from 'react'
import { AiHandScene, AiWayArt } from '../art/AiHands'
import { tilt } from '../../lib/motion'
import { claudeConnector, openAiSession, SUNO_MCP } from '../../agent/session'
import { ASSISTANTS, MCP_URL, START_PROMPT, type Assistant } from '../../agent/assistants'

/** Copies text and says so for a moment. */
export function useCopy() {
  const [state, setState] = useState<{ key: string; ok: boolean }>()
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = async (text: string, key = '') => {
    let ok = true
    try { await navigator.clipboard.writeText(text) } catch { ok = false }
    setState({ key, ok })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setState(undefined), 2500)
  }
  return { state, copy }
}

const CHIP = 'inline-flex min-h-11 items-center gap-2 rounded-full border border-foreground/20 px-4 text-sm font-bold text-foreground hover:border-primary hover:text-primary'
const BIG = 'tilt flex min-h-20 items-center justify-between gap-1 rounded-2xl border border-primary/40 bg-background/70 px-3 text-base font-black text-foreground hover:border-primary hover:bg-primary hover:text-background sm:px-5 sm:text-xl'
const Out = () => <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4 shrink-0 fill-none stroke-current stroke-2"><path d="M7 4h9v9M16 4 5 15" /></svg>

/**
 * Hands a prompt to the AI app someone already uses. The prompt is copied as well as typed in, because
 * not every app takes one from a link. Plain names only: the logos are other companies' trademarks.
 */
export function AskAi({ prompt, label = 'Open in', disabled = false, big = false, className = '' }: { prompt: string; label?: string; disabled?: boolean; /** Three large buttons, for the landing page. */ big?: boolean; className?: string }) {
  const { state, copy } = useCopy()
  const [sent, setSent] = useState<{ name: string; typed: boolean }>()
  const open = (ai: Assistant) => { setSent({ name: ai.name, typed: ai.prefills && ai.open(prompt).includes('?q=') }); void copy(prompt, ai.id) }
  return (
    <div className={className}>
      <div className={big ? 'grid grid-cols-3 gap-2 sm:gap-3' : 'flex flex-wrap items-center gap-2'} role="group" aria-label={`${label} your AI`}>
        {!big && <span className="mr-1 text-sm font-bold text-foreground/70">{label}</span>}
        {ASSISTANTS.map((ai) => disabled
          ? <button key={ai.id} type="button" disabled className={`${CHIP} opacity-40`}>{ai.name}</button>
          : <a key={ai.id} href={ai.open(prompt)} target="_blank" rel="noreferrer" onClick={() => open(ai)} {...(big ? tilt : {})} className={big ? BIG : CHIP}>{big ? <span><span className="block text-xs font-bold opacity-75 sm:text-sm">{label}</span>{ai.name}</span> : ai.name}<span className="sr-only"> (new tab)</span><span className={big ? 'hidden sm:block' : ''}><Out /></span></a>)}
      </div>
      <p aria-live="polite" className="mt-2 min-h-5 text-sm text-foreground/65">
        {state && sent ? (state.ok ? (sent.typed ? `Copied too. If ${sent.name} opens with an empty box, paste it.` : `Copied. Paste it into ${sent.name}.`) : `Your browser wouldn’t copy it. ${sent.typed ? 'It should already be typed in.' : 'Select the text and copy it.'}`) : ''}
      </p>
    </div>
  )
}

function CopyLine({ text, name, mono = true }: { text: string; name: string; mono?: boolean }) {
  const { state, copy } = useCopy()
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-foreground/15 bg-background p-3 pl-4">
      <code className={`min-w-0 flex-1 whitespace-pre-wrap break-words py-2 text-foreground ${mono ? 'font-mono text-sm leading-6' : 'font-sans text-base leading-7'}`}>{text}</code>
      <button type="button" onClick={() => void copy(text)} aria-label={`Copy ${name}`} className="min-h-11 shrink-0 rounded-full bg-primary px-4 text-sm font-black text-background hover:bg-secondary"><span aria-live="polite">{state ? (state.ok ? 'Copied' : 'Select it') : 'Copy'}</span></button>
    </div>
  )
}

type Way = { id: string; name: string; does: string; steps: { text: string; copy?: string; links?: { label: string; href: string }[] }[] }

/** How each app connects. Checked against each company's own help pages in December 2026. */
const WAYS: Way[] = [
  { id: 'claude', name: 'Claude', does: 'Claude makes the song through Suno’s own connector, then helps you sing and mix it in Riffmancer.', steps: [
    { text: 'Add both connectors. Each button opens Claude with the details filled in. Suno asks you to sign in, Riffmancer doesn’t.', links: [{ label: 'Add Suno', href: claudeConnector('Suno', SUNO_MCP) }, { label: 'Add Riffmancer', href: claudeConnector('Riffmancer', MCP_URL) }] },
    { text: 'Want Claude to press Riffmancer’s buttons too? Get the Claude desktop app and the Claude in Chrome extension.' },
    { text: 'Start a chat and paste the line above.' },
  ] },
  { id: 'chatgpt', name: 'ChatGPT', does: 'ChatGPT makes the song with Suno’s own plugin. The browser in its desktop app finds Riffmancer’s controls by itself.', steps: [
    { text: 'Add Suno’s plugin and sign in to Suno.', links: [{ label: 'Add Suno', href: 'https://chatgpt.com/plugins/suno?open_in_app=1' }] },
    { text: 'Get the ChatGPT desktop app and open its built-in browser.' },
    { text: 'Go to this page, then ask for what you want. “Site tools” in its address bar shows what it can do.', copy: 'https://riffmancer.vercel.app/#/studio' },
    { text: 'When it’s time to sing, use your own Chrome or Edge if the microphone doesn’t work there. Set the song up in the browser you’ll sing in.' },
  ] },
  { id: 'muse', name: 'Muse', does: 'Muse writes the song and gives you a link that opens Riffmancer with the words filled in. With its Chrome extension, it can work in your own browser.', steps: [
    { text: 'Paste this into a chat with Muse and approve it when it asks.', copy: `Create a custom connector for Riffmancer. Its MCP server is ${MCP_URL} and it needs no sign-in. Then help me write a song and use prepare_song to give me the link.` },
  ] },
  { id: 'code', name: 'Claude Code or Codex', does: 'For people who already use a coding agent.', steps: [
    { text: 'Claude Code: adds the plugin, with the MCP server and the know-how.', copy: '/plugin install riffmancer --marketplace abelxmendoza/riffmancer' },
    { text: 'Claude Code: adds Suno’s own server. Then type /mcp to sign in.', copy: `claude mcp add --transport http suno ${SUNO_MCP}` },
    { text: 'Codex, Cursor and other agents: adds the skill.', copy: 'npx skills add abelxmendoza/riffmancer' },
    { text: 'Only the MCP server, in Codex.', copy: `codex mcp add riffmancer --url ${MCP_URL}` },
    { text: 'Only the MCP server, in Claude Code.', copy: `claude mcp add --transport http riffmancer ${MCP_URL}` },
  ] },
]

/** The landing page's "use the AI you already have": one line to paste, then a lasting setup for each app. */
export function UseYourAi() {
  const [way, setWay] = useState(WAYS[0].id)
  const now = WAYS.find((item) => item.id === way)!
  return (
    <section id="use-your-ai" aria-labelledby="ai-title" className="ai-stage relative scroll-mt-20 overflow-hidden rounded-[2rem] px-5 pb-8 sm:px-10 sm:pb-10">
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-x-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.12fr)]">
        <AiHandScene className="-mx-5 h-[19rem] sm:h-[26rem] lg:order-last lg:-mr-10 lg:ml-0 lg:h-[34rem]" />
        <div className="lg:py-10">
          <h2 id="ai-title" className="font-display text-4xl font-black uppercase leading-[1.05] text-foreground sm:text-5xl">Let your AI press the buttons</h2>
          <p className="mt-4 max-w-xl text-lg leading-8 text-foreground/85">Already use Claude, ChatGPT or Muse? Paste this in. It walks you through the whole song, and you just pick, listen and sing.</p>
          <div className="mt-5 max-w-xl">
            <CopyLine text={START_PROMPT} name="the starting line" mono={false} />
            <AskAi big prompt={START_PROMPT} className="mt-3" />
            <button type="button" onClick={openAiSession} className="mt-1 min-h-11 font-bold text-primary underline underline-offset-4">Or plan a whole session, with your DAW too</button>
          </div>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-5 border-t border-foreground/15 pt-7 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <div>
          <h3 className="text-xl font-black text-foreground">Set it up properly</h3>
          <p className="mt-1 text-sm leading-6 text-foreground/65">So your AI can work the app, not only talk about it.</p>
          <div role="group" aria-label="Your AI" className="mt-4 flex flex-wrap gap-2 lg:flex-col lg:items-start">
            {WAYS.map((item) => <button key={item.id} type="button" aria-pressed={way === item.id} onClick={() => setWay(item.id)} className={`min-h-11 rounded-full px-4 text-left text-sm font-bold ${way === item.id ? 'bg-foreground text-background' : 'text-foreground/70 hover:bg-foreground/10 hover:text-foreground'}`}>{item.name}</button>)}
          </div>
        </div>
        <div className="min-w-0 max-w-4xl">
          <div className="grid items-center gap-x-8 gap-y-4 sm:grid-cols-[13rem_minmax(0,1fr)]">
            <div key={now.id} className="ai-way h-36 w-52"><AiWayArt way={now.id} /></div>
            <p className="max-w-lg text-lg font-bold leading-7 text-foreground">{now.does}</p>
          </div>
          <ol className="mt-5 space-y-5">
            {now.steps.map((step, index) => (
              <li key={step.text}>
                <p className="leading-7 text-foreground/80">{now.id !== 'code' && now.steps.length > 1 && <span className="mr-2 font-black text-primary">{index + 1}.</span>}{step.text}</p>
                {step.links && <div className="mt-3 flex flex-wrap gap-3">{step.links.map((link) => <a key={link.href} href={link.href} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-6 font-black text-background hover:bg-secondary">{link.label}<span className="sr-only"> to {now.name} (new tab)</span><Out /></a>)}</div>}
                {step.copy && <div className="mt-2"><CopyLine text={step.copy} name={`${now.name} step ${index + 1}`} /></div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="mt-7 max-w-3xl text-sm leading-6 text-foreground/65">You press Record yourself: Riffmancer’s AI tools can’t turn on your microphone. Making songs and splitting stems spends Suno credits. Your AI should ask first, but assistants make mistakes, so watch the first few times. Suno’s terms ban robots and scraping, so use its connector and make one song at a time. The connector is in beta. These apps are independent, not partners.</p>
    </section>
  )
}

/** Goes to that section from any page. */
export function UseYourAiLink({ children, className }: { children: string; className?: string }) {
  const go = () => {
    const show = (tries: number) => {
      const section = document.getElementById('use-your-ai')
      if (section) section.scrollIntoView({ block: 'start' })
      else if (tries) window.setTimeout(() => show(tries - 1), 100)
    }
    window.setTimeout(() => show(20), 100)
  }
  return <a href="#/" onClick={go} className={className}>{children}</a>
}
