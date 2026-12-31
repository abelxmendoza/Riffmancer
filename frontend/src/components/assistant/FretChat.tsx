import { useSeat } from '../ui/seat'
import { createPortal } from 'react-dom'
import { instrumentTabFor, openInstrument } from '../instruments/instrumentTab'
import { dispatchJam } from '../../jam/bus'
import { jamReplyText, parseJamAsk } from '../../jam/words'
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { applyThemeRequest } from '../../theme/store'
import { ASK_FRET_EVENT, startFretRecording, dispatchRiffPrompt, dispatchSongPrompt, dispatchStudio, dispatchPractice, getBeatStatus, getStudioStatus, OPEN_ASSISTANT_EVENT, subscribeStudioStatus, type StudioAction } from '../../assistant/bus'
import { chipsFor, normalize, respond, type Mood } from '../../assistant/engine'
import { addBot, addUser, chatName, clearMessages, historyForLive, markDone, resolveMessage, setChatScope, splitByScope, useFretMessages, type FretMessage, type MessageAction } from '../../assistant/fretChat'
import { describeScreen, NO_SONG, type Screen } from '../../assistant/screen'
import { buttonForStudio, getHands, setHands } from '../../assistant/hands'
import { fretGoes, getGuest } from '../../agent/guest'
import { isLyricAsk } from '../../lyrics/fretLyrics'
import { handleLyricChat, runLyricAction } from '../../lyrics/lyricChat'
import { dispatchPlayer } from '../../player/bus'
import { dispatchLive } from '../../live/bus'
import { showLiveTab } from '../../live/tabs'
import { dispatchWorkstation } from '../../workstation/bus'
import { askLive } from '../../assistant/live'
import { ABOUT_AI, asksAboutAi } from '../../assistant/aboutAi'
import { AiNotice, useFretLive } from './AiNotice'
import { ASSISTANT_NAME, GREETING } from '../../assistant/persona'
import { getGenre } from '../../beatmaker/genres'
import { NOTE_NAMES } from '../../beatmaker/theory'
import { hrefFor, type Route } from '../../lib/route'
import { RIFF_LAB } from '../../riff/riffBrain'
import { deliverAudio, openAddAudio, type AudioPurpose } from '../audio/addAudioBus'
import { keepRecording, recordingFor } from '../../assistant/recordings'
import { handleSoundChat } from '../../assistant/soundChatRun'
import { practiceCommand } from '../../assistant/practiceChat'
import { parseVocalAsk } from '../../studio/vocalCheck'
import { MicButton } from './MicButton'
import { dispatchLyrics, LYRICS_REQUEST } from '../../lyrics/bus'
import { MUTE_VOCALS, PICK_PRESETS } from '../../assistant/studioBrain'
import { FretBot } from './FretBot'
import { ChatCopy, ChatText } from './ChatText'
import { conversationCopyText, messageCopyText } from '../../assistant/chatText'
import { parseProductionAsk } from '../../studio/vocalCheck'
import { attachmentKind, fetchLinkAudio, findLinks, labelFor, LINK_NAMES, linkKind, looksLikeLyrics, readDocText, RIGHTS_NOTE } from '../../assistant/attachments'
import { goalFrom, wantsPilot, wantsPilotStop } from '../../assistant/pilot/intent'
import { runPilot } from '../../assistant/pilot/run'
import { getPilot, stopPilot } from '../../assistant/pilot/store'

/** What a page that hosts Fret inline (Create, Riff Lab) hands it. */
export interface FretPage {
  /** Handles a request (the user's message is already in the chat). Adds its own replies. */
  handle: (text: string) => void | Promise<void>
  chips?: { label: string; onClick?: () => void; accent?: boolean }[]
  placeholder?: string
  emptyHint?: string
  subtitle?: string
  mood?: Mood
  busy?: boolean
  /** Lets the page put text in the box ("In the chorus, …") and focus it. */
  draftRef?: React.MutableRefObject<((text: string) => void) | undefined>
  /** Extra content above the chips (e.g. a panel the chat opened). */
  children?: ReactNode
}

function wantsSong(text: string) {
  const lower = text.toLowerCase()
  return /\b(make|write|create|give|generate|build|compose|cook)\b/.test(lower) && /\b(song|track|beat|instrumental|banger)\b/.test(lower)
}

const ADD_AUDIO = /\b(add|drop in|upload|record|import)\b.{0,12}\b(audio|a recording|a sound|a file|something)\b/

/**
 * Requests that belong on another page go there (with the request); returns true if it moved.
 * Whole songs live on Create, playing and tabs in the Riff Lab.
 */
/** A specific preset was named, so Fret's built-in brain applies that one instead of picking. */
const NAMED_PRESET = /\b(scream|fry|guttural|growl|telephone|phone|lo-?fi|megaphone|gang|throws?|liquid|diva|mc|baritone|harmony|natural|clean)\b/

