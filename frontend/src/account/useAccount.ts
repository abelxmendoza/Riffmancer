import { useEffect, useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { accountsOn, supabase } from './client'
import { forgetInAccount, syncAccount, type SyncResult } from './cloud'
import { folderAccess, foldersWork, forgetFolder, forgetInFolder, pickFolder, savedFolder, syncFolder } from './folder'
import { DELETED_EVENT, SAVED_SONGS_EVENT } from '../song/savedSongs'
import { SONG_SAVED_EVENT, SONGS_EVENT } from '../studio/storage'

export interface AccountSnapshot {
  on: boolean
  session?: Session
  /** Came back from a password reset link: show the new-password form. */
  recovering?: boolean
  syncing: boolean
  lastSync?: { at: number; result?: SyncResult; error?: string }
  /** Your songs folder on this computer. */
  folder: {
    works: boolean
    name?: string
    /** 'prompt': the browser wants a click before Riffmancer can use the folder again. */
    access?: PermissionState
    syncing: boolean
    last?: { at: number; result?: SyncResult; error?: string }
  }
}

/** One account state for the whole app, so the nav, the account page and the sync agree. */
let state: AccountSnapshot = { on: accountsOn(), syncing: false, folder: { works: foldersWork(), syncing: false } }
const setFolder = (change: Partial<AccountSnapshot['folder']>) => setState({ folder: { ...state.folder, ...change } })
let folderHandle: FileSystemDirectoryHandle | undefined
const listeners = new Set<() => void>()
const setState = (change: Partial<AccountSnapshot>) => { state = { ...state, ...change }; for (const listener of listeners) listener() }
let started = false

function start() {
  if (started) return
  started = true
  void savedFolder().then(async (handle) => {
    if (!handle) return
    folderHandle = handle
    const access = await folderAccess(handle).catch(() => 'prompt' as PermissionState)
    setFolder({ name: handle.name, access })
    if (access === 'granted') void syncFolderNow()
  })
  const db = supabase()
  if (!db) return
  void db.auth.getSession().then(({ data }) => setState({ session: data.session ?? undefined }))
  db.auth.onAuthStateChange((event, session) => {
    setState({ session: session ?? undefined, ...(session ? {} : { lastSync: undefined }) })
    // Back from an email link: tidy the address and show the account page.
    if (event === 'SIGNED_IN' && /[?&]code=/.test(window.location.search)) window.history.replaceState(null, '', `${window.location.pathname}#/account`)
    if (event === 'PASSWORD_RECOVERY') { setState({ recovering: true }); window.location.hash = '#/account' }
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

/** Copies songs between this browser and your songs folder now. */
export async function syncFolderNow(): Promise<void> {
  if (!folderHandle || state.folder.syncing || state.folder.access !== 'granted') return
  setFolder({ syncing: true })
  try {
    const result = await syncFolder(folderHandle)
    setFolder({ syncing: false, last: { at: Date.now(), result } })
  } catch (reason) {
    const lost = reason instanceof DOMException && (reason.name === 'NotAllowedError' || reason.name === 'SecurityError')
    setFolder({ syncing: false, ...(lost ? { access: 'prompt' as PermissionState } : {}), last: { at: Date.now(), error: lost ? 'Riffmancer needs your OK to use the folder again.' : reason instanceof Error ? reason.message : String(reason) } })
  }
}

export const folder = {
  /** Pick (or change) the folder. Needs a click. */
  choose: async () => {
    folderHandle = await pickFolder()
    setFolder({ name: folderHandle.name, access: 'granted', last: undefined })
    await syncFolderNow()
  },
  /** Let the site use the folder again after a restart. Needs a click. */
  reconnect: async () => {
    if (!folderHandle) return
    setFolder({ access: await folderAccess(folderHandle, true) })
    await syncFolderNow()
  },
  /** Stop saving to the folder. The files stay where they are. */
  stop: async () => {
    await forgetFolder()
    folderHandle = undefined
    setFolder({ name: undefined, access: undefined, last: undefined })
  },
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
  newPassword: async (password: string) => { fail((await need().auth.updateUser({ password })).error); setState({ recovering: false }) },
  signOut: async () => fail((await need().auth.signOut()).error),
}

/**
 * Runs once in the app shell: while you're signed in (or have a songs folder), your songs go there a few seconds
 * after you save them, every couple of minutes, and when you leave the page. Deleting a song deletes
 * it there too.
 */
export function useAccountSync() {
  const { session, folder: kept } = useAccount()
  const userId = session?.user.id
  const folderReady = kept.access === 'granted'
  useEffect(() => {
    if (!userId && !folderReady) return
    const all = () => { if (userId) void syncNow(); if (folderReady) void syncFolderNow() }
    all()
    let timer: number | undefined
    const soon = () => { window.clearTimeout(timer); timer = window.setTimeout(all, 4000) }
    const onDeleted = (event: Event) => {
      const detail = (event as CustomEvent<{ kind: 'song' | 'studio'; id: string }>).detail
      if (!detail) return
      if (userId) void forgetInAccount(supabase(), userId, detail.kind, detail.id).catch(() => undefined)
      if (folderReady && folderHandle) void forgetInFolder(folderHandle, detail.kind, detail.id).catch(() => undefined)
    }
    const onHide = () => { if (document.visibilityState === 'hidden') all() }
    const every = window.setInterval(all, 120_000)
    window.addEventListener(SAVED_SONGS_EVENT, soon)
    window.addEventListener(SONGS_EVENT, soon)
    window.addEventListener(SONG_SAVED_EVENT, soon)
    window.addEventListener(DELETED_EVENT, onDeleted)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(every)
      window.removeEventListener(SAVED_SONGS_EVENT, soon)
      window.removeEventListener(SONGS_EVENT, soon)
      window.removeEventListener(SONG_SAVED_EVENT, soon)
      window.removeEventListener(DELETED_EVENT, onDeleted)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [userId, folderReady])
}
