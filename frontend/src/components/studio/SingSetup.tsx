import { useEffect, useRef, useState } from 'react'
import { GENRES } from '../../beatmaker/genres'
import { fetchSunoSong } from '../../studio/sunoImport'
import { stemKind, sunoIdFrom, sunoShareCode } from '../../studio/sunoSong'
import { PAGE_TITLE } from '../ui/PlayButton'

export interface SingRequest { files: File[]; text: string; title?: string; genre: string }

const FILES = /\.(zip|wav|mp3|m4a|aac|flac|ogg|opus|aiff?|txt|lrc)$/i

/** The start of sing mode: drop the song in, get the words, go. */
export function SingSetup({ genre: startGenre, busy, onStart }: { genre: string; busy?: string; onStart: (request: SingRequest) => void }) {
  const [files, setFiles] = useState<File[]>([])
  const [over, setOver] = useState(false)
  const [genre, setGenre] = useState(startGenre)
  const [link, setLink] = useState('')
  const [text, setText] = useState('')
  const [title, setTitle] = useState<string>()
  const [words, setWords] = useState<{ state: 'none' | 'busy' | 'done' | 'error'; note?: string }>({ state: 'none' })
  const picker = useRef<HTMLInputElement>(null)
  const asked = useRef<string>('')

  const getWords = async (ask: { id?: string; share?: string }) => {
    const key = ask.id ?? ask.share ?? ''
    if (!key || asked.current === key) return
    asked.current = key
    setWords({ state: 'busy' })
    try {
      const song = await fetchSunoSong(ask)
      if (asked.current !== key) return
      setTitle(song.title || undefined)
      if (!song.lyrics) { setWords({ state: 'error', note: 'That song has no lyrics on Suno. Paste them below.' }); return }
      setText(song.lyrics)
      setWords({ state: 'done', note: song.title ? `Lyrics for “${song.title}” from Suno` : 'Lyrics from Suno' })
    } catch (reason) {
      if (asked.current !== key) return
      asked.current = ''
      setWords({ state: 'error', note: reason instanceof Error ? reason.message : 'Paste the lyrics below.' })
    }
  }

  const take = async (list: File[]) => {
    const good = list.filter((file) => FILES.test(file.name))
    if (!good.length) return
    setFiles((current) => [...current.filter((old) => !good.some((file) => file.name === old.name)), ...good])
    for (const file of good) {
      if (stemKind(file.name) === 'words') { setText(await file.text()); setWords({ state: 'done', note: `Lyrics from ${file.name}` }); continue }
      if (/\.zip$/i.test(file.name)) continue
      const latin = async (part: Blob) => new TextDecoder('latin1').decode(await part.arrayBuffer())
      const id = sunoIdFrom(await latin(file.slice(0, 65536))) ?? sunoIdFrom(await latin(file.slice(-65536)))
      // An export from Suno's own Studio has an id too, but its page says "[Instrumental]".
      if (id && stemKind(file.name) !== 'band') void getWords({ id })
      else if (id && !text) void getWords({ id })
    }
  }

  useEffect(() => {
    const id = sunoIdFrom(link)
    const share = sunoShareCode(link)
    if (id || share) void getWords(id ? { id } : { share })
  }, [link]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasAudio = files.some((file) => stemKind(file.name) !== 'words')
  const field = 'w-full rounded-xl border border-foreground/15 bg-background px-4 py-3 text-sm text-foreground placeholder:text-foreground/40 focus:border-primary focus:outline-none'

  return (
    <section aria-label="Set up a song to sing" className="mx-auto max-w-3xl space-y-8 py-4 sm:py-8">
      <div>
        <h1 className={PAGE_TITLE}>Sing it yourself</h1>
        <p className="mt-3 max-w-xl text-base leading-7 text-foreground/70">Bring a song you made in Suno. Riffmancer takes the AI singer out, puts the words in front of you, and records your voice in its place.</p>
      </div>

      <div
        onDragOver={(event) => { event.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => { event.preventDefault(); setOver(false); void take(Array.from(event.dataTransfer.files)) }}
        className={`rounded-3xl border-2 border-dashed px-6 py-8 transition-colors ${over ? 'border-primary bg-primary/10' : 'border-foreground/20'}`}
      >
        <p className="text-lg font-black text-foreground">Drop the stems zip and the full song</p>
        <p className="mt-1 max-w-lg text-sm leading-6 text-foreground/65">In Suno, open the song's menu and choose Download. Get the stems as WAV with “Follow tempo changes”, and the song itself. The full song is how Riffmancer finds your lyrics.</p>
        <button type="button" onClick={() => picker.current?.click()} className="btn-outline mt-5">Choose files</button>
        <input ref={picker} type="file" multiple hidden data-testid="sing-files" accept=".zip,.txt,.lrc,audio/*,.wav,.mp3,.m4a,.flac,.ogg" onChange={(event) => { const list = Array.from(event.target.files ?? []); event.target.value = ''; void take(list) }} />
        {files.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Files">
            {files.map((file) => (
              <li key={file.name} className="flex max-w-full items-center gap-2 rounded-full bg-foreground/10 py-1.5 pl-4 pr-2 text-sm text-foreground">
                <span className="truncate">{file.name}</span>
                <button type="button" onClick={() => setFiles((current) => current.filter((other) => other !== file))} aria-label={`Remove ${file.name}`} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-foreground/60 hover:bg-foreground/15 hover:text-foreground">×</button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor="sing-lyrics" className="text-lg font-black text-foreground">Lyrics</label>
          <p role="status" className={`text-sm ${words.state === 'error' ? 'text-amber-400' : 'text-foreground/65'}`}>{words.state === 'busy' ? 'Getting the lyrics from Suno…' : words.note ?? ''}</p>
        </div>
        <input value={link} onChange={(event) => setLink(event.target.value)} aria-label="Suno link" placeholder="Paste the song's Suno link to fetch them" className={field} />
        <textarea id="sing-lyrics" value={text} onChange={(event) => setText(event.target.value)} rows={text ? 10 : 4} placeholder="Or paste the lyrics here" className={`${field} resize-y font-mono leading-6`} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-foreground/10 pt-6">
        <label className="flex items-center gap-3 text-sm text-foreground/70">Style
          <select value={genre} onChange={(event) => setGenre(event.target.value)} aria-label="Song style" className="rounded-full border border-foreground/15 bg-background px-4 py-2 text-sm font-semibold text-foreground">
            {GENRES.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button type="button" disabled={!hasAudio || Boolean(busy) || words.state === 'busy'} onClick={() => onStart({ files, text, title, genre })} className="btn-primary px-8 py-4 disabled:opacity-40">{busy ?? 'Set up the song'}</button>
      </div>
      <p className="text-xs leading-5 text-foreground/50">Your audio stays in this browser. Fetching lyrics opens the song's Suno page. Only use songs you have the rights to.</p>
    </section>
  )
}
