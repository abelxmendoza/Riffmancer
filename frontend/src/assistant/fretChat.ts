import { useSyncExternalStore } from 'react'
import type { VocalAsk } from '../studio/vocalCheck'
import type { SongStory } from '../song/spec'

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

export function addUser(text: string): FretMessage {
  const message: FretMessage = { id: newMessageId(), from: 'user', text }
  setMessages((current) => [...current, message])
  return message
}

export function addBot(text: string, extra: Partial<FretMessage> = {}): number {
  const id = newMessageId()
  setMessages((current) => [...current, { id, from: 'bot', text, ...extra }])
  return id
}

/** Replaces a message (usually a pending "Thinking…") with its final text. */
/** Marks a reply's buttons as used ("Saved to Verse 1"). */
export function markDone(id: number, done: string) {
  setMessages((current) => current.map((message) => (message.id === id ? { ...message, done } : message)))
}

export function resolveMessage(id: number, text: string, extra: Partial<FretMessage> = {}) {
  setMessages((current) => current.map((message) => (message.id === id ? { id, from: 'bot', text, ...extra } : message)))
}

export function clearMessages() {
  setMessages([])
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useFretMessages(): FretMessage[] {
  return useSyncExternalStore(subscribe, getMessages, getMessages)
}

/** The conversation as role/text pairs, for the live AI. */
export function historyForLive(): { role: 'user' | 'assistant'; text: string }[] {
  return messages.filter((message) => !message.pending).map((message) => ({ role: message.from === 'user' ? 'user' : 'assistant', text: message.text }))
}
