import { useEffect, useState } from 'react'
import { getGenre } from '../../beatmaker/genres'
import { NOTE_NAMES, SCALE_LABELS } from '../../beatmaker/theory'
import type { SongSpec } from '../../song/spec'
import { PlayButton } from '../ui/PlayButton'
import { StyleChip } from './StyleChip'

interface CreateHeaderProps {
  song: SongSpec
  playing: boolean
  saved: boolean
  onPlay: () => void
  onNext: () => void
  onRename: (title: string) => void
  onSave: () => void
  onStyle: (prompt: string) => void
}

export function keyLabel(song: SongSpec): string {
  return `${NOTE_NAMES[song.root]} ${SCALE_LABELS[song.scale].split(' ')[0].toLowerCase()}`
}

/** Stays at the top while you scroll Create: the song's name, style, tempo and key, and Play, Next and Save. */
export function CreateHeader({ song, playing, saved, onPlay, onNext, onRename, onSave, onStyle }: CreateHeaderProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(song.title)
  useEffect(() => { if (!editing) setDraft(song.title) }, [song.title, editing])
  const style = song.style ?? getGenre(song.genreId).name
  const finish = (keep: boolean) => {
    setEditing(false)
    const title = draft.trim()
    if (keep && title && title !== song.title) onRename(title)
    else setDraft(song.title)
  }
  return (
    <header aria-label="Song" className="sticky top-[calc(var(--nav-h,65px)+8px)] z-[55] -mx-1 rounded-3xl border border-foreground/15 bg-surface/98 px-3 py-2.5 shadow-[0_14px_36px_rgba(0,0,0,0.55)] backdrop-blur-md sm:px-4">
      <div className="flex items-center gap-3">
        <PlayButton playing={playing} onClick={onPlay} label="Play the song" />
        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              autoFocus
              aria-label="Song name"
              value={draft}
              maxLength={60}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => finish(true)}
              onKeyDown={(event) => { if (event.key === 'Enter') finish(true); if (event.key === 'Escape') finish(false) }}
              className="w-full rounded-lg border border-primary/60 bg-background px-2 py-0.5 font-display text-xl font-black text-foreground outline-none sm:text-2xl"
            />
          ) : (
            <h1 className="min-w-0">
              <button type="button" onClick={() => setEditing(true)} title="Rename the song" className="group flex max-w-full items-center gap-1.5 text-left">
                <span className="truncate font-display text-xl font-black text-foreground sm:text-2xl">{song.title}</span>
                <span aria-hidden="true" className="shrink-0 text-sm text-foreground/40 group-hover:text-primary">✎</span>
              </button>
            </h1>
          )}
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-bold text-foreground/65">
            <StyleChip current={style} genreId={song.genreId} onPick={onStyle} />
            <span>{song.bpm} BPM</span>
            <span aria-hidden="true">·</span>
            <span>{keyLabel(song)}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onNext}
          title={`Don't like it? Get a totally different ${style} song`}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-primary/50 px-3.5 text-xs font-black uppercase tracking-wider text-primary transition hover:bg-primary hover:text-background"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5l10 7-10 7V5zm12 0h2v14h-2V5z" /></svg>
          <span>Next</span>
        </button>
        <button
          type="button"
          onClick={onSave}
          title={saved ? 'This version is in your Library' : 'Save this song to your Library'}
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-black uppercase tracking-wider transition ${saved ? 'border-foreground/20 bg-foreground/5 text-foreground/70' : 'border-secondary/60 text-secondary hover:bg-secondary hover:text-background'}`}
        >
          {saved ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 13l4 4L19 7" /></svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z" /><path d="M17 21v-8H7v8M7 3v5h8" /></svg>
          )}
          <span>{saved ? 'Saved' : 'Save'}</span>
        </button>
      </div>
    </header>
  )
}