/** "Take the wheel: …" makes Fret drive the app itself; "stop" hands it back. */
export function startPilot(text: string): boolean {
  if (getPilot().running && wantsPilotStop(text)) { stopPilot(); return true }
  if (!wantsPilot(text)) return false
  if (getPilot().running) { addBot('🕹️ I\'m already driving. Hit Stop (or Esc) first if you want me to do something else.'); return true }
  const goal = goalFrom(text)
  if (!goal) { addBot('🕹️ Happy to drive. What should I do? Try "take the wheel: make a dark post punk song, then sing over it".'); return true }
  addBot(`🕹️ Taking the wheel: "${goal}". Watch my cursor. Hit Stop or Esc any time to take it back.`)
  void runPilot(goal)
  return true
}

/** Bring your own song to play along to, with your part taken out. */
export const LIVE_UPLOAD = /\b(upload|import|bring|add|use|load)\b.*\b(song|recording|track|video|gig|mp3)\b.*\b(play along|play over|mute|my part|i('ll| can)? play|jam|live|without the)\b|\bmute the (guitar|bass|drums|vocals|singer)\b.*\b(my|a|any) (song|recording|track)\b/

export function routeElsewhere(text: string, route: Route): boolean {
  const lower = text.toLowerCase()
  // "open the bass rigs", "show me the instruments", "guitar amps": the Instruments page, on that tab.
  if (/\b(go|take me|open|show|switch)\b.*\b(instruments?|rigs?|amps?)\b/.test(lower)) {
    const tab = instrumentTabFor(lower) ?? 'keys'
    addBot(`🎛️ Opening Instruments → ${tab.charAt(0).toUpperCase()}${tab.slice(1)}: pick the sound, play it over your song, then use it.`)
    openInstrument(tab)
    return true
  }
  if (route !== 'practice' && /\b(go|take me|open|show|switch)\b.*\bpractice( page)?\b/.test(lower)) {
    addBot('🎚️ Opening Practice: loop the hard part, slow it down, tune up and sing over a real song.')
    window.location.hash = hrefFor('practice')
    return true
  }
  // "upload my live recording so I can play bass over it": Live → My setlist, which splits it.
  if (!/^(how|what|why|does|is)\b|\?$/.test(lower.trim()) && LIVE_UPLOAD.test(lower)) {
    showLiveTab('setlist')
    addBot("🤘 Opening Live → My setlist. Pick what you play, upload the song (a live recording or a phone video works too), and I'll split it and mute your part. Splitting needs Riffmancer running on your computer.")
    if (route !== 'live') window.location.hash = hrefFor('live')
    return true
  }
  // "play it live with the band", "rock band mode": Live with Fret's band.
  if (route !== 'live' && !/^(how|what|why|does|is)\b|\?$/.test(lower.trim()) && /\b(live band|rock ?band|play (it |this |my song )?live|band mode)\b/.test(lower)) {
    const sing = /\b(sing|vocals?|karaoke)\b/.test(lower)
    if (sing) dispatchLive({ type: 'vocals', on: true })
    addBot(sing ? "🤘 Opening Live with my band and the vocal viewer. Pick what you play and I'll count you in." : "🤘 Opening Live with my band. Pick what you play and I'll count you in.")
    window.location.hash = hrefFor('live')
    return true
  }
  const studioAsk = MUTE_VOCALS.test(lower) ? 'muteVocals' : PICK_PRESETS.test(lower) && !NAMED_PRESET.test(lower) ? 'pickPresets' : undefined
  if (studioAsk) {
    dispatchStudio({ type: studioAsk })
    if (studioAsk === 'muteVocals') addBot(route === 'studio' ? '🎙️ Muting the song\'s vocals…' : '🎙️ Opening the Studio to mute the song\'s vocals. If no song is in there yet, hit "+ Add audio" and pick "Sing over it".')
    else if (route !== 'studio') addBot('✨ Opening the Studio to pick presets for your tracks.')
    if (route !== 'studio') window.location.hash = hrefFor('studio')
    return true
  }
  if (LYRICS_REQUEST.test(lower)) {
    dispatchLyrics(text)
    if (route !== 'studio') {
      addBot('✍️ Opening the Studio\'s Lyrics panel, where you can write, brainstorm and sing karaoke over your beat.')
      window.location.hash = hrefFor('studio')
    }
    return true
  }
  const jam = route !== 'riff' && !/^(how|what|why|does|is)\b|\?$/.test(lower.trim()) ? parseJamAsk(normalize(text)) : undefined
  if (jam) {
    dispatchJam(jam)
    addBot(jamReplyText(jam))
    if (jam.type !== 'stop') window.location.hash = hrefFor('riff')
    return true
  }
  if (route !== 'riff' && RIFF_LAB.test(lower)) {
    dispatchRiffPrompt(text)
    addBot('🎸 Opening the Riff Lab, where I can hear your playing, tab it and give you ideas.')
    window.location.hash = hrefFor('riff')
    return true
  }
  if (route !== 'create' && route !== 'riff' && wantsSong(text)) {
    dispatchSongPrompt(text)
    addBot('🎛️ On it. Opening Create, where I write the whole song.')
    window.location.hash = hrefFor('create')
    return true
  }
  return false
}

/** Asks once whether Fret may use the app. Returns false while that's unanswered. */
function mayUseApp(text: string): boolean {
  if (getHands()) return true
  addBot('Can I use the app for you? I’ll move my cursor to each button and press it, so you can see what I do, and Stop ends it. Or I can point and you press.', {
    actions: [{ kind: 'hands', label: 'Yes, use the app', hands: 'yes', text }, { kind: 'hands', label: 'Point, I’ll press', hands: 'show', text }],
  })
  return false
}

/** Actions that carry files, so they can't wait on a button that survives a reload. */
const PLAIN_ONLY = new Set<StudioAction['type']>(['myVocal', 'singFiles'])

/** Fret does it where the person can see: his cursor goes to the button, then it happens. Or he points and offers the button. */
async function doVisibly(actions: StudioAction[]): Promise<void> {
  if (!actions.length) return
  const button = buttonForStudio(actions[0])
  if (getHands() === 'show') {
    // Point-only: nothing runs until the person presses the button or Do it.
    if (button.find) void fretGoes(`Press this: ${button.say.toLowerCase()}`, button.find)
    const plain = actions.every((action) => !PLAIN_ONLY.has(action.type))
    addBot(button.find ? '👉 That’s the button I’m pointing at. Press it, or let me.' : `Here’s what I’d do: ${button.say.toLowerCase()}. Press Do it when you’re ready.`, plain ? { actions: [{ kind: 'studio', label: 'Do it', actions }] } : {})
    return
  }
  await fretGoes(button.say, button.find)
  if (getGuest().stopped) { addBot('Stopped. I didn’t press anything.'); return }
  actions.forEach(dispatchStudio)
}

/** A button under one of Fret's replies: recordings go to their job, the rest are lyric buttons. */
function runAction(id: number, action: MessageAction, ask: (text: string, again?: boolean) => void) {
  if (action.kind === 'vocal') { markDone(id, action.label); dispatchStudio({ type: 'vocal', ask: action.ask }); return }
  if (action.kind === 'hands') {
    setHands(action.hands)
    markDone(id, action.hands === 'yes' ? 'Fret can use the app. Change it any time in the chat’s header.' : 'Fret points, you press.')
    ask(action.text, true)
    return
  }
  if (action.kind === 'studio') { markDone(id, action.label); action.actions.forEach(dispatchStudio); return }
  if (action.kind === 'myVocal') {
    const recording = recordingFor(id)
    if (!recording) { markDone(id, 'That file is gone after a reload. Attach it again.'); return }
    markDone(id, 'Added to your vocal track')
    dispatchStudio({ type: 'myVocal', audio: recording.audio, name: recording.label })
    return
  }
  if (action.kind === 'audio' || action.kind === 'audioMore') {
    const recording = recordingFor(id)
    if (!recording) { markDone(id, 'That recording is gone after a reload. Tap ● and record it again.'); return }
    if (action.kind === 'audioMore') { openAddAudio(undefined, recording); return }
    markDone(id, action.label.replace(' (my guess)', ''))
    deliverAudio({ purpose: action.purpose as AudioPurpose, ...recording })
    return
  }
  runLyricAction(id, action, ask)
}

interface Earlier { count: number; open: boolean; toggle: () => void; scope: string }

function Messages({ messages, emptyHint, listRef, onAction, earlier }: { messages: FretMessage[]; emptyHint: string; listRef: React.RefObject<HTMLDivElement | null>; onAction: (id: number, action: MessageAction) => void; earlier?: Earlier }) {
  return (
    <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 select-text" aria-live="polite">
      {earlier && earlier.count > 0 && (
        <button type="button" onClick={earlier.toggle} aria-expanded={earlier.open} data-testid="fret-earlier" className="mx-auto block rounded-full border border-foreground/15 px-3 py-1 text-[11px] font-bold text-foreground/55 hover:border-foreground/40 hover:text-foreground">
          {earlier.open ? 'Hide other chats ▴' : `Other chats: other songs, or before a song (${earlier.count}) ▾`}
        </button>
      )}
      {messages.length > 0 && <div className="sticky top-0 z-10 flex justify-end bg-background/95 py-1">
        <ChatCopy text={conversationCopyText(messages)} label="Copy conversation" />
      </div>}
      {messages.length === 0 && (
        <div className="flex gap-3">
          <FretBot mood="ready" size={28} still />
          <p className="max-w-[85%] rounded-xl rounded-bl-sm border border-foreground/10 bg-background/60 px-3 py-2 text-sm leading-6 text-foreground/85">{emptyHint}</p>
        </div>
      )}
      {messages.map((message, index) => (
        <Fragment key={message.id}>
        {earlier?.open && message.scope !== messages[index - 1]?.scope && (
          <p data-testid="fret-chat-divider" className="flex items-center gap-2 pt-1 text-[10px] font-bold uppercase tracking-wider text-foreground/45"><span className="h-px flex-1 bg-foreground/10" />{message.scope === earlier.scope ? `Now: ${chatName(message.scope)}` : `Chat: ${chatName(message.scope)}`}<span className="h-px flex-1 bg-foreground/10" /></p>
        )}
        {message.from === 'user' ? (
        <div key={message.id} className="flex flex-col items-end gap-1">
          <p className="max-w-[85%] select-text whitespace-pre-wrap break-words rounded-xl rounded-br-sm bg-primary px-3 py-2 text-sm font-semibold leading-6 text-background">{message.text}</p>
          <ChatCopy text={messageCopyText(message)} label="Copy your message" />
        </div>
      ) : (
        <div key={message.id} className="flex gap-3">
          <FretBot mood={message.pending ? 'thinking' : 'idle'} size={28} still />
          <div className={`max-w-[85%] rounded-xl rounded-bl-sm border border-foreground/10 bg-background/60 px-3 py-2 text-sm leading-6 ${message.pending ? 'text-foreground/45' : 'text-foreground/85'}`}>
            {message.live && <span className="mb-1 inline-block rounded-full border border-secondary/40 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-secondary">Live AI</span>}
            <ChatText text={message.text} />
            {message.list && message.list.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs leading-5 text-foreground/70">{message.list.map((item) => <li key={item}>{item}</li>)}</ul>}
            {message.lyrics && message.lyrics.length > 0 && (
              <blockquote data-testid="fret-lyrics" className="mt-2 border-l-2 border-secondary/60 pl-3 font-serif text-[15px] leading-7 text-foreground">{message.lyrics.map((line, index) => <p key={index}>{line}</p>)}</blockquote>
            )}
            {message.done
              ? <p className="mt-2 text-xs font-bold text-emerald-300">✓ {message.done}</p>
              : message.actions && message.actions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {message.actions.map((action, index) => (
                    <button key={`${action.label}-${index}`} type="button" onClick={() => onAction(message.id, action)} className="rounded-full border border-secondary/50 px-2.5 py-1 text-[11px] font-bold text-secondary hover:bg-secondary hover:text-background">{action.label}</button>
                  ))}
                </div>
              )}
            {!message.pending && <div className="mt-2"><ChatCopy text={messageCopyText(message)} label="Copy response" /></div>}
          </div>
        </div>
      )}
        </Fragment>
      ))}
    </div>
  )
}

/**
 * Fret, the same conversation on every page, always as the bar at the bottom. Create and the
 * Riff Lab hand it their own commands (page). Requests that belong to another page go there.
 */
export function FretChat({ route, page }: { route: Route; page?: FretPage }) {
  const docked = Boolean(page)
  const seat = useSeat()
  const messages = useFretMessages()
  const [open, setOpen] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [unread, setUnread] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [flash, setFlash] = useState<{ mood: Mood; until: number }>()
  // Sing mode: Fret is your producer. He hears each take and works on your voice.
  const [studio, setStudio] = useState(getStudioStatus)
  useEffect(() => subscribeStudioStatus(setStudio), [])
  const singing = route === 'studio' && Boolean(studio.singing)
  const live = useFretLive()
  // What's on screen: the chat stays with this song, and Fret's AI is told what the person sees.
  const [screen, setScreen] = useState<Screen>(() => describeScreen(route))
  useEffect(() => {
    const look = () => setScreen((current) => { const next = describeScreen(route); return next.scope === current.scope && next.label === current.label ? current : next })
    look()
    const timer = window.setInterval(look, 700)
    return () => window.clearInterval(timer)
  }, [route])
  useLayoutEffect(() => setChatScope(screen.scope, screen.chat), [screen.scope, screen.chat])
  const [showEarlier, setShowEarlier] = useState(false)
  // Whether Fret may press buttons, read again whenever the messages change (the answer is a message button).
  const [handsNow, setHandsNow] = useState(getHands)
  useEffect(() => setHandsNow(getHands()), [messages])
  useEffect(() => setShowEarlier(false), [screen.scope])
  const { here, earlier } = splitByScope(messages, screen.scope)
  const shownMessages = showEarlier ? messages : here
  const earlierRow: Earlier = { count: earlier.length, open: showEarlier, toggle: () => setShowEarlier((value) => !value), scope: screen.scope }
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!page?.draftRef) return
    page.draftRef.current = (text: string) => { setMinimized(false); setDraft(text); setOpen(true); setUnread(false); requestAnimationFrame(() => inputRef.current?.focus()) }
  }, [page?.draftRef])
  useEffect(() => {
    const onOpen = () => { setMinimized(false); setOpen(true); setUnread(false); requestAnimationFrame(() => inputRef.current?.focus()) }
    window.addEventListener(OPEN_ASSISTANT_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_ASSISTANT_EVENT, onOpen)
  }, [])
  // When page buttons talk to Fret while the drawer is closed, pulse a badge instead of covering the workspace.
  const seen = useRef(messages.length)
  useEffect(() => {
    if (messages.length > seen.current && !open) setUnread(true)
    seen.current = messages.length
  }, [messages.length, open])
  useEffect(() => { if (open) setUnread(false) }, [open])
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }) }, [messages, open])
  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(undefined), Math.max(0, flash.until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [flash])

  const since = useRef(messages.at(-1)?.id ?? 0)
  const [hidden, setHidden] = useState<number>()
  const working = busy || Boolean(page?.busy)
  const mood: Mood = page?.mood ?? (singing && studio.recording ? 'listening' : undefined) ?? (working ? 'thinking' : flash ? flash.mood : draft.trim() ? 'listening' : 'idle')

  const fileInput = useRef<HTMLInputElement>(null)
  /** Files from the 📎 button or dropped on the chat: audio/video goes to Add audio, documents become lyrics. */
  const attachFiles = useCallback(async (files: File[]) => {
    if (!files.length) return
    if (route === 'studio' && files.some((file) => /\.zip$/i.test(file.name))) {
      addUser(`📎 ${files.map((file) => file.name).join(', ')}`)
      addBot('🎤 Setting that up as a song to sing.')
      dispatchStudio({ type: 'singFiles', files })
      return
    }
    setOpen(true)
    for (const file of files) {
      const kind = attachmentKind(file)
      addUser(`📎 ${file.name}`)
      if (kind === 'audio' && singing) {
        const id = addBot(`🎧 Got "${labelFor(file.name)}". What is it?`, { actions: [{ kind: 'myVocal', label: 'My vocal for this song' }, { kind: 'audioMore', label: 'Something else' }] })
        keepRecording(id, file, labelFor(file.name))
        continue
      }
      if (kind === 'audio' || kind === 'video') {
        addBot(kind === 'video' ? `🎬 Got the video "${labelFor(file.name)}". I'll use its sound. What should I do with it?` : `🎧 Got "${labelFor(file.name)}". What should I do with it?`)
        openAddAudio(undefined, { audio: file, label: `"${labelFor(file.name)}"`, fileName: file.name })
        // One dialog at a time: the rest wait for the next attach.
        if (files.length > 1) addBot('Attach the other files one at a time once this one is sorted.')
        return
      }
      if (kind === 'doc') {
        try {
          const text = await readDocText(file)
          if (!text) { addBot(`I couldn't find any text in "${file.name}". If it's a scan, copy the words in by hand.`); continue }
          const lines = text.split('\n').filter((line) => line.trim()).length
          if (looksLikeLyrics(text)) {
            dispatchStudio({ type: 'addLyrics', text, source: `"${labelFor(file.name)}"` })
            addBot(`📝 Read ${lines} lines from "${labelFor(file.name)}" and put them in the Studio's Lyrics panel, where I can count syllables, check stresses and rhymes, and show them karaoke-style while you record.`)
            if (route !== 'studio') window.location.hash = hrefFor('studio')
          } else {
            addBot(`📝 Read "${labelFor(file.name)}" (${lines} lines). It reads like notes rather than a lyric sheet, so I left the Lyrics panel alone. Paste the parts you want me to use, or tell me what to make from it.`)
          }
        } catch {
          addBot(`I couldn't read "${file.name}". Try saving it as .txt, .docx or .pdf.`)
        }
        continue
      }
      addBot(`I can't use "${file.name}" yet. Attach audio (MP3, WAV, M4A…), video (MP4, MOV, WEBM) or a document (TXT, DOCX, PDF).`)
    }
  }, [route, singing])

  /** Links in a message: get their audio and ask what to do with it. */
  const attachLinks = useCallback(async (urls: string[]) => {
    const url = urls[0]
    const kind = linkKind(url)
    const pendingId = addBot(`🔗 Getting the audio from that ${LINK_NAMES[kind]} link…`, { pending: true })
    setBusy(true)
    try {
      const got = await fetchLinkAudio(url)
      resolveMessage(pendingId, `🎧 Got ${got.label}. What should I do with it? ${RIGHTS_NOTE}`)
      openAddAudio(undefined, got)
    } catch (reason) {
      resolveMessage(pendingId, reason instanceof Error ? reason.message : 'Couldn\'t get audio from that link.')
    } finally {
      setBusy(false)
    }
    if (urls.length > 1) addBot('I took the first link. Send the others one at a time.')
  }, [])

  /** `again`: the request was already said (answering "can I use the app?"), so it isn't shown twice. */
  const send = useCallback(async (raw: string, again = false) => {
    const text = raw.trim()
    if (!text || working) return
    setOpen(true)
    if (!again) {
      setDraft('')
      if (inputRef.current) inputRef.current.style.height = 'auto'
      addUser(text)
    }
    const production = parseProductionAsk(text)
    if (production) {
      addBot(route === 'studio' ? 'I’ll prepare a finished version from your takes and match the guide’s vocal effects.' : 'Opening Studio to prepare your vocal finish.')
      if (route !== 'studio') { dispatchStudio({ type: 'vocal', ask: production }); window.location.hash = hrefFor('studio'); return }
      if (!mayUseApp(text)) return
      await doVisibly([{ type: 'vocal', ask: production }])
      return
    }
    const links = findLinks(text)
    if (links.length) { await attachLinks(links); return }
    if (live !== 'live' && asksAboutAi(text)) { addBot(ABOUT_AI); return }
    if (wantsPilot(text) && !getPilot().running) {
      if (!mayUseApp(text)) return
      if (getHands() !== 'yes') { addBot('You chose “points only”, so I won’t drive the app. Tap “👉 Points only” in my header and I’ll ask you again.'); return }
    }
    if (startPilot(text)) return
    const vocalAsk = singing ? parseVocalAsk(text) : undefined
    if (vocalAsk) { if (vocalAsk.kind !== 'listen' && !mayUseApp(text)) return; await doVisibly([{ type: 'vocal', ask: vocalAsk }]); return }
    // Lyrics are written right here in the chat, on every page, and kept on the lyric sheet.
    if (isLyricAsk(text)) {
      setBusy(true)
      try { if (await handleLyricChat(text)) return } finally { setBusy(false) }
    }
    // Beatbox: start Fret's recorder for it; the take becomes the kit and the beat.
    if (/\bbeat ?box(ing)?\b/i.test(text) && !/^(how|what|why|can|does)\b|\?$/i.test(text.trim())) {
      addBot('👄 Recording. Beatbox a bar or two close to the mic ("b" kick, "k" snare, "ts" hats), then tap stop.')
      startFretRecording('beatbox')
      return
    }
    // Practice page: stems, speed, pitch, lyrics, vocal pitch guide, overdubs.
    const practice = route === 'practice' ? practiceCommand(text) : undefined
    if (practice) { practice.actions.forEach(dispatchPractice); addBot(`🎚️ ${practice.said}`); return }
    // One instrument's sound ("different drums", "deeper kick"): Create's brain does this itself.
    if (route !== 'create' && handleSoundChat(text)) return
    if (routeElsewhere(text, route)) return
    if (ADD_AUDIO.test(text.toLowerCase()) && !page) { addBot('🎧 Drop in or record the audio, then tell me what to do with it.'); openAddAudio(); return }
    if (page) { await page.handle(text); return }

    const status = getBeatStatus()
    const reply = respond(text, { route, beat: status, studio: getStudioStatus() })
    // The old beat maker's actions now mean the song on Create.
    if (reply.actions.length || reply.navigate === 'beats') {
      dispatchSongPrompt(text)
      addBot('🎛️ Taking that to Create, where your song lives.')
      window.location.hash = hrefFor('create')
      return
    }
    if (reply.unknown && live === 'live') {
      const pendingId = addBot('Thinking…', { pending: true })
      setBusy(true)
      try {
        const genre = getGenre(status.genreId)
        const answer = await askLive(historyForLive(), { page: route, genre: genre.name, bpm: status.bpm, key: `${NOTE_NAMES[status.root]} ${status.scale}`, playing: status.playing, on_screen: describeScreen(route).context })
        resolveMessage(pendingId, answer, { live: true })
        setFlash({ mood: 'ready', until: Date.now() + 2400 })
      } catch {
        resolveMessage(pendingId, reply.text)
        setFlash({ mood: 'confused', until: Date.now() + 3000 })
      } finally {
        setBusy(false)
      }
      return
    }
    if (reply.navigate === 'instruments') { const tab = instrumentTabFor(text); if (tab) openInstrument(tab) }
    if (reply.navigate && reply.navigate !== route) window.location.hash = hrefFor(reply.navigate === 'stems' ? 'player' : reply.navigate)
    if (reply.jam) dispatchJam(reply.jam)
    const studioActions = reply.studioActions ?? []
    if (studioActions.length && route === 'studio' && !mayUseApp(text)) return
    if (route === 'studio') void doVisibly(studioActions); else studioActions.forEach(dispatchStudio)
    for (const action of reply.playerActions ?? []) dispatchPlayer(action)
    for (const action of reply.liveActions ?? []) dispatchLive(action)
    for (const action of reply.workstationActions ?? []) dispatchWorkstation(action)
    if (reply.theme) applyThemeRequest(reply.theme)
    addBot(reply.text)
    setFlash({ mood: reply.mood, until: Date.now() + (reply.mood === 'confused' ? 3000 : 2400) })
  }, [attachLinks, live, page, route, singing, working])

  const sendRef = useRef(send)
  useEffect(() => { sendRef.current = send }, [send])
  useEffect(() => {
    const onAsk = (event: Event) => { const text = (event as CustomEvent<string>).detail; if (text) void sendRef.current(text) }
    window.addEventListener(ASK_FRET_EVENT, onAsk)
    return () => window.removeEventListener(ASK_FRET_EVENT, onAsk)
  }, [])

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation()
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(draft) }
    if (event.key === 'Escape') { setOpen(false); inputRef.current?.blur() }
  }

  const chips = page?.chips ?? (singing ? ['Listen to my take', 'Finish my vocal', 'Pick my best takes', 'Change this line', 'Sing this line again', 'Match the original singer', 'Clean up my vocals', 'Fix my timing', 'Tune my vocals', 'Less reverb', 'More grit', 'Turn me up', 'Undo'] : chipsFor(route, getBeatStatus())).map((label) => ({ label, onClick: undefined, accent: false }))
  const chipRow = (
    <div className="flex max-h-24 shrink-0 flex-wrap gap-1.5 overflow-y-auto border-t border-foreground/10 px-4 py-2.5">
      {chips.map((chip) => (
        <button key={chip.label} type="button" disabled={working} onClick={() => (chip.onClick ? chip.onClick() : void send(chip.label))}
          className={chip.accent
            ? 'rounded-full border border-secondary/60 px-3 py-1 text-xs font-bold text-secondary hover:bg-secondary hover:text-background disabled:opacity-40'
            : 'rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/75 hover:border-primary hover:bg-primary hover:text-background disabled:opacity-40'}>
          {chip.label}
        </button>
      ))}
    </div>
  )
  const composer = (withHead: boolean) => (
    <div
      onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault() }}
      onDrop={(event) => { if (!event.dataTransfer.files.length) return; event.preventDefault(); void attachFiles([...event.dataTransfer.files]) }}
      className={`flex items-end gap-2 border px-3 py-1.5 focus-within:border-primary ${withHead ? 'rounded-[28px] border-foreground/20 bg-surface/92 shadow-[0_14px_38px_rgba(0,0,0,0.5)] backdrop-blur-md' : 'm-3 mt-0 rounded-[24px] border-foreground/20 bg-background'}`}>
      {withHead && (
        <button type="button" onClick={() => setOpen((value) => !value)} aria-label={open ? `Hide ${ASSISTANT_NAME}` : `Talk to ${ASSISTANT_NAME}`} aria-expanded={open} className="relative -mt-3 shrink-0 drop-shadow-[0_6px_10px_rgba(0,0,0,0.5)]">
          <FretBot mood={mood} size={40} />
          {unread && !open && <span aria-label="New reply from Fret" className="absolute -right-0.5 top-0 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-surface" />}
        </button>
      )}
      <button type="button" onClick={() => fileInput.current?.click()} disabled={working} aria-label="Attach files" title="Attach music, video or a lyric sheet (or paste a link)" className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-base text-foreground/60 transition hover:bg-foreground/5 hover:text-foreground disabled:opacity-40">📎</button>
      {!singing && <MicButton disabled={working} route={route} />}
      <label className="sr-only" htmlFor={docked ? 'fret-docked-input' : 'fret-input'}>Message {ASSISTANT_NAME}</label>
      <textarea
        id={docked ? 'fret-docked-input' : 'fret-input'}
        ref={inputRef}
        rows={1}
        value={draft}
        placeholder={page?.placeholder ?? (singing ? studio.recording ? 'Listening…' : 'Ask Fret: "how did that sound?", "clean up my vocals", "less reverb"' : undefined) ?? `Ask ${ASSISTANT_NAME} anything: "make a punk song", "record my guitar"…`}
        onChange={(event) => { setDraft(event.target.value); event.target.style.height = 'auto'; event.target.style.height = `${Math.min(160, event.target.scrollHeight)}px` }}
        onKeyDown={onKeyDown}
        data-fret-busy={working ? 'true' : undefined}
        onKeyUp={(event) => event.stopPropagation()}
        onFocus={() => { if (messages.length === 0) setOpen(true) }}
        className="max-h-40 min-h-9 flex-1 resize-none bg-transparent py-2 text-base text-foreground placeholder:text-foreground/40 focus:outline-none sm:text-sm"
      />
      <input ref={fileInput} type="file" multiple hidden accept="audio/*,video/*,.zip,.txt,.md,.lrc,.rtf,.docx,.pdf,text/plain,application/pdf" data-testid="fret-attach" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; void attachFiles(files) }} />
      <button type="button" onClick={() => void send(draft)} disabled={!draft.trim() || working} aria-label="Send" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-base font-black text-background transition hover:bg-secondary disabled:opacity-40">↑</button>
      {withHead && !open && (
        <button type="button" onClick={() => setMinimized(true)} aria-label={`Minimize ${ASSISTANT_NAME} bar`} title="Tuck Fret into the corner" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs text-foreground/45 transition hover:bg-foreground/10 hover:text-foreground">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
        </button>
      )}
    </div>
  )
  const header = (
    <header className="flex items-center gap-3 border-b border-foreground/10 px-4 py-3">
      <FretBot mood={mood} size={docked ? 36 : 38} />
      <div className="min-w-0 flex-1">
        <p className="font-display text-sm font-black uppercase tracking-wider text-foreground">{ASSISTANT_NAME}</p>
        <p className="truncate text-[11px] text-foreground/50">{page?.subtitle ?? (live === 'live' ? 'Live AI on · understands anything you ask' : 'Built-in brain · follows set rules')}</p>
        <p data-testid="fret-sees" title="What Fret can see right now. “This line” and “here” mean this." className="truncate text-[11px] font-semibold text-foreground/70"><span aria-hidden>👁 </span>Sees: {screen.label}</p>
        <p data-testid="fret-chat-name" className="truncate text-[11px] text-foreground/50">Chat: {screen.chat}</p>
      </div>
      {handsNow && <button type="button" data-testid="fret-hands" onClick={() => { const next = handsNow === 'yes' ? 'show' : undefined; setHands(next); setHandsNow(next) }} title="Whether Fret presses buttons for you. Click to change." className="rounded-full px-3 py-1.5 text-[11px] font-bold text-foreground/55 hover:bg-foreground/5 hover:text-foreground">{handsNow === 'yes' ? '🖐 Uses the app' : '👉 Points only'}</button>}
      {here.length > 0 && <button type="button" onClick={clearMessages} className="rounded-full px-3 py-1.5 text-[11px] font-bold text-foreground/55 hover:bg-foreground/5 hover:text-foreground">New chat</button>}
      {<button type="button" aria-label="Collapse chat" onClick={() => setOpen(false)} className="grid h-8 w-8 place-items-center rounded-full text-foreground/60 hover:bg-foreground/5 hover:text-foreground">▾</button>}
    </header>
  )
  const emptyHint = (earlier.length && !here.length ? (screen.scope === NO_SONG ? 'This chat is for before a song is open. Each song gets its own chat once you open it. ' : `This chat is just for ${screen.chat}. I can see your screen, so “this line” and “here” mean what you’re looking at. `) : '') + (page?.emptyHint ?? (singing ? 'I’m listening. Record a line and I’ll tell you about the level, noise, timing and pitch, then clean up what you want.' : GREETING))
  // What Fret just said about your voice, shown over the bar without covering the words.
  const latest = messages.at(-1)
  const peek = singing && !open && !studio.recording && !studio.playing && latest?.peek && latest.id > since.current && latest.id !== hidden ? latest : undefined

  const peekCard = peek && (
        <section aria-label="Fret on your take" role="status" className={`${seat ? '' : 'mb-3 '}rounded-[20px]${seat ? '' : ' sm:mb-[6.75rem]'} border border-foreground/15 bg-surface p-4 shadow-[0_24px_64px_rgba(0,0,0,0.6)]`}>
          <div className="flex items-start justify-between gap-3">
            <p className="text-base font-bold leading-6 text-foreground">{peek.text}</p>
            <button type="button" aria-label="Dismiss" onClick={() => setHidden(peek.id)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-foreground/60 hover:bg-foreground/10 hover:text-foreground">×</button>
          </div>
          {peek.list && peek.list.length > 0 && <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm leading-6 text-foreground/75 sm:grid-cols-2">{peek.list.map((item) => <li key={item}>{item}</li>)}</ul>}
          {!peek.done && peek.actions && peek.actions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {peek.actions.map((action, index) => <button key={action.label} type="button" onClick={() => runAction(peek.id, action, (text, again) => void sendRef.current(text, again))} className={index === 0 ? 'rounded-full bg-primary px-4 py-2 text-sm font-bold text-background hover:bg-secondary' : 'rounded-full border border-foreground/20 px-4 py-2 text-sm font-bold text-foreground/80 hover:border-primary hover:text-foreground'}>{action.label}</button>)}
            </div>
          )}
        </section>
  )

  // On a page with its own dock, Fret is a face at the end of it, and the chat opens above.
  if (seat) return (
    <>
      {createPortal(
        <button type="button" onClick={() => { setOpen((value) => !value); if (!open) requestAnimationFrame(() => inputRef.current?.focus()) }} aria-label={open ? `Hide ${ASSISTANT_NAME}` : `Talk to ${ASSISTANT_NAME}`} aria-expanded={open} title={`Ask ${ASSISTANT_NAME}`} className="grid h-12 w-12 place-items-center rounded-full bg-background hover:bg-foreground/10">
          <FretBot mood={mood} size={40} />
        </button>, seat)}
      {createPortal(
        <div className="chat-bar pointer-events-none fixed bottom-[calc(var(--dock-h,0px)+0.75rem)] right-3 z-50 w-[min(520px,calc(100vw-24px))] sm:right-6">
          {open ? (
            <section aria-label={`Chat with ${ASSISTANT_NAME}`} className="pointer-events-auto flex max-h-[min(60dvh,560px)] flex-col overflow-hidden rounded-[20px] border border-foreground/15 bg-surface shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
              {header}
              <AiNotice live={live} className="border-b border-amber-400/25 bg-amber-400/10 px-4 py-2" />
              <Messages messages={shownMessages} earlier={earlierRow} emptyHint={emptyHint} listRef={listRef} onAction={(id, action) => runAction(id, action, (text, again) => void sendRef.current(text, again))} />
              {page?.children}
              {chips.length > 0 && chipRow}
              {composer(false)}
            </section>
          ) : peekCard && <div className="pointer-events-auto">{peekCard}</div>}
        </div>, document.body)}
    </>
  )

  // A portal keeps the bar fixed to the window even inside a page that animates in (transform).
  if (minimized && !open) {
    return createPortal(
      <button
        type="button"
        onClick={() => { setMinimized(false); setOpen(true); setUnread(false) }}
        aria-label={`Open ${ASSISTANT_NAME}`}
        className="chat-bar fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-foreground/20 bg-surface/95 py-1.5 pl-2 pr-4 text-xs font-black uppercase tracking-wider text-foreground shadow-[0_12px_32px_rgba(0,0,0,0.5)] backdrop-blur-md transition hover:border-primary"
      >
        <span className="relative">
          <FretBot mood={mood} size={32} />
          {unread && <span aria-label="New reply from Fret" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-surface" />}
        </span>
        <span>Ask {ASSISTANT_NAME}</span>
      </button>,
      document.body,
    )
  }

  return createPortal(
    <div className="chat-bar fixed bottom-3 left-1/2 z-50 w-[min(680px,calc(100vw-24px))] -translate-x-1/2">
      {open && (
        <section aria-label={`Chat with ${ASSISTANT_NAME}`} className="mb-3 flex max-h-[min(56dvh,560px)] flex-col overflow-hidden rounded-[20px] border border-foreground/15 bg-surface shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
          {header}
          <AiNotice live={live} className="border-b border-amber-400/25 bg-amber-400/10 px-4 py-2" />
          <Messages messages={shownMessages} earlier={earlierRow} emptyHint={emptyHint} listRef={listRef} onAction={(id, action) => runAction(id, action, (text, again) => void sendRef.current(text, again))} />
          {page?.children}
          {chips.length > 0 && chipRow}
        </section>
      )}
      {peekCard}
      {composer(true)}
    </div>,
    document.body,
  )
}
