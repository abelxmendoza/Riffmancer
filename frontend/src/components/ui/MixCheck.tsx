import { useEffect, useRef, useState, type ReactNode } from 'react'
import { studioMessage, type Finding, type MixReport } from '../../mix/mixCheck'
import { decodeAudio, runMixCheck } from '../../mix/run'
import { gather, readOpenSong, tracksFrom } from '../../mix/tracks'
import { useCopy } from './AskAi'
import { SUNO_STUDIO_URL } from './SunoLinks'

const small = 'inline-flex min-h-11 items-center rounded-full border border-foreground/20 px-5 text-sm font-bold text-foreground/85 hover:border-primary hover:text-primary disabled:opacity-40'

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="text-lg font-black text-foreground">{children}</h3>
}

/** One thing to fix: whether to ask for it, why, and how to do it by hand. */
function FindingRow({ finding, on, onToggle }: { finding: Finding; on: boolean; onToggle: () => void }) {
  return (
    <li className="border-t border-foreground/12 py-4 first:border-t-0">
      <div className="flex gap-4">
        {finding.ask
          ? <input type="checkbox" checked={on} onChange={onToggle} aria-label={`Ask for this: ${finding.title}`} className="mt-1 h-6 w-6 shrink-0 accent-[var(--color-primary)]" />
          : <span aria-hidden className="mt-1 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-400 text-sm font-black text-black">!</span>}
        <div className="min-w-0">
          <p className="text-lg font-bold leading-6 text-foreground">{finding.title}{finding.level === 'try' && <span className="ml-2 text-sm font-semibold text-foreground/60">Optional</span>}</p>
          <p className="mt-1 leading-7 text-foreground/75">{finding.why}</p>
          <details className="mt-1 text-sm leading-6 text-foreground/75"><summary className="cursor-pointer font-bold text-primary">{finding.ask ? 'Do it by hand' : 'What to do'}</summary><p className="mt-1">{finding.byHand}</p></details>
        </div>
      </div>
    </li>
  )
}

