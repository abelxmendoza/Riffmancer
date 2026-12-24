import { SUNO_URL } from '../ui/SunoLinks'
import { useEffect, useRef, useState } from 'react'
import { decodeAudioBlobToMono } from '../../audio/decodeBlob'
import { lyricLines, timeLyrics } from '../../practice/lyricTiming'
import { getLyrics, saveLyrics, stemAudioUrl } from '../../services/api'
import type { Project, SeparationJob } from '../../types'

interface SingOverGuideProps {
  project?: Project
  /** null: never split. undefined: still checking. */
  separationJob: SeparationJob | null | undefined
  uploading?: boolean
  onImport: (file: File) => void
  onSplit: () => void
  onMuteVocals: () => void
  onHearLyrics: () => void
  onLyricsSaved: () => void
  onRecord: () => void
  /** Bumps when lyrics change somewhere else on the page. */
  lyricsVersion?: number
}

const AUTO_KEY = 'riffmancer.singOver.auto'
const loadAuto = () => {
  try { return window.localStorage.getItem(AUTO_KEY) !== 'no' } catch { return true }
}

type StepState = 'done' | 'now' | 'busy' | 'later' | 'problem'

/**
 * Sing over a song (made for Suno songs, works with any): import it, split the singer out, get the
 * words up as karaoke, and record your own vocal over the instrumental. With "Do the steps for me"
 * on, each step starts as soon as the one before it is done.
 */
