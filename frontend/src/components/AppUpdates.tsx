import { useCallback, useEffect, useRef, useState } from 'react'
import { parseBuildInfo, prepareForUpdate, updateAvailable, updateLocation, type BuildInfo } from '../lib/appUpdates'

declare const __RIFFMANCER_BUILD_ID__: string
const runningId = typeof __RIFFMANCER_BUILD_ID__ === 'string' ? __RIFFMANCER_BUILD_ID__ : ''
type Status = 'checking' | 'current' | 'available' | 'offline' | 'development'

export function AppUpdates() {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status>(import.meta.env.DEV || !runningId ? 'development' : 'checking')
  const [latest, setLatest] = useState<BuildInfo>()
  const [applying, setApplying] = useState(false)
  const [problem, setProblem] = useState<string>()
  const dialog = useRef<HTMLDialogElement>(null)
  const checking = useRef(false)
  const check = useCallback(async () => {
    if (import.meta.env.DEV || !runningId) { setStatus('development'); return }
    if (checking.current) return
    checking.current = true
    setStatus('checking')
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 8000)
    try {
      const url = new URL('riffmancer-version.json', new URL(import.meta.env.BASE_URL, window.location.origin))
      url.searchParams.set('check', String(Date.now()))
      const response = await fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      if (!response.ok) throw new Error('Update check failed')
      const info = parseBuildInfo(await response.json())
      if (!info) throw new Error('Invalid build information')
      setLatest(info)
      setStatus(updateAvailable(runningId, info) ? 'available' : 'current')
    } catch {
      setStatus('offline')
    } finally {
      window.clearTimeout(timeout)
      checking.current = false
    }
  }, [])
  useEffect(() => {
    void check()
    const timer = window.setInterval(() => { if (!document.hidden) void check() }, 5 * 60 * 1000)
    const resume = () => { if (!document.hidden) void check() }
    window.addEventListener('focus', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [check])
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])
  const apply = async () => {
    if (status !== 'available' || !latest || applying) return
    setProblem(undefined)
    setApplying(true)
    try {
      await prepareForUpdate()
      window.location.replace(updateLocation(window.location.href, latest.buildId))
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : 'Could not save your work. Update paused.')
      setApplying(false)
    }
  }
  return (
    <>
      <button type="button" onClick={() => { setProblem(undefined); setOpen(true) }} aria-label="App updates"
        className="relative rounded-full border border-foreground/20 px-3 py-1.5 text-xs font-bold text-foreground/75 hover:text-foreground">
        Updates {status === 'available' && <span aria-label="Update available" className="ml-1 inline-block h-2 w-2 rounded-full bg-primary" />}
      </button>
      <dialog ref={dialog} onClose={() => setOpen(false)} className="m-auto w-[min(90vw,28rem)] rounded-3xl border border-foreground/20 bg-surface p-6 text-foreground shadow-xl backdrop:bg-black/60">
        <h2 className="text-xl font-black">Riffmancer updates</h2>
        <p role="status" className="mt-3 text-sm leading-6 text-foreground/75">
          {status === 'checking' ? 'Checking for updates…' : status === 'current' ? 'You’re on the latest build.' : status === 'available' ? 'A newer build is ready. Save and reload when you’re ready.' : status === 'development' ? 'Update checks are disabled in the development server.' : 'Couldn’t check for updates. Check your connection and try again.'}
        </p>
        {latest && status === 'available' && <p className="mt-2 text-xs text-foreground/60">Build {latest.revision} · {new Date(latest.builtAt).toLocaleString()}</p>}
        {status === 'available' && <p className="mt-2 text-xs text-foreground/65">The open Studio session will be saved first. Finish any other unsaved edits before reloading.</p>}
        {problem && <p role="alert" className="mt-3 text-sm text-red-400">{problem}</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          {status === 'available' && <button type="button" disabled={applying} onClick={() => void apply()} className="btn-primary">{applying ? 'Saving…' : 'Save & reload'}</button>}
          <button type="button" disabled={status === 'checking' || applying} onClick={() => void check()} className="btn-outline">Check again</button>
          <button type="button" disabled={applying} onClick={() => setOpen(false)} className="btn-outline">Close</button>
        </div>
      </dialog>
    </>
  )
}
