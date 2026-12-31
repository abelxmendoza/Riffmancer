import { useState } from 'react'
import { folder, syncFolderNow, useAccount } from '../../account/useAccount'

function when(at: number) {
  const seconds = Math.round((Date.now() - at) / 1000)
  return seconds < 60 ? 'just now' : seconds < 3600 ? `${Math.round(seconds / 60)} min ago` : new Date(at).toLocaleTimeString()
}

/** "Keep my songs in a folder on this computer": pick it once, reconnect after a restart, change or stop. */
export function FolderCard() {
  const { folder: kept } = useAccount()
  const [error, setError] = useState<string>()
  const act = (work: () => Promise<void>) => { setError(undefined); void work().catch((reason) => { if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(reason instanceof Error ? reason.message : String(reason)) }) }
  const pill = 'inline-flex min-h-10 items-center rounded-full border border-foreground/20 px-4 text-sm font-bold text-foreground/85 hover:border-primary hover:text-primary disabled:opacity-40'

  if (!kept.works) {
    return (
      <section aria-label="Songs folder" className="rounded-3xl border border-foreground/10 bg-surface p-5">
        <h2 className="text-lg font-black">Keep your songs on this computer</h2>
        <p className="mt-1 text-sm leading-6 text-foreground/65">Your songs are saved in this browser and come back when you open Riffmancer here. To also keep them in a folder on your computer, open Riffmancer in Chrome or Edge.</p>
      </section>
    )
  }
  const status = kept.syncing ? 'Saving to your folder…' : kept.last?.error ?? (kept.last ? `Up to date, ${when(kept.last.at)}${kept.last.result && (kept.last.result.sent || kept.last.result.received) ? ` (${kept.last.result.sent} saved, ${kept.last.result.received} brought in)` : ''}.` : undefined)
  return (
    <section aria-label="Songs folder" className="rounded-3xl border border-foreground/10 bg-surface p-5">
      <h2 className="text-lg font-black">{kept.name ? <>Your songs folder: <span className="text-primary">{kept.name}</span></> : 'Keep your songs in a folder on this computer'}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-foreground/65">
        {kept.name
          ? 'Every song, Studio song and recording is saved there as you work, and anything in the folder comes back when you open Riffmancer. Clearing the browser doesn’t touch it.'
          : 'Pick a folder once (Documents › Riffmancer works well). Your songs and recordings save there as you work and load from it every time you open Riffmancer on this computer, even after clearing the browser.'}
      </p>
      {kept.name && kept.access === 'prompt' && <p className="mt-2 text-sm font-semibold text-amber-300">Your browser wants your OK before Riffmancer opens the folder again.</p>}
      {status && kept.access === 'granted' && <p role="status" className={`mt-2 text-sm font-semibold ${kept.last?.error ? 'text-red-400' : 'text-foreground/75'}`}>{status}</p>}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-400">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {!kept.name && <button type="button" onClick={() => act(folder.choose)} className="btn-primary">Choose a folder</button>}
        {kept.name && kept.access === 'prompt' && <button type="button" onClick={() => act(folder.reconnect)} className="btn-primary">Open my songs folder</button>}
        {kept.name && kept.access === 'granted' && <button type="button" onClick={() => act(syncFolderNow)} disabled={kept.syncing} className={pill}>Save everything now</button>}
        {kept.name && <button type="button" onClick={() => act(folder.choose)} className={pill}>Use another folder</button>}
        {kept.name && <button type="button" onClick={() => act(folder.stop)} className="min-h-10 px-2 text-sm font-bold text-foreground/55 hover:text-foreground">Stop saving there</button>}
      </div>
    </section>
  )
}

/** In the top bar after a restart, when the browser wants a click before it opens your songs folder again. */
export function FolderNudge() {
  const { folder: kept } = useAccount()
  if (!kept.name || kept.access !== 'prompt') return null
  return (
    <button type="button" onClick={() => void folder.reconnect().catch(() => undefined)} title={`Let Riffmancer open your songs folder “${kept.name}” again`}
      className="hidden whitespace-nowrap rounded-full border border-amber-400/50 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20 sm:inline-flex">
      Open my songs folder
    </button>
  )
}