export function SingOverGuide({ project, separationJob, uploading = false, onImport, onSplit, onMuteVocals, onHearLyrics, onLyricsSaved, onRecord, lyricsVersion = 0 }: SingOverGuideProps) {
  const [auto, setAuto] = useState(loadAuto)
  const [lineCount, setLineCount] = useState(0)
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const [timing, setTiming] = useState(false)
  const [error, setError] = useState<string>()
  const splitAsked = useRef<string | undefined>(undefined)
  const muted = useRef<string | undefined>(undefined)

  const status = separationJob?.status
  const splitting = status === 'queued' || status === 'running'
  const split = status === 'completed'
  const failed = status === 'failed'

  // How many lyric lines the song has now.
  useEffect(() => {
    let cancelled = false
    setLineCount(0)
    if (!project) return
    getLyrics(project.id)
      .then((lyrics) => { if (!cancelled) setLineCount(lyrics?.lines.length ?? 0) })
      .catch(() => { if (!cancelled) setLineCount(0) })
    return () => { cancelled = true }
  }, [project?.id, lyricsVersion]) // eslint-disable-line react-hooks/exhaustive-deps

  // Do the steps for me: split as soon as a song is in, mute the singer as soon as it is split.
  useEffect(() => {
    if (!auto || !project || splitAsked.current === project.id) return
    if (separationJob === null) {
      splitAsked.current = project.id
      onSplit()
    }
  }, [auto, project?.id, separationJob]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!project || !split || muted.current === project.id) return
    if (auto) {
      muted.current = project.id
      onMuteVocals()
    }
  }, [auto, project?.id, split]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleAuto = () => setAuto((on) => {
    try { window.localStorage.setItem(AUTO_KEY, on ? 'no' : 'yes') } catch { /* private mode */ }
    return !on
  })

  const lineUp = async () => {
    if (!project) return
    const lines = lyricLines(pasted)
    if (!lines.length) { setError('Paste at least one line of words.'); return }
    setTiming(true)
    setError(undefined)
    try {
      // Time the words against the singer alone when the song is split, else against the whole song.
      const url = split ? stemAudioUrl(project.id, 'vocals') : `/api/projects/${project.id}/audio`
      const response = await fetch(url)
      if (!response.ok) throw new Error('Could not read the song to line up the words.')
      const { samples, sampleRate } = await decodeAudioBlobToMono(await response.blob())
      const timed = timeLyrics(pasted, samples, sampleRate)
      const saved = await saveLyrics(project.id, timed.map((line, index) => ({
        id: `pasted-${index + 1}`,
        start_seconds: line.start,
        end_seconds: line.end,
        text: line.text,
        confidence: 0.5,
        edited: false,
        words: [],
      })))
      setLineCount(saved.lines.length)
      setPasting(false)
      setPasted('')
      onLyricsSaved()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not line up the words.')
    } finally {
      setTiming(false)
    }
  }

  const steps: { title: string; detail: string; state: StepState }[] = [
    { title: 'Bring the song in', detail: project ? `"${project.title}" is in.` : 'Download your Suno song (vocals and all) and import it.', state: project ? 'done' : uploading ? 'busy' : 'now' },
    {
      title: 'Take the singer out',
      detail: split ? 'Split. The original vocal is muted, so you hear only the band.' : splitting ? `${separationJob?.stage || 'Splitting'}${separationJob?.progress != null ? ` · ${Math.round(separationJob.progress * 100)}%` : ''}. This takes a few minutes.` : failed ? separationJob?.error_message || 'Splitting failed.' : 'Splits the vocal from the band on your computer.',
      state: split ? 'done' : splitting ? 'busy' : failed ? 'problem' : project ? 'now' : 'later',
    },
    { title: 'Get the words up', detail: lineCount ? `${lineCount} lines ready. They light up as the song plays.` : 'Paste the lyrics from Suno and they get lined up with the singing.', state: lineCount ? 'done' : project ? 'now' : 'later' },
    { title: 'Sing it', detail: 'Headphones on, hit record, and sing over the band. Then tap "How did I do?" on your take.', state: project && split ? 'now' : 'later' },
  ]

  return (
    <section aria-label="Sing over a song" className="rounded-3xl border border-primary/25 bg-primary/[0.04] p-5 sm:p-6" data-testid="sing-over-guide">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-primary">Sing over a song</p>
          <h2 className="mt-1 text-xl font-black text-foreground">Swap the AI singer for your own voice</h2>
          <p className="mt-1 text-sm leading-6 text-foreground/60">Make a song with vocals in Suno, bring it here, and sing your own take over the band with the words in front of you.</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <a href={SUNO_URL} target="_blank" rel="noreferrer" className="rounded-full border border-foreground/15 px-4 py-2 text-xs font-black text-foreground/80 hover:border-primary hover:text-foreground">Make a song in Suno ↗</a>
          <label className="flex items-center gap-2 text-[11px] font-bold text-foreground/60">
            <input type="checkbox" checked={auto} onChange={toggleAuto} className="accent-[var(--color-primary)]" />
            Do the steps for me
          </label>
        </div>
      </div>

      <ol className="mt-5 grid gap-3 md:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.title} data-state={step.state} aria-current={step.state === 'now' ? 'step' : undefined} className={`rounded-2xl border p-3 ${step.state === 'done' ? 'border-primary/40 bg-primary/5' : step.state === 'problem' ? 'border-red-400/40 bg-red-500/5' : step.state === 'later' ? 'border-foreground/10 bg-background/40 opacity-60' : 'border-foreground/15 bg-background/60'}`}>
            <p className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-primary">
              <span aria-hidden="true" className={`grid h-5 w-5 place-items-center rounded-full text-[10px] ${step.state === 'done' ? 'bg-primary text-background' : 'border border-primary/50'}`}>{step.state === 'done' ? '✓' : index + 1}</span>
              {step.title}
            </p>
            <p className="mt-1.5 text-xs leading-5 text-foreground/65">{step.detail}</p>

            {index === 0 && (
              <label className="mt-2 inline-flex cursor-pointer rounded-full bg-primary px-3 py-1.5 text-[11px] font-black text-background hover:bg-secondary">
                {uploading ? 'Bringing it in…' : project ? 'Use another song' : 'Import the song'}
                <input type="file" className="sr-only" disabled={uploading} accept="audio/*,.mp4,.mov" onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.target.value = '' }} />
              </label>
            )}
            {index === 1 && project && !split && !splitting && (
              <button type="button" onClick={onSplit} className="mt-2 rounded-full border border-primary/50 px-3 py-1.5 text-[11px] font-black text-primary hover:bg-primary hover:text-background">{failed ? 'Try again' : 'Split it'}</button>
            )}
            {index === 1 && split && (
              <button type="button" onClick={onMuteVocals} className="mt-2 rounded-full border border-foreground/15 px-3 py-1.5 text-[11px] font-bold text-foreground/70 hover:text-foreground">Mute the singer again</button>
            )}
            {index === 2 && project && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setPasting((open) => !open)} aria-expanded={pasting} className="rounded-full border border-primary/50 px-3 py-1.5 text-[11px] font-black text-primary hover:bg-primary hover:text-background">{lineCount ? 'Paste new words' : 'Paste the words'}</button>
                <button type="button" onClick={onHearLyrics} title="Needs faster-whisper installed with the local server" className="rounded-full border border-foreground/15 px-3 py-1.5 text-[11px] font-bold text-foreground/65 hover:text-foreground">Hear them out</button>
              </div>
            )}
            {index === 3 && (
              <button type="button" disabled={!project || !split} onClick={onRecord} className="mt-2 rounded-full bg-red-500 px-3 py-1.5 text-[11px] font-black text-white hover:bg-red-400 disabled:opacity-40">● Record my vocal</button>
            )}
          </li>
        ))}
      </ol>

      {pasting && project && (
        <div className="mt-4 rounded-2xl border border-foreground/10 bg-background/60 p-3">
          <label className="block text-xs font-bold text-foreground/70" htmlFor="sing-over-words">Paste the lyrics (from Suno or anywhere). Tags like [Verse] are skipped.</label>
          <textarea id="sing-over-words" value={pasted} onChange={(event) => setPasted(event.target.value)} rows={6} placeholder={'[Verse]\nFirst line you sing\nSecond line…'} className="mt-2 w-full rounded-xl border border-foreground/10 bg-surface p-3 text-sm text-foreground" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" disabled={timing || !pasted.trim()} onClick={() => void lineUp()} className="btn-primary disabled:opacity-50">{timing ? 'Lining them up…' : `Line up ${lyricLines(pasted).length || ''} lines`.replace('  ', ' ')}</button>
            <p className="text-[11px] text-foreground/50">{split ? 'Lined up against the singer alone.' : 'Split the song first for better timing.'} Each line gets one sung phrase, in order. Fix any line in the lyrics below.</p>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-xs text-red-300">{error}</p>}
      <p className="mt-3 text-[11px] text-foreground/40">Only use songs you have the rights to. Splitting and timing happen on your computer; nothing is sent back to Suno.</p>
    </section>
  )
}
