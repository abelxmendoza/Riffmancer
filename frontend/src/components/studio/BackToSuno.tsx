import { useEffect, useRef } from 'react'
import { BACK_TO_SUNO, IF_REFUSED } from '../../studio/backToSuno'
import { SUNO_STUDIO_URL } from '../ui/SunoLinks'

/** What to do with the vocal that was just saved. Stays until it's closed, because the work is in another tab. */
export function BackToSuno({ file, onClosed }: { file?: string; onClosed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal?.() }, [])
  const close = () => dialog.current?.close()
  return (
    <dialog ref={dialog} aria-labelledby="back-to-suno" data-testid="back-to-suno" onClose={onClosed} onClick={(event) => { if (event.target === dialog.current) close() }}
      className="m-auto max-h-[90vh] w-[min(44rem,94vw)] overflow-y-auto rounded-3xl border border-foreground/15 bg-surface p-0 text-foreground backdrop:bg-black/70">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="back-to-suno" className="font-display text-2xl font-black uppercase">Put your vocal in Suno Studio</h2>
          <button type="button" onClick={close} className="shrink-0 rounded-full border border-foreground/20 px-4 py-2 text-sm font-bold text-foreground/80 hover:border-foreground/50 hover:text-foreground">Close</button>
        </div>
        <p className="mt-3 leading-7 text-foreground/75">{file ? <>Saved <strong className="break-words text-foreground">{file}</strong> to your downloads. </> : 'Export “My vocal” first. '}Your song and its stems are already in Suno, so that’s the only file to add.</p>
        <ol className="mt-5 list-decimal space-y-4 pl-5 leading-7 marker:font-bold marker:text-primary">
          {BACK_TO_SUNO.map((step) => <li key={step.do} className="pl-1 text-foreground">{step.do} <span className="text-foreground/65">{step.why}</span></li>)}
        </ol>
        <a href={SUNO_STUDIO_URL} target="_blank" rel="noreferrer" className="btn-primary mt-6 inline-block">Open Suno Studio<span className="sr-only"> (new tab)</span></a>
        <p className="mt-4 text-sm leading-6 text-foreground/65">Suno Studio needs Suno’s Premier plan. {IF_REFUSED}</p>
      </div>
    </dialog>
  )
}
