import { VisualSelect } from '../ui/VisualSelect'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GENRES, getGenre } from '../../beatmaker/genres'
import { hasSpareDraft, loadDraft, onDraftArrival, readSongReply, saveDraft, songPrompt, SUNO_LIMITS, swapSpareDraft, type SongDraft } from '../../studio/songDraft'
import { findWords, wordsFromBox, type FoundWords } from '../../studio/findWords'
import { stemKind, sunoIdFrom, sunoShareCode } from '../../studio/sunoSong'
import { AskAi } from '../ui/AskAi'
import { PAGE_TITLE } from '../ui/PlayButton'
import { SUNO_STUDIO_URL, SunoLinks } from '../ui/SunoLinks'
import { MakeArt, SingArt } from '../art/Scenes'
import { tilt } from '../../lib/motion'
import { CopyInTurn, SunoMaker } from './SunoMaker'
import type { SampleSong } from '../../sample/sample'
import { SampleButton } from '../ui/SampleButton'
import { SingSteps, type SingStep } from './SingSteps'

export interface SingRequest { files: File[]; text: string; title?: string; genre: string; /** The ready-made song, with its tempo, key and parts already known. */ sample?: SampleSong }

const FILES = /\.(zip|wav|mp3|m4a|aac|flac|ogg|opus|aiff?|txt|lrc)$/i
const FIELD = 'w-full rounded-xl border border-foreground/15 bg-background px-4 py-3 text-sm leading-6 text-foreground placeholder:text-foreground/40 focus:border-primary focus:outline-none'
const LABEL = 'block text-base font-black text-foreground'

function CopyButton({ text, label = 'Copy', big = false }: { text: string; label?: string; big?: boolean }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('done') } catch { setState('failed') }
    window.setTimeout(() => setState('idle'), 1800)
  }
  return <button type="button" onClick={() => void copy()} disabled={!text.trim()} className={big ? 'btn-primary disabled:opacity-40' : 'shrink-0 rounded-full border border-foreground/20 px-4 py-2 text-sm font-bold text-foreground/80 hover:border-primary hover:text-foreground disabled:opacity-40'}><span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Select and copy it' : label}</span></button>
}

function SunoField({ label, hint, value, limit }: { label: string; hint: string; value: string; limit?: number }) {
  const over = limit !== undefined && value.length > limit
  return (
    <li className="flex items-start justify-between gap-4 border-t border-foreground/10 py-4">
      <div className="min-w-0">
        <p className="font-bold text-foreground">{label}</p>
        <p className={`text-sm ${over ? 'text-amber-400' : 'text-foreground/60'}`}>{over ? `Too long for Suno by ${value.length - limit} characters. Go back and trim it.` : hint}</p>
        <p className="mt-1 line-clamp-2 whitespace-pre-line text-sm text-foreground/45">{value}</p>
      </div>
      <CopyButton text={value} />
    </li>
  )
}

function StepPage({ title, intro, children, back, next }: { title: string; intro: string; children: ReactNode; back?: ReactNode; next?: ReactNode }) {
  return (
    <div className="space-y-8">
      <div>
        <h1 className={PAGE_TITLE}>{title}</h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">{intro}</p>
      </div>
      {children}
      {(back || next) && <div className="flex flex-wrap items-center justify-between gap-4 border-t border-foreground/10 pt-6">{back ?? <span />}{next}</div>}
    </div>
  )
}

/**
 * The way in to sing mode: write a song, make it in Suno, bring the files back. Each step does what it
 * can by itself, and people who already have a song go straight to the files.
 */
