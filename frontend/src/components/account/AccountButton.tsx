import { useAccount } from '../../account/useAccount'
import { hrefFor, type Route } from '../../lib/route'

/** Sign in, or who you are and whether your songs are saved. Hidden until accounts are switched on. */
export function AccountButton({ route, block, onClick }: { route: Route; block?: boolean; onClick?: () => void }) {
  const { on, session, syncing, lastSync } = useAccount()
  if (!on) return null
  const name = session?.user.email?.split('@')[0]
  const dot = !session ? undefined : syncing ? 'bg-amber-400' : lastSync?.error ? 'bg-red-500' : 'bg-primary'
  const title = !session ? 'Sign in to keep your songs in your account' : syncing ? 'Saving to your account…' : lastSync?.error ?? `Signed in as ${session.user.email}. Your songs are saved to your account.`
  return (
    <a href={hrefFor('account')} title={title} aria-current={route === 'account' ? 'page' : undefined} onClick={onClick}
      className={block
        ? 'flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-black uppercase tracking-wider text-foreground hover:bg-foreground/5'
        : 'inline-flex min-h-10 max-w-40 items-center gap-2 whitespace-nowrap rounded-full border border-foreground/15 px-4 text-xs font-black uppercase tracking-wider text-foreground/85 hover:bg-foreground/5'}>
      {dot && <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />}
      <span className="truncate">{session ? name : 'Sign in'}</span>
    </a>
  )
}
