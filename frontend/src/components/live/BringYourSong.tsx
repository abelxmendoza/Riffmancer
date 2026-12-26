import { useEffect, useRef, useState } from 'react'
import { ACCEPTED_FILES, importForLive, PLAYABLE_STEMS, type ImportApi, type ImportStage } from '../../live/importSong'
import type { SetlistEntry } from '../../live/setlist'
import { getSeparation, startSeparation, uploadProject, waitForAnalysis } from '../../services/api'
import type { StemName } from '../../types'

export const LIVE_IMPORT_API: ImportApi = {
  upload: uploadProject,
  start: startSeparation,
  status: getSeparation,
  analyze: async (projectId) => {
    const analysis = await waitForAnalysis(projectId)
    return { bpm: analysis?.tempo?.bpm ?? undefined, key: analysis?.harmony?.key ?? undefined }
  },
}

const MINE_KEY = 'riffmancer.live.importParts'
const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-bold transition ${on ? 'border-primary bg-primary text-background' : 'border-foreground/15 text-foreground/70 hover:border-primary hover:text-foreground'}`

export function loadImportParts(): StemName[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(MINE_KEY) ?? '["bass"]') as unknown
    return Array.isArray(saved) ? saved.filter((stem): stem is StemName => PLAYABLE_STEMS.some((item) => item.stem === stem)) : ['bass']
  } catch { return ['bass'] }
}

/** Shows where an import is: uploading, splitting, or what went wrong. */
export function ImportProgress({ stage }: { stage?: ImportStage }) {
  if (!stage || stage.step === 'done') return null
  if (stage.step === 'error') return <p role="alert" className="text-sm leading-6 text-red-300">{stage.message}</p>
  const percent = stage.step === 'uploading' ? stage.percent : stage.percent
  const label = stage.step === 'uploading' ? `Uploading… ${stage.percent}%` : `Splitting into parts: ${stage.detail}…`
  return (
    <div aria-live="polite" className="space-y-2">
      <p className="text-sm font-bold text-foreground">{label}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-foreground/10">
        <div className={`h-full rounded-full bg-primary transition-all ${percent === undefined ? 'w-1/3 animate-pulse' : ''}`} style={percent === undefined ? undefined : { width: `${Math.max(4, percent)}%` }} />
      </div>
      {stage.step === 'splitting' && <p className="text-xs text-foreground/50">A 3-minute song takes about 2 to 5 minutes on a laptop. You can keep this page open and practice meanwhile.</p>}
    </div>
  )
}

/**
 * Upload any song or a live recording (even a phone video of a gig), say what you play, and it
 * lands in the setlist split into parts with yours muted.
 */
export function BringYourSong({ serverOk, onAdded, onImported }: { serverOk: boolean; onAdded: (entry: SetlistEntry) => void; onImported?: () => void }) {
  const [mine, setMine] = useState<StemName[]>(loadImportParts)
  const [stage, setStage] = useState<ImportStage>()
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { try { window.localStorage.setItem(MINE_KEY, JSON.stringify(mine)) } catch { /* private mode */ } }, [mine])

  const busy = stage?.step === 'uploading' || stage?.step === 'splitting'
  const toggle = (stem: StemName) => setMine((current) => (current.includes(stem) ? current.filter((item) => item !== stem) : [...current, stem]))

  const choose = async (file: File | undefined) => {
    if (!file || busy) return
    const entry = await importForLive(file, mine, LIVE_IMPORT_API, (next) => { if (alive.current) setStage(next) }, () => !alive.current)
    onImported?.()
    if (entry && alive.current) onAdded(entry)
  }

  return (
    <section aria-label="Bring your own song" className="rounded-3xl border border-foreground/10 bg-surface p-5">
      <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Bring your own song</h2>
      <p className="mt-2 text-sm leading-6 text-foreground/60">Any song, a live recording or a phone video of a gig. Riffmancer splits it into vocals, drums, bass and the rest, mutes what you play, and the band plays the rest.</p>
      <p className="mt-4 text-xs font-black uppercase tracking-wider text-foreground/55">I play</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {PLAYABLE_STEMS.map(({ stem, label }) => <button key={stem} type="button" aria-pressed={mine.includes(stem)} onClick={() => toggle(stem)} className={chip(mine.includes(stem))}>{label}</button>)}
      </div>
      <div
        onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); void choose(event.dataTransfer.files?.[0]) }}
        className={`mt-4 rounded-2xl border border-dashed p-4 text-center transition ${dragging ? 'border-primary bg-primary/10' : 'border-foreground/20'}`}
      >
        <input ref={input} className="sr-only" type="file" accept={ACCEPTED_FILES} aria-label="Song or recording to upload" onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = '' }} />
        <button type="button" disabled={!serverOk || busy} onClick={() => input.current?.click()} className="btn-primary disabled:cursor-not-allowed disabled:opacity-40">⬆ Upload a song</button>
        <p className="mt-2 text-xs text-foreground/45">or drop it here · WAV, MP3, FLAC, M4A, OGG, WebM, MP4, MOV</p>
      </div>
      <div className="mt-3"><ImportProgress stage={stage} /></div>
      {stage?.step === 'done' && <p aria-live="polite" className="mt-3 text-sm font-bold text-primary">Added “{stage.entry.title}” to the setlist. Hit play when you're ready.</p>}
      {!serverOk && <p className="mt-3 text-xs leading-5 text-foreground/55">Splitting a song needs Riffmancer running on your computer (the local server), so this doesn't work on the website yet. Fret's band works anywhere.</p>}
      <p className="mt-3 text-xs leading-5 text-foreground/40">Only upload songs you have the rights to use. Everything stays on your computer.</p>
    </section>
  )
}