export function SingSetup({ genre: startGenre, busy, failed, handed, onStart, onStop, shelf }: { /** Files given to Fret for a new song. */ handed?: File[]; genre: string; busy?: string; /** Changes when a setup fails, so it isn't retried by itself. */ failed?: string; onStart: (request: SingRequest) => void; onStop?: ReactNode; /** Songs already in this browser. */ shelf?: ReactNode }) {
  const [step, setStep] = useState<SingStep | undefined>()
  const [draft, setDraft] = useState<SongDraft>(() => loadDraft(startGenre))
  const change = (changes: Partial<SongDraft>) => setDraft((current) => { const next = { ...current, ...changes }; saveDraft(next); return next })
  const [reply, setReply] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [over, setOver] = useState(false)
  const [link, setLink] = useState('')
  const [text, setText] = useState('')
  const [title, setTitle] = useState<string>()
  const [words, setWords] = useState<{ state: 'none' | 'busy' | 'done' | 'error'; note?: string }>({ state: 'none' })
  const picker = useRef<HTMLInputElement>(null)
  const asked = useRef('')
  const started = useRef('')
  const fromDraft = useRef('')

  // A song from your AI, by link or from this page's own tools, opens ready to make.
  const [spare, setSpare] = useState(hasSpareDraft)
  useEffect(() => onDraftArrival(() => { setDraft(loadDraft(startGenre)); setSpare(hasSpareDraft()); setStep(1); window.scrollTo({ top: 0 }) }), []) // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = (next: SingStep) => {
    // Coming from your own draft, its words go along. A song from elsewhere brings its own.
    // Words that came from the draft follow later edits to it; words from Suno, a file or the box below stay.
    if (next === 2 && step !== undefined && draft.lyrics && (!text || text === fromDraft.current)) {
      fromDraft.current = draft.lyrics
      setText(draft.lyrics)
      setTitle(draft.title || undefined)
      if (words.state !== 'busy') setWords({ state: 'done', note: 'The lyrics you wrote' })
    }
    setStep(next)
    window.scrollTo({ top: 0 })
  }

  /** Looks the words up. A later lookup wins over one still running. */
  const lookUp = async (key: string, find: () => Promise<FoundWords | undefined>) => {
    if (!key || asked.current === key) return
    asked.current = key
    setWords({ state: 'busy' })
    try {
      const song = await find()
      if (asked.current !== key) return
      if (!song) { setWords(text ? { state: 'done', note: 'Using the lyrics below' } : { state: 'error', note: 'Not in these files. Paste them below.' }); return }
      if (song.title) setTitle(song.title)
      setText(song.text)
      setWords({ state: 'done', note: song.from !== 'Suno' ? `Lyrics from ${song.from}` : song.title ? `Lyrics for “${song.title}” from Suno` : 'Lyrics from Suno' })
    } catch (reason) {
      if (asked.current !== key) return
      asked.current = ''
      setWords(text ? { state: 'done', note: 'Using the lyrics below' } : { state: 'error', note: reason instanceof Error ? reason.message : 'Paste the lyrics below.' })
    }
  }

  const take = async (list: File[]) => {
    const good = list.filter((file) => FILES.test(file.name))
    if (!good.length) return
    // Look before the files show, so setup never starts without the words.
    const all = [...files.filter((old) => !good.some((file) => file.name === old.name)), ...good]
    if (good.some((file) => !/\.zip$/i.test(file.name))) void lookUp(all.map((file) => `${file.name}:${file.size}`).join('|'), () => findWords(all))
    else if (!text && words.state === 'none') setWords({ state: 'error', note: 'Stems don’t carry them. Add the full song too, or paste them below.' })
    setFiles(all)
  }

  useEffect(() => { if (handed?.length) { setStep(2); void take(handed) } }, [handed]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const id = sunoIdFrom(link)
    const share = sunoShareCode(link)
    if (id || share) void lookUp(id ?? share!, () => wordsFromBox(link))
  }, [link]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasStems = files.some((file) => /\.zip$/i.test(file.name) || stemKind(file.name) === 'lead')
  const hasAudio = files.some((file) => stemKind(file.name) !== 'words')
  const start = () => onStart({ files, text, title: title ?? (draft.title && text === draft.lyrics ? draft.title : undefined), genre: draft.genre })
  // Stems and words are all it takes, so go. One try per set of files.
  const key = files.map((file) => `${file.name}:${file.size}`).sort().join('|')
  useEffect(() => {
    if (step !== 2 || !hasStems || !text.trim() || words.state !== 'done' || busy || failed || started.current === key) return
    started.current = key
    start()
  }, [step, hasStems, text, words.state, busy, failed, key]) // eslint-disable-line react-hooks/exhaustive-deps

  const link2 = 'text-sm font-bold text-primary underline underline-offset-4'
  const ready = Boolean(draft.lyrics.trim())
  const genrePick = (
    <VisualSelect art="genre" value={draft.genre} onChange={(event) => change({ genre: event.target.value })} aria-label="Song style" className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-sm font-semibold text-foreground">
      {GENRES.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </VisualSelect>
  )

  if (step === undefined) {
    const doors = [
      { go: 2 as SingStep, title: 'I have a Suno song', body: 'Drop in its files and start singing. The band, words and melody set themselves up.' },
      { go: 0 as SingStep, title: ready ? `Keep going with “${draft.title || 'your song'}”` : 'Start from an idea', body: ready ? 'Your draft is still here. Pick up where you left off.' : 'Say what it’s about. You get a prompt for your favorite AI, then everything Suno needs.' },
    ]
    return (
      <section aria-label="Set up a song to sing" className="mx-auto max-w-4xl py-2 sm:py-5">
        <h1 className={PAGE_TITLE}>Sing it yourself</h1>
        <p className="mt-2 max-w-xl text-base leading-6 text-foreground/75">Make a song in Suno, then put your own voice on it. Riffmancer walks you through each step and does the fiddly parts.</p>
        {shelf && <div className="mt-6 hidden has-[ul]:block"><h2 className="text-2xl font-black text-foreground">Your songs</h2>{shelf}</div>}
        {!shelf && onStop}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {doors.map((door, index) => (
            <button key={door.title} type="button" onClick={() => goTo(door.go === 0 && ready ? 1 : door.go)} {...tilt} className={`tilt flex flex-col items-start justify-start overflow-hidden rounded-3xl p-5 text-left transition ${index === 0 ? 'on-ink border border-primary/80 bg-primary text-background shadow-[0_12px_32px_rgba(0,0,0,0.3)] hover:bg-secondary' : 'border border-foreground/15 bg-surface text-foreground shadow-[0_12px_32px_rgba(0,0,0,0.25)] hover:border-primary'}`}>
              <span className="-mx-5 -mt-5 mb-4 block h-36 self-stretch overflow-hidden sm:h-40">{door.go === 0 ? <MakeArt /> : <SingArt />}</span>
              <span className="flex w-full items-center justify-between gap-2">
                <span className="text-xl font-black leading-tight sm:text-2xl">{door.title}</span>
                {index === 0 && <span className="shrink-0 rounded-full bg-background/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-background">Fastest</span>}
              </span>
              <span className={`mt-2 block text-sm leading-6 sm:text-base ${index === 0 ? 'text-background/85' : 'text-foreground/70'}`}>{door.body}</span>
            </button>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <SampleButton where="studio" disabled={Boolean(busy)} />
          <SunoLinks />
        </div>
      </section>
    )
  }

  return (
    <section aria-label="Set up a song to sing" className="mx-auto max-w-3xl space-y-8 py-2">
      <SingSteps now={step} done={(index) => (index === 0 && ready) || (index < step && index > 0)} onGo={(next) => { if (next <= 2 && !busy) goTo(next) }} />

      {step === 0 && (
        <StepPage title="Write the song" intro="Tell Riffmancer what it’s about. It writes the prompt, your AI writes the song."
          back={<button type="button" onClick={() => setStep(undefined)} className={link2}>Back</button>}
          next={<button type="button" disabled={!ready} onClick={() => goTo(1)} className="btn-primary px-8 py-4 disabled:opacity-40">Next: make it in Suno</button>}>
          <div className="space-y-3">
            <label htmlFor="song-idea" className={LABEL}>What’s it about?</label>
            <textarea id="song-idea" value={draft.idea} onChange={(event) => change({ idea: event.target.value })} rows={3} placeholder="Driving home at 3am after the worst conversation of my life" className={`${FIELD} resize-y`} />
            <div className="flex flex-wrap items-center gap-4">
              {genrePick}
              <CopyButton big label="Copy the prompt" text={songPrompt(draft.idea, getGenre(draft.genre).name)} />
            </div>
            <AskAi prompt={songPrompt(draft.idea, getGenre(draft.genre).name)} label="Or open it in" />
          </div>
          <div className="space-y-3">
            <label htmlFor="song-reply" className={LABEL}>Paste what it wrote</label>
            <textarea id="song-reply" value={reply} rows={3} placeholder="The whole reply. Riffmancer sorts out the title, style and lyrics." className={`${FIELD} resize-y`}
              onChange={(event) => {
                setReply(event.target.value)
                if (!event.target.value.trim()) return
                const song = readSongReply(event.target.value)
                change({ ...(song.title && { title: song.title }), ...(song.style && { style: song.style }), ...(song.exclude && { exclude: song.exclude }), ...(song.lyrics && { lyrics: song.lyrics }) })
              }} />
          </div>
          <div className="grid gap-4">
            <p className={LABEL}>{ready ? 'Your song. Change anything.' : 'Or fill it in yourself'}</p>
            <input value={draft.title} onChange={(event) => change({ title: event.target.value })} aria-label="Title" placeholder="Title" className={FIELD} />
            <textarea value={draft.style} onChange={(event) => change({ style: event.target.value })} aria-label="Style for Suno" rows={3} placeholder="Style for Suno: genre, mood, instruments, voice, tempo" className={`${FIELD} resize-y`} />
            <input value={draft.exclude} onChange={(event) => change({ exclude: event.target.value })} aria-label="Styles to avoid" placeholder="Styles to avoid" className={FIELD} />
            <textarea value={draft.lyrics} onChange={(event) => change({ lyrics: event.target.value })} aria-label="Lyrics" rows={ready ? 14 : 5} placeholder={'[Verse 1]\nYour first line'} className={`${FIELD} resize-y font-mono`} />
          </div>
        </StepPage>
      )}

      {step === 1 && (
        <StepPage title="Make it in Suno" intro="Have your AI make it, or do it yourself."
          back={<button type="button" onClick={() => goTo(0)} className={link2}>Back to the words</button>}
          next={<button type="button" onClick={() => goTo(2)} className="btn-primary px-8 py-4">I have the files</button>}>
          <SunoMaker draft={draft} ready={ready} />
          {spare && <button type="button" onClick={() => { setDraft(swapSpareDraft(startGenre)) }} className={link2}>Swap back to my other draft</button>}
          <div>
            <h2 className="text-lg font-black text-foreground">Or do it yourself</h2>
            <p className="mt-1 max-w-lg text-sm leading-6 text-foreground/70">In Suno, choose Advanced. Use your own Chrome or Edge: Suno’s “are you human” check can get stuck in a browser built into an AI app.</p>
            <CopyInTurn key={draft.lyrics} draft={draft} />
            <ul className="mt-4">
              <SunoField label="Lyrics" hint="Into the Lyrics box" value={draft.lyrics} limit={SUNO_LIMITS.lyrics} />
              <SunoField label="Style" hint="Into the Styles box" value={draft.style} limit={SUNO_LIMITS.style} />
              {draft.exclude && <SunoField label="Styles to avoid" hint="Under More options, Exclude styles" value={draft.exclude} />}
              <SunoField label="Title" hint="At the bottom" value={draft.title} />
            </ul>
            <ol className="list-decimal space-y-2 border-t border-foreground/10 pl-5 pt-4 text-sm leading-6 text-foreground/75 marker:text-foreground/50">
              <li>Press Create, listen to both versions and pick one.</li>
              <li>Open that song’s menu, choose <strong className="text-foreground">Download</strong>, and get it as <strong className="text-foreground">WAV</strong>.</li>
              <li>In the same place, open <strong className="text-foreground">Stems</strong>. Download them as <strong className="text-foreground">WAV</strong> with <strong className="text-foreground">Follow tempo changes</strong>. You can also export stems from <a href={SUNO_STUDIO_URL} target="_blank" rel="noreferrer" className={link2}>Suno Studio</a>.</li>
            </ol>
            <p className="mt-3 text-sm text-foreground/55">Making a song and splitting its stems use your Suno credits.</p>
          </div>
        </StepPage>
      )}

      {step === 2 && (
        <StepPage title="Add the files" intro="Drop in both downloads. The rest happens by itself."
          back={<button type="button" disabled={Boolean(busy)} onClick={() => (ready ? goTo(1) : setStep(undefined))} className={`${link2} disabled:opacity-40`}>Back</button>}
          next={<button type="button" disabled={!hasAudio || Boolean(busy) || words.state === 'busy'} onClick={start} className="btn-primary px-8 py-4 disabled:opacity-40">{busy ? 'Setting up…' : 'Set up the song'}</button>}>
          <div
            onDragOver={(event) => { event.preventDefault(); setOver(true) }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => { event.preventDefault(); setOver(false); void take(Array.from(event.dataTransfer.files)) }}
            className={`rounded-3xl border-2 border-dashed px-6 py-8 transition-colors ${over ? 'border-primary bg-primary/10' : 'border-foreground/20'}`}
          >
            <button type="button" onClick={() => picker.current?.click()} disabled={Boolean(busy)} className="btn-outline">Choose files</button>
            <span className="ml-4 text-sm text-foreground/60">or drop them here</span>
            <input ref={picker} type="file" multiple hidden data-testid="sing-files" accept=".zip,.txt,.lrc,audio/*,.wav,.mp3,.m4a,.flac,.ogg" onChange={(event) => { const list = Array.from(event.target.files ?? []); event.target.value = ''; void take(list) }} />
            <ul className="mt-6 space-y-3 text-sm">
              {[
                { ok: hasStems, name: 'Stems zip', note: 'Takes the AI singer out' },
                { ok: words.state === 'done' && Boolean(text.trim()), name: 'Lyrics', note: words.state === 'busy' ? 'Getting them from Suno…' : words.state === 'error' ? words.note! : words.state === 'done' ? words.note! : 'Come in by themselves with the full song' },
              ].map((item) => (
                <li key={item.name} className="flex items-baseline gap-3">
                  <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center self-center rounded-full text-xs font-black ${item.ok ? 'bg-primary text-background' : 'border border-foreground/30'}`}>{item.ok ? '✓' : ''}</span>
                  <span className="font-bold text-foreground">{item.name}<span className="sr-only">{item.ok ? ', ready' : ', missing'}</span></span>
                  <span className="text-foreground/60">{item.note}</span>
                </li>
              ))}
            </ul>
            {files.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2" aria-label="Files">
                {files.map((file) => (
                  <li key={file.name} className="flex max-w-full items-center gap-2 rounded-full bg-foreground/10 py-1.5 pl-4 pr-2 text-sm text-foreground">
                    <span className="truncate">{file.name}</span>
                    <button type="button" disabled={Boolean(busy)} onClick={() => setFiles((current) => current.filter((other) => other !== file))} aria-label={`Remove ${file.name}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-foreground/60 hover:bg-foreground/15 hover:text-foreground">×</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-sm text-foreground/65">Still need to download them?</p>
            <SunoLinks />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-foreground/70">Vocal sound for {genrePick}</div>
          <details open={words.state === 'error' || undefined}>
            <summary className="cursor-pointer text-sm font-bold text-primary">Add the lyrics another way</summary>
            <div className="mt-4 space-y-3">
              <input value={link} onChange={(event) => setLink(event.target.value)} aria-label="Suno link" placeholder="Paste the song’s Suno link" className={FIELD} />
              <textarea id="sing-lyrics" aria-label="Song lyrics" value={text} onChange={(event) => { setText(event.target.value); if (event.target.value.trim() && !hasStems) setWords({ state: 'done', note: 'The lyrics you pasted' }); else if (event.target.value.trim()) setWords({ state: 'none', note: undefined }) }} rows={text ? 10 : 4} placeholder="Or paste the lyrics" className={`${FIELD} resize-y font-mono`} />
            </div>
          </details>
          <p className="text-xs leading-5 text-foreground/50">Your audio stays in this browser. Fetching lyrics opens the song’s Suno page. Only use songs you have the rights to.</p>
        </StepPage>
      )}
    </section>
  )
}
