import { useCallback, useEffect, useRef, useState } from 'react'
import { notesToBassImport, stashPendingBassImport } from '../beatmaker/midiImport'
import { NOTE_NAMES } from '../beatmaker/theory'
import { getTranscription, startTranscription, transcriptionMidiUrl } from '../services/api'
import type { StemName, TranscriptionJob } from '../types'

const TRANSCRIBABLE: { stem: StemName; label: string }[] = [
  { stem: 'bass', label: 'Bass' },
  { stem: 'vocals', label: 'Vocals' },
  { stem: 'other', label: 'Other' },
]

/**
 * Stem → MIDI via Basic Pitch on the local backend. Results are editable
 * estimates: download the .mid, or send the bassline into the Beat Maker as
 * an imported pattern (key/BPM are estimated and labeled as such).
 */
export function TranscriptionPanel({ projectId, projectTitle }: { projectId: string; projectTitle: string }) {
  const [jobs, setJobs] = useState<Partial<Record<StemName, TranscriptionJob | null>>>({})
  const [bpm, setBpm] = useState(120)
  const [error, setError] = useState<string>()
  const [sent, setSent] = useState<string>()
  const timers = useRef<number[]>([])

  const refresh = useCallback(async (stem: StemName) => {
    try {
      const job = await getTranscription(projectId, stem)
      setJobs((current) => ({ ...current, [stem]: job }))
      return job
    } catch {
      return null
    }
  }, [projectId])

  useEffect(() => {
    for (const { stem } of TRANSCRIBABLE) void refresh(stem)
    const pending = timers.current
    return () => { for (const timer of pending) window.clearInterval(timer) }
  }, [refresh])

  const poll = useCallback((stem: StemName) => {
    const timer = window.setInterval(async () => {
      const job = await refresh(stem)
      if (job && job.status !== 'queued' && job.status !== 'running') window.clearInterval(timer)
    }, 2000)
    timers.current.push(timer)
  }, [refresh])

  const start = async (stem: StemName) => {
    setError(undefined)
    setSent(undefined)
    try {
      const job = await startTranscription(projectId, stem)
      setJobs((current) => ({ ...current, [stem]: job }))
      poll(stem)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Transcription could not start.')
    }
  }

  const sendToBeatMaker = (job: TranscriptionJob) => {
    const imported = notesToBassImport(job.notes, bpm)
    if (!imported) {
      setError('No usable notes in this transcription yet.')
      return
    }
    stashPendingBassImport({ ...imported, bpm, sourceTitle: projectTitle, stem: job.stem })
    setSent(
      `Bassline ready: pattern ${imported.pattern} from bar ${imported.barIndex + 1}, estimated key ${NOTE_NAMES[imported.root]} minor ` +
      `(root confidence ${Math.round(imported.rootShare * 100)}%). Opening the Beat Maker…`,
    )
    window.setTimeout(() => { window.location.hash = '#/beats' }, 900)
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-foreground/10 bg-surface">
      <div className="border-b border-foreground/10 p-6 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Stems to MIDI</p>
        <h2 className="mt-2 text-2xl font-black text-foreground">Turn a stem into editable notes.</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/50">
          Basic Pitch transcribes a stem on your machine. It is an estimate with per-note confidence, not ground truth —
          download the MIDI and edit it, or send the bassline into the Beat Maker. Needs the optional backend extra:
          <code className="mx-1 rounded bg-background px-1.5 py-0.5 font-mono text-xs">pip install -e '.[transcription]'</code>
        </p>
        <label className="mt-4 flex max-w-xs items-center gap-3 text-sm font-bold text-foreground/60">
          Song tempo (BPM, you set it)
          <input
            type="number" min={40} max={240} value={bpm}
            onChange={(event) => setBpm(Math.max(40, Math.min(240, Number(event.target.value) || 120)))}
            className="w-24 rounded-xl border border-foreground/15 bg-background px-3 py-2 text-foreground"
          />
        </label>
        {error && <p role="alert" className="mt-4 rounded-2xl border border-red-400/20 bg-red-400/10 px-5 py-4 text-sm text-red-200">{error}</p>}
        {sent && <p className="mt-4 rounded-2xl border border-primary/30 bg-primary/10 px-5 py-4 text-sm text-foreground/85">{sent}</p>}
      </div>
      <div className="space-y-3 p-6 sm:p-8">
        {TRANSCRIBABLE.map(({ stem, label }) => {
          const job = jobs[stem]
          const active = job?.status === 'queued' || job?.status === 'running'
          const failed = job?.status === 'failed' || job?.status === 'interrupted'
          return (
            <div key={stem} className="rounded-2xl border border-foreground/5 bg-background/70 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-bold text-foreground">{label} → MIDI</p>
                {job?.status === 'completed' && <span className="text-xs font-bold text-primary">{job.note_count ?? job.notes.length} notes</span>}
                <div className="ml-auto flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={active}
                    onClick={() => void start(stem)}
                    className="rounded-full bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-background transition hover:bg-secondary disabled:cursor-wait disabled:opacity-50"
                  >
                    {active ? 'Transcribing…' : job?.status === 'completed' ? 'Transcribe again' : 'Transcribe'}
                  </button>
                  {job?.status === 'completed' && (
                    <>
                      <a href={transcriptionMidiUrl(projectId, stem)} download className="rounded-full border border-foreground/20 px-4 py-2 text-xs font-black uppercase tracking-wider text-foreground/70 hover:text-foreground">
                        Download .mid
                      </a>
                      {stem === 'bass' && (
                        <button
                          type="button"
                          onClick={() => sendToBeatMaker(job)}
                          className="rounded-full border border-primary/50 px-4 py-2 text-xs font-black uppercase tracking-wider text-primary hover:bg-primary/10"
                        >
                          Send to Beat Maker
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
              {active && <p className="mt-2 text-sm text-foreground/60">{job.stage}</p>}
              {failed && <p role="alert" className="mt-2 text-sm text-red-200">{job.error_message}</p>}
              {job?.status === 'completed' && <p className="mt-2 text-xs text-foreground/45">{job.stage}. Timing and confidence are preserved in the note data.</p>}
            </div>
          )
        })}
      </div>
    </section>
  )
}
