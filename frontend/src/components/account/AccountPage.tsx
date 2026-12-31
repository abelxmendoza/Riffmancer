import { useState, type FormEvent } from 'react'
import { account, syncNow, useAccount } from '../../account/useAccount'
import { hrefFor } from '../../lib/route'

const field = 'mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary'
const label = 'block text-xs font-bold uppercase tracking-wider text-foreground/60'

function when(at: number) {
  const seconds = Math.round((Date.now() - at) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  return minutes < 60 ? `${minutes} min ago` : new Date(at).toLocaleString()
}

/** Sign up, sign in, and see your work being kept in your account. */
export function AccountPage() {
  const { on, session, syncing, lastSync } = useAccount()
  const [mode, setMode] = useState<'in' | 'up' | 'link' | 'forgot'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const recovering = /type=recovery/.test(window.location.hash + window.location.search)
  const [fresh, setFresh] = useState('')

  if (!on) {
    return (
      <section className="mx-auto max-w-xl py-10">
        <h1 className="font-display text-3xl font-black">Your account</h1>
        <p className="mt-3 text-foreground/70">Accounts aren’t switched on for this site yet. Your work is still saved in this browser: find it in the <a className="font-bold text-primary underline" href={hrefFor('library')}>Library</a>.</p>
      </section>
    )
  }

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true)
    setError(undefined)
    setNotice(undefined)
    try {
      const message = await work()
      if (message) setNotice(message)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  if (session) {
    const result = lastSync?.result
    return (
      <section className="mx-auto max-w-xl py-10">
        <h1 className="font-display text-3xl font-black">Your account</h1>
        <p className="mt-2 text-foreground/70">Signed in as <strong className="text-foreground">{session.user.email}</strong>.</p>
        <div className="mt-6 rounded-3xl bg-foreground/[0.04] p-5">
          <h2 className="font-bold">Your songs are kept in your account</h2>
          <p className="mt-1 text-sm leading-6 text-foreground/65">Songs you save on Create and songs in the Studio, with your recordings, go to your account a few seconds after you save. Sign in on another computer or phone and they’re there.</p>
          <p role="status" className={`mt-3 text-sm font-semibold ${lastSync?.error ? 'text-red-400' : 'text-foreground/75'}`}>
            {syncing ? 'Saving to your account…' : lastSync?.error ? lastSync.error : lastSync ? `Up to date, ${when(lastSync.at)}${result && (result.sent || result.received) ? ` (${result.sent} sent, ${result.received} brought here)` : ''}.` : 'Checking your account…'}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => void syncNow()} disabled={syncing} className="btn-primary disabled:opacity-50">Save everything now</button>
            <a href={hrefFor('library')} className="rounded-full border border-foreground/15 px-4 py-2 text-sm font-bold text-foreground/80 hover:bg-foreground/5">Open the Library</a>
          </div>
        </div>
        {recovering && (
          <form className="mt-6 rounded-3xl bg-foreground/[0.04] p-5" onSubmit={(event) => { event.preventDefault(); void run(async () => { await account.newPassword(fresh); setFresh(''); return 'Password changed.' }) }}>
            <label className={label}>New password<input type="password" autoComplete="new-password" minLength={8} required value={fresh} onChange={(event) => setFresh(event.target.value)} className={field} /></label>
            <button type="submit" disabled={busy} className="btn-primary mt-3 disabled:opacity-50">Set password</button>
          </form>
        )}
        {notice && <p role="status" className="mt-4 text-sm font-semibold text-primary">{notice}</p>}
        {error && <p role="alert" className="mt-4 text-sm font-semibold text-red-400">{error}</p>}
        <button type="button" onClick={() => void run(async () => { await syncNow(); await account.signOut() })} disabled={busy} className="mt-6 text-sm font-bold text-foreground/60 underline hover:text-foreground">Sign out</button>
        <p className="mt-2 text-xs text-foreground/50">Signing out keeps your songs in this browser too.</p>
      </section>
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => {
      if (mode === 'in') await account.signIn(email, password)
      else if (mode === 'up') return (await account.signUp(email, password)) === 'check-email' ? `Check ${email} for a link to confirm your account.` : undefined
      else if (mode === 'link') { await account.sendLink(email); return `Check ${email} for your sign-in link.` }
      else { await account.resetPassword(email); return `Check ${email} for a link to set a new password.` }
    })
  }
  const tab = (id: typeof mode, text: string) => (
    <button type="button" role="tab" aria-selected={mode === id} onClick={() => { setMode(id); setError(undefined); setNotice(undefined) }} className={`rounded-full px-4 py-2 text-sm font-bold ${mode === id ? 'bg-primary text-background' : 'text-foreground/70 hover:bg-foreground/5'}`}>{text}</button>
  )
  return (
    <section className="mx-auto max-w-md py-10">
      <h1 className="font-display text-3xl font-black">{mode === 'up' ? 'Make an account' : 'Sign in'}</h1>
      <p className="mt-2 text-foreground/70">Keep your songs and recordings in your account, and pick up where you left off on any device.</p>
      <div role="tablist" className="mt-6 inline-flex rounded-full border border-foreground/10 bg-surface p-1">
        {tab('in', 'Sign in')}{tab('up', 'New account')}
      </div>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <label className={label}>Email<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={field} /></label>
        {(mode === 'in' || mode === 'up') && (
          <label className={label}>Password<input type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} minLength={mode === 'up' ? 8 : undefined} required value={password} onChange={(event) => setPassword(event.target.value)} className={field} />{mode === 'up' && <span className="mt-1 block normal-case tracking-normal text-foreground/50">At least 8 characters.</span>}</label>
        )}
        <button type="submit" disabled={busy} className="btn-primary w-full disabled:opacity-50">
          {busy ? 'One moment…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Make my account' : mode === 'link' ? 'Email me a sign-in link' : 'Email me a reset link'}
        </button>
      </form>
      {notice && <p role="status" className="mt-4 text-sm font-semibold text-primary">{notice}</p>}
      {error && <p role="alert" className="mt-4 text-sm font-semibold text-red-400">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {mode !== 'link' && <button type="button" onClick={() => setMode('link')} className="font-bold text-foreground/65 underline hover:text-foreground">Sign in with an email link instead</button>}
        {mode !== 'forgot' && <button type="button" onClick={() => setMode('forgot')} className="font-bold text-foreground/65 underline hover:text-foreground">Forgot your password?</button>}
      </div>
      <p className="mt-6 text-xs leading-5 text-foreground/50">Your songs and recordings are private to your account. Without an account, everything stays in this browser.</p>
    </section>
  )
}
