import { useEffect, useRef } from 'react'
import { DAWS, onOpenDaws } from '../../lib/daws'

/** The DAWs as cards that open their own sites. `howTo` adds how to bring Riffmancer's files in. */
export function DawCards({ howTo = false }: { howTo?: boolean }) {
  return (
    <ul className={`grid gap-3 sm:grid-cols-2 ${howTo ? '' : 'xl:grid-cols-4'}`}>
      {DAWS.map((daw) => (
        <li key={daw.name}>
          <a href={daw.url} target="_blank" rel="noreferrer" className="group flex h-full gap-4 rounded-2xl border border-foreground/15 bg-background/50 p-4 hover:border-primary">
            <span aria-hidden className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl text-xl font-black ${daw.cost === 'Free' ? 'bg-primary text-background' : 'border-2 border-primary text-primary'}`}>{daw.short}</span>
            <span className="min-w-0">
              <span className="block text-lg font-black leading-6 text-foreground group-hover:text-primary">{daw.name}<span className="sr-only"> (opens its site in a new tab)</span></span>
              <span className="block text-sm leading-6 text-foreground/75"><b className="text-foreground">{daw.cost}</b> on {daw.runsOn}</span>
              <span className="block text-sm leading-6 text-foreground/75">{howTo ? daw.bringIn : daw.goodFor}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  )
}

/** The same guide over any page, opened from the export menus. */
export function DawDialog() {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => onOpenDaws(() => dialog.current?.showModal?.()), [])
  return (
    <dialog ref={dialog} aria-labelledby="daws-dialog-title" onClick={(event) => { if (event.target === dialog.current) dialog.current?.close() }}
      className="m-auto max-h-[88vh] w-[min(56rem,94vw)] overflow-y-auto rounded-3xl border border-foreground/15 bg-surface p-0 text-foreground backdrop:bg-black/70">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="daws-dialog-title" className="font-display text-2xl font-black uppercase">Finish it in a DAW</h2>
          <button type="button" onClick={() => dialog.current?.close()} className="min-h-11 rounded-full border border-foreground/20 px-5 text-sm font-bold hover:border-primary">Close</button>
        </div>
        <p className="mb-6 mt-2 max-w-2xl leading-7 text-foreground/75">Export your files first, then open them in one of these. Riffmancer’s files are plain WAV and MIDI, so any other DAW works too.</p>
        <DawCards howTo />
      </div>
    </dialog>
  )
}
