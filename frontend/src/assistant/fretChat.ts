import { useSyncExternalStore } from 'react'
import type { VocalAsk } from '../studio/vocalCheck'
import type { SongStory } from '../song/spec'
import type { StudioAction } from './bus'
import type { Hands } from './hands'

/**
 * One conversation with Fret for the whole app. Every page shows the same messages, so a chat
 * started on Create carries on in the Riff Lab or the Studio. Saved in the browser.
 */

/** A button under one of Fret's replies. Plain data, so it survives a reload. */
export type MessageAction =
  /** Put lines in a section of the lyric sheet (by section name, so it still works after edits). */
  | { kind: 'save'; label: string; section: string; text: string; replace?: boolean }
  /** Swap a line on the sheet for a rewrite. */
  | { kind: 'replaceLine'; label: string; from: string; to: string }
  /** Open every chorus with a phrase. */
  | { kind: 'hook'; label: string; phrase: string }
  | { kind: 'story'; label: string; story: SongStory }
  /** Go to the lyric sheet. */
  | { kind: 'sheet'; label: string }
  /** Send this text to Fret, as if typed. */
  | { kind: 'ask'; label: string; text: string }
  /** Use a recording from the record button for a job (purpose from components/audio/addAudioBus). */
  | { kind: 'audio'; label: string; purpose: string }
  /** Something to do with the voice just recorded in sing mode. */
  | { kind: 'vocal'; label: string; ask: VocalAsk }
  /** An attached recording is your own vocal: put it on the vocal track. */
  | { kind: 'myVocal'; label: string }
  /** Show every job for a recording (the Add audio dialog). */
  | { kind: 'audioMore'; label: string }
  /** The person's answer to "can I use the app for you?", then the request it was about, sent again. */
  | { kind: 'hands'; label: string; hands: Hands; text: string }
  /** Do the Studio actions Fret pointed at or described (only plain ones, so they survive a reload). */
  | { kind: 'studio'; label: string; actions: StudioAction[] }

export interface FretMessage {
  id: number
  from: 'user' | 'bot'
  text: string
  /** Answered by the live AI rather than the built-in brain. */
  live?: boolean
  /** "Thinking…" placeholder, replaced when the answer arrives. */
  pending?: boolean
  /** Bullet points under the message (what a clean-up changed, and so on). */
  list?: string[]
  /** Lines to show set apart, like lyrics Fret wrote. */
  lyrics?: string[]
  /** Buttons under the reply. */
  actions?: MessageAction[]
  /** Worth showing above the bar when the chat is closed, like what Fret thought of a take. */
  peek?: boolean
  /** Set once an action was used, so the buttons show what happened. */
  done?: string
  /** The chat this belongs to: a song's, or "no song yet" (see assistant/screen.ts). Other chats fold away. */
  scope?: string
}

const KEY = 'riffmancer.fret.messages'
const OLD_KEYS = ['riffmancer.create.messages', 'riffmancer.assistant.messages']
const KEEP = 60

function load(): FretMessage[] {
  try {
    const stored = window.localStorage.getItem(KEY) ?? OLD_KEYS.map((key) => window.localStorage.getItem(key)).find(Boolean) ?? '[]'
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) ? (parsed as FretMessage[]).filter((message) => message && typeof message.text === 'string' && !message.pending).slice(-KEEP) : []
  } catch {
    return []
  }
}

let messages: FretMessage[] = typeof window === 'undefined' ? [] : load()
let nextId = Date.now()
const listeners = new Set<() => void>()

function save() {
  try { window.localStorage.setItem(KEY, JSON.stringify(messages.filter((message) => !message.pending).slice(-KEEP))) } catch { /* storage blocked */ }
}

export function getMessages(): FretMessage[] {
  return messages
}

export function setMessages(update: FretMessage[] | ((current: FretMessage[]) => FretMessage[])) {
  messages = (typeof update === 'function' ? update(messages) : update).slice(-KEEP * 2)
  save()
  listeners.forEach((listener) => listener())
}

export function newMessageId(): number {
  nextId += 1
  return nextId
}

/** The chat on screen now (a song's, or "no song yet"). New messages are stamped with it. */
let activeScope = ''
export const getChatScope = () => activeScope
const NAMES_KEY = 'riffmancer.fret.chats'
/** Each chat's name, so earlier chats can say which song they were about. */
let chatNames: Record<string, string> = (() => {
  try { const parsed: unknown = JSON.parse(window.localStorage.getItem(NAMES_KEY) ?? '{}'); return parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {} } catch { return {} }
})()
export const chatName = (scope: string | undefined) => (scope && chatNames[scope]) || 'Older chat'
export function setChatScope(scope: string, name?: string) {
  if (name && chatNames[scope] !== name) {
    chatNames = { ...chatNames, [scope]: name }
    try { window.localStorage.setItem(NAMES_KEY, JSON.stringify(chatNames)) } catch { /* storage blocked */ }
  }
  if (scope === activeScope) return
  activeScope = scope
  listeners.forEach((listener) => listener())
}
/** Messages about what's on screen now, and the ones about other songs and pages. */
export function splitByScope(all: FretMessage[], scope: string = activeScope): { here: FretMessage[]; earlier: FretMessage[] } {
  const here: FretMessage[] = [], earlier: FretMessage[] = []
  for (const message of all) (message.scope === scope ? here : earlier).push(message)
  return { here, earlier }
}

export function addUser(text: string): FretMessage {
  const message: FretMessage = { id: newMessageId(), from: 'user', text, scope: activeScope }
  setMessages((current) => [...current, message])
  return message
}

export function addBot(text: string, extra: Partial<FretMessage> = {}): number {
  const id = newMessageId()
  setMessages((current) => [...current, { id, from: 'bot', text, scope: activeScope, ...extra }])
  return id
}

/** Replaces a message (usually a pending "Thinking…") with its final text. */
/** Marks a reply's buttons as used ("Saved to Verse 1"). */
export function markDone(id: number, done: string) {
  setMessages((current) => current.map((message) => (message.id === id ? { ...message, done } : message)))
}

export function resolveMessage(id: number, text: string, extra: Partial<FretMessage> = {}) {
  setMessages((current) => current.map((message) => (message.id === id ? { id, from: 'bot', text, scope: message.scope, ...extra } : message)))
}

/** "New chat": forgets what was said about the song or page on screen. Other songs' chats stay. */
export function clearMessages() {
  setMessages((current) => current.filter((message) => message.scope !== activeScope))
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useFretMessages(): FretMessage[] {
  return useSyncExternalStore(subscribe, getMessages, getMessages)
}

/** How much of the chat about this song the live AI gets. Older turns only muddle it. */
const LIVE_TURNS = 16

/** The conversation about what's on screen now, as role/text pairs, for the live AI. */
export function historyForLive(): { role: 'user' | 'assistant'; text: string }[] {
  return splitByScope(messages).here.filter((message) => !message.pending).slice(-LIVE_TURNS).map((message) => ({ role: message.from === 'user' ? 'user' : 'assistant', text: message.text }))
}
