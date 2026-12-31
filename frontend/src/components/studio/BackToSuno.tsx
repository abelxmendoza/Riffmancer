import { useEffect, useRef, useState } from 'react'
import { AS_ONE_SONG, BACK_TO_SUNO, IF_REFUSED } from '../../studio/backToSuno'
import { compareVersions, describeCheck, monoOf, type VersionCheck } from '../../studio/versionMatch'
import { decodeAudio } from '../../mix/run'
import { SUNO_STUDIO_URL } from '../ui/SunoLinks'

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** What to do with the vocal that was just saved. Stays until it's closed, because the work is in another tab. */
export function BackToSuno({ file, seconds, reference, onClosed }: {
  file?: string
  /** How long the song you sang over is. */
  seconds?: number
  /** The song you sang over, to check a stem from Suno against. */
  reference?: () => AudioBuffer | undefined
  onClosed: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [check, setCheck] = useState<{ name: string; result?: VersionCheck; working?: boolean; failed?: string }>()
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal?.() }, [])
  const close = () => dialog.current?.close()
  const checkFile = async (picked: File) => {
    const song = reference?.()
    if (!song) return setCheck({ name: picked.name, failed: 'Play the song once first, so Riffmancer has it to compare with.' })
    setCheck({ name: picked.name, working: true })
    try {
      const other = await decodeAudio(picked)
      setCheck({ name: picked.name, result: compareVersions(monoOf(song), song.sampleRate, monoOf(other), other.sampleRate) })
    } catch {
      setCheck({ name: picked.name, failed: 'Couldn’t read that file. Try a WAV or MP3 from Suno.' })
    }
  }
  return (
    <dialog ref={dialog} aria-labelledby="back-to-suno" data-testid="back-to-suno" onClose={onClosed} onClick={(event) => { if (event.target === dialog.current) close() }}
      className="m-auto max-h-[90vh] w-[min(44rem,94vw)] overflow-y-auto rounded-3xl border border-foreground/15 bg-surface p-0 text-foreground backdrop:bg-black/70">
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="back-to-suno" className="font-display text-2xl font-black uppercase">Put your vocal in Suno Studio</h2>
          <button type="button" onClick={close} className="shrink-0 rounded-full border border-foreground/20 px-4 py-2 text-sm font-bold text-foreground/80 hover:border-foreground/50 hover:text-foreground">Close</button>
        </div>
        <p className="mt-3 leading-7 text-foreground/75">{file ? <>Saved <strong className="break-words text-foreground">{file}</strong> to your downloads. </> : 'Export “My vocal” first. '}Your song and its stems are already in Suno, so that’s the only file to add.{seconds ? <> Your vocal is <strong className="text-foreground">{clock(seconds)}</strong> long.</> : null}</p>
        <ol className="mt-5 list-decimal space-y-4 pl-5 leading-7 marker:font-bold marker:text-primary">
          {BACK_TO_SUNO.map((step) => <li key={step.do} className="pl-1 text-foreground">{step.do} <span className="text-foreground/65">{step.why}</span></li>)}
        </ol>
        <a href={SUNO_STUDIO_URL} target="_blank" rel="noreferrer" className="btn-primary mt-6 inline-block">Open Suno Studio<span className="sr-only"> (new tab)</span></a>
        <section className="mt-6 rounded-2xl border border-foreground/15 p-4" aria-labelledby="check-version">
          <h3 id="check-version" className="font-bold">Check you have the right version</h3>
          <p className="mt-1 text-sm leading-6 text-foreground/70">Download the Drums stem (or the whole song) from the version you plan to use, and pick it here. Riffmancer checks that its beat lines up with the song you sang over.</p>
          <label className="mt-3 inline-block cursor-pointer rounded-full border border-foreground/25 px-4 py-2 text-sm font-bold hover:border-foreground/60 has-[:focus-visible]:outline has-[:focus-visible]:outline-2">
            Pick a file from Suno<input type="file" accept="audio/*" className="sr-only" data-testid="check-version-file" onChange={(event) => { const picked = event.target.files?.[0]; if (picked) void checkFile(picked); event.target.value = '' }} />
          </label>
          {check && (
            <p role="status" data-testid="version-verdict" className={`mt-3 text-sm leading-6 ${check.result ? (check.result.same ? 'text-emerald-300' : 'text-amber-300') : 'text-foreground/70'}`}>
              {check.working ? `Checking ${check.name}…` : check.failed ?? (check.result && `${check.name}: ${describeCheck(check.result)}`)}
            </p>
          )}
        </section>
        <p className="mt-4 text-sm leading-6 text-foreground/65">{AS_ONE_SONG}</p>
        <p className="mt-2 text-sm leading-6 text-foreground/65">Suno Studio needs Suno’s Premier plan. {IF_REFUSED}</p>
      </div>
    </dialog>
  )
}