/** Listens to a song's tracks, says what to fix, and writes the request for Suno Studio's chat. */
export default function MixCheck({ asked, onClosed }: { /** Changes each time someone opens it. */ asked: number; onClosed: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const run = useRef(0)
  const [step, setStep] = useState<string>()
  const [error, setError] = useState<string>()
  const [report, setReport] = useState<MixReport>()
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const [over, setOver] = useState(false)
  const { state, copy } = useCopy()
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal?.() }, [asked])
  useEffect(() => () => { run.current++ }, [])
  const song = readOpenSong()

  const check = async (files: File[]) => {
    const mine = ++run.current
    const now = () => run.current === mine
    setError(undefined); setReport(undefined); setStep('Opening the files')
    try {
      const found = await tracksFrom(files, decodeAudio)
      if (files.length && !found.length) throw new Error('No separate tracks in there. Add the stems, not the finished song.')
      const result = await runMixCheck(gather(found, readOpenSong()?.tracks()), (text) => { if (now()) setStep(text) })
      if (!now()) return
      setReport(result)
      setOff(new Set())
    } catch (reason) {
      if (now()) setError(reason instanceof Error ? reason.message : 'That didn’t work.')
    } finally { if (now()) setStep(undefined) }
  }

  const picked = report?.findings.filter((finding) => finding.ask && !off.has(finding.id)) ?? []
  const message = studioMessage(picked)
  const askable = report?.findings.some((finding) => finding.ask)

  return (
    <dialog ref={dialog} aria-labelledby="mix-title" onClose={() => { run.current++; onClosed() }} onClick={(event) => { if (event.target === dialog.current) dialog.current?.close() }}
      onDragOver={(event) => { event.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); event.stopPropagation(); setOver(false); const files = [...event.dataTransfer.files]; if (files.length && !step) void check(files) }}
      className={`m-auto max-h-[90vh] w-[min(52rem,94vw)] overflow-y-auto rounded-3xl border bg-surface p-0 text-foreground backdrop:bg-black/70 ${over ? 'border-primary' : 'border-foreground/15'}`}>
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h2 id="mix-title" className="font-display text-2xl font-black uppercase">Check my mix</h2>
          <button type="button" onClick={() => dialog.current?.close()} className={small}>Close</button>
        </div>
        <p className="mt-2 max-w-2xl leading-7 text-foreground/75">Riffmancer listens to every track, finds what’s in the way of the voice, and writes the message that gets it fixed in Suno Studio.</p>
        <input ref={picker} type="file" multiple accept=".zip,audio/*" className="hidden" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; if (files.length) void check(files) }} />

        {!report && !step && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap gap-3">
              {song && <button type="button" onClick={() => void check([])} className="btn-primary px-6 py-4">Check “{song.name}”</button>}
              <button type="button" onClick={() => picker.current?.click()} className={song ? `${small} px-6 py-4` : 'btn-primary px-6 py-4'}>{song ? 'Add its stems for a closer look' : 'Choose the stems'}</button>
            </div>
            <p className="max-w-2xl leading-7 text-foreground/70">{song ? (song.sung ? 'Your voice is compared with the original singer’s, over the same band.' : 'You haven’t recorded yet, so this checks the AI singer with the band.') : 'Use the stems zip from Suno, or Export, then Multitrack, in Suno Studio.'} You can drop files here too. Nothing is uploaded.</p>
          </div>
        )}
        {step && <p role="status" className="mt-6 rounded-2xl bg-primary/10 px-5 py-4 text-lg font-bold text-foreground">{step}…</p>}
        {error && <p role="alert" className="mt-6 rounded-2xl bg-red-500/12 px-5 py-4 leading-7 text-foreground">{error}</p>}

        {report && (
          <div className="mt-6" data-testid="mix-report">
            <p role="status" className="text-xl font-black text-foreground">{report.findings.length ? `${report.findings.length === 1 ? 'One thing' : `${report.findings.length} things`} to look at` : 'Nothing stands out. This mix is in good shape.'}</p>
            <p className="mt-1 text-sm leading-6 text-foreground/65">{report.tracks.length} tracks checked{report.comparedWith ? ', with your voice compared to the original singer' : ''}. These are measurements, not taste, so trust your ears.</p>
            {report.findings.length > 0 && <ul className="mt-3">{report.findings.map((finding) => <FindingRow key={finding.id} finding={finding} on={!off.has(finding.id)} onToggle={() => setOff((before) => { const next = new Set(before); if (!next.delete(finding.id)) next.add(finding.id); return next })} />)}</ul>}

            {askable && (
              <div className="mt-4 rounded-3xl bg-background/70 p-5 sm:p-6">
                <Heading>Get it fixed in Suno Studio</Heading>
                <ol className="mt-3 list-decimal space-y-2 pl-5 leading-7 text-foreground/80 marker:font-black marker:text-primary">
                  <li>Open the song in Studio with all its tracks, with your vocal in place of the AI singer. In Riffmancer, “Put it in Suno Studio” in the Export menu shows how.</li>
                  <li>Press Enter to open the chat, then paste this.</li>
                  <li>Listen. Press {navigator.platform?.startsWith('Mac') ? 'Cmd' : 'Ctrl'}+Z to undo anything you don’t like.</li>
                </ol>
                <textarea readOnly aria-label="Message for Suno Studio" value={message || 'Tick at least one thing above.'} rows={Math.min(14, 6 + picked.length * 2)} className="mt-4 w-full resize-y rounded-2xl border border-foreground/15 bg-surface p-4 leading-7 text-foreground" />
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button type="button" disabled={!message} onClick={() => void copy(message)} className="btn-primary px-6 py-3 disabled:opacity-40"><span aria-live="polite">{state ? (state.ok ? 'Copied' : 'Select it and copy') : 'Copy the message'}</span></button>
                  <a href={SUNO_STUDIO_URL} target="_blank" rel="noreferrer" className={small}>Open Suno Studio<span className="sr-only"> (new tab)</span></a>
                </div>
                <p className="mt-3 text-sm leading-6 text-foreground/65">Studio needs Suno’s Premier plan. In any other app, use “Do it by hand”.</p>
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => picker.current?.click()} className={small}>Check it again</button>
              <p className="min-w-0 flex-1 text-sm leading-6 text-foreground/65">After the fixes, choose Export, then Multitrack, in Studio and add the files here.</p>
            </div>
          </div>
        )}
      </div>
    </dialog>
  )
}
