import { useEffect, useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { accountsOn, supabase } from './client'
import { forgetInAccount, syncAccount, type SyncResult } from './cloud'
import { DELETED_EVENT, SAVED_SONGS_EVENT } from '../song/savedSongs'
import { SONGS_EVENT } from '../studio/storage'

export interface AccountSnapshot {
  on: boolean
  session?: Session
  syncing: boolean
  lastSync?: { at: number; result?: SyncResult; error?: string }
}

/** One account state for the whole app, so the nav, the account page and the sync agree. */
let state: AccountSnapshot = { on: accountsOn(), syncing: false }
const listeners = new Set<() => void>()
const setState = (change: Partial<AccountSnapshot>) => { state = { ...state, ...change }; for (const listener of listeners) listener() }
let started = false

function start() {
  const db = supabase()
  if (!db || started) return
  started = true
  void db.auth.getSession().then(({ data }) => setState({ session: data.session ?? undefined }))
  db.auth.onAuthStateChange((event, session) => {
    setState({ session: session ?? undefined, ...(session ? {} : { lastSync: undefined }) })
    // Back from an email link: tidy the address and show the account page.
    if (event === 'SIGNED_IN' && /[?&]code=/.test(window.location.search)) window.history.replaceState(null, '', `${window.location.pathname}#/account`)
    if (event === 'PASSWORD_RECOVERY') window.location.hash = '#/account'
  })
}

const subscribe = (listener: () => void) => { start(); listeners.add(listener); return () => { listeners.delete(listener) } }

export function useAccount(): AccountSnapshot {
  return useSyncExternalStore(subscribe, () => state, () => state)
}

/** Sends and fetches your songs now. */
export async function syncNow(): Promise<void> {
  const db = supabase()
  const userId = state.session?.user.id
  if (!db || !userId || state.syncing) return
  setState({ syncing: true })
  try {
    const result = await syncAccount(db, userId)
    setState({ syncing: false, lastSync: { at: Date.now(), result } })
  } catch (reason) {
    setState({ syncing: false, lastSync: { at: Date.now(), error: reason instanceof Error ? reason.message : String(reason) } })
  }
}

/** Where a confirmation or sign-in link brings you back to. */
const returnTo = () => `${window.location.origin}/`
const need = () => { const db = supabase(); if (!db) throw new Error('Accounts aren’t switched on for this site yet.'); return db }
const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message) }

export const account = {
  signIn: async (email: string, password: string) => fail((await need().auth.signInWithPassword({ email, password })).error),
  /** Signed in straight away, or waiting for you to confirm your email. */
  signUp: async (email: string, password: string): Promise<'signed-in' | 'check-email'> => {
    const { data, error } = await need().auth.signUp({ email, password, options: { emailRedirectTo: returnTo() } })
    fail(error)
    return data.session ? 'signed-in' : 'check-email'
  },
  sendLink: async (email: string) => fail((await need().auth.signInWithOtp({ email, options: { emailRedirectTo: returnTo() } })).error),
  resetPassword: async (email: string) => fail((await need().auth.resetPasswordForEmail(email, { redirectTo: returnTo() })).error),
  newPassword: async (password: string) => fail((await need().auth.updateUser({ password })).error),
  signOut: async () => fail((await need().auth.signOut()).error),
}

/**
 * Runs once in the app shell: while you're signed in, your songs go to your account a few seconds
 * after you save them, every couple of minutes, and when you leave the page. Deleting a song deletes
 * it from your account too.
 */
export function useAccountSync() {
  const { session } = useAccount()
  const userId = session?.user.id
  useEffect(() => {
    if (!userId) return
    void syncNow()
    let timer: number | undefined
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(() => void syncNow(), 4000) }
    const onDeleted = (event: Event) => {
      const db = supabase()
      const detail = (event as CustomEvent<{ kind: 'song' | 'studio'; id: string }>).detail
      if (db && detail) void forgetInAccount(db, userId, detail.kind, detail.id).catch(() => undefined)
    }
    const onHide = () => { if (document.visibilityState === 'hidden') void syncNow() }
    const every = window.setInterval(() => void syncNow(), 120_000)
    window.addEventListener(SAVED_SONGS_EVENT, soon)
    window.addEventListener(SONGS_EVENT, soon)
    window.addEventListener(DELETED_EVENT, onDeleted)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(every)
      window.removeEventListener(SAVED_SONGS_EVENT, soon)
      window.removeEventListener(SONGS_EVENT, soon)
      window.removeEventListener(DELETED_EVENT, onDeleted)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [userId])
}
