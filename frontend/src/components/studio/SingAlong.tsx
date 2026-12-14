import { useEffect, useMemo, useState } from 'react'
import { currentLineIndex, lineProgress, placeLyrics, STARTER_LYRICS } from '../../studio/lyrics'

/**
 * Rock Band-style sing-along: big current line with karaoke fill, next line
 * queued below, section name and a delivery tip. Placement is estimated from
 * the song length (labeled as such) and the lyrics stay editable.
 */
export function SingAlong({ lyrics, genre, durationSeconds, getSeconds, onLyrics }: {
  lyrics: string
  genre: string
  durationSeconds: number
  getSeconds: () => number
  onLyrics: (lyrics: string) => void
}) {
  const [seconds, setSeconds] = useState(0)
  const [editing, setEditing] = useState(false)
  const placed = useMemo(() => placeLyrics(lyrics, durationSeconds, genre), [lyrics, durationSeconds, genre])

  useEffect(() => {
    let frame = 0
    const loop = () => {
      setSeconds(getSeconds())
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [getSeconds])

  const index = currentLineIndex(placed, seconds)
  const current = placed.lines[index]
  const next = placed.lines[index + 1]
  const previous = placed.lines[index - 1]

  return (
    <section aria-label="Sing-along" className="rounded-2xl border border-foreground/10 bg-foreground/[0.03] p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-black uppercase tracking-wider">🎤 Sing-along</h2>
        {current && <span className="rounded-full border border-primary/40 px-2.5 py-0.5 text-[11px] font-bold text-primary">{current.section}</span>}
        <span className="text-[11px] text-foreground/45">Line timing is estimated from the song length — edit the lyrics to fit your take.</span>
        <button type="button" onClick={() => setEditing(!editing)} className="ml-auto rounded-full border border-foreground/20 px-3 py-1 text-xs font-bold hover:border-primary">
          {editing ? 'Done editing' : 'Edit lyrics'}
        </button>
      </div>

      {editing ? (
        <div className="mt-4">
          <textarea
            value={lyrics}
            onChange={(event) => onLyrics(event.target.value)}
            rows={14}
            placeholder={STARTER_LYRICS}
            aria-label="Lyrics"
            className="w-full rounded-xl border border-foreground/15 bg-background p-3 font-mono text-sm"
          />
          <p className="mt-2 text-xs text-foreground/50">
            Use [Verse], [Chorus], [Bridge], [Breakdown] headers. Ask Fret: “make the lyrics darker”, “shorten the lyrics”, “singing tips”.
            {!lyrics && (
              <button type="button" onClick={() => onLyrics(STARTER_LYRICS)} className="ml-2 font-bold text-primary underline">Start from a template</button>
            )}
          </p>
        </div>
      ) : current ? (
        <div className="mt-6 text-center" aria-live="off">
          <p className="min-h-6 text-base font-bold text-foreground/35">{previous?.text ?? ' '}</p>
          <p className="relative mx-auto mt-2 max-w-3xl text-3xl font-black leading-tight sm:text-4xl">
            <span className="text-foreground/30">{current.text}</span>
            <span
              aria-hidden
              className="absolute inset-0 overflow-hidden whitespace-nowrap text-left text-primary"
              style={{ width: `${Math.round(lineProgress(current, seconds) * 100)}%` }}
            >
              {current.text}
            </span>
          </p>
          <p className="mt-3 min-h-7 text-lg font-bold text-foreground/55">{next ? `${next.section !== current.section ? `[${next.section}] ` : ''}${next.text}` : '— end —'}</p>
          <p className="mx-auto mt-4 max-w-xl rounded-xl bg-primary/10 px-4 py-2 text-sm font-semibold text-foreground/80">💡 {current.tip}</p>
          <div className="mx-auto mt-4 h-1.5 max-w-xl overflow-hidden rounded-full bg-foreground/10">
            <div className="h-full bg-primary" style={{ width: `${Math.min(100, (seconds / placed.duration) * 100)}%` }} />
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-foreground/60">
          No lyrics yet. <button type="button" onClick={() => setEditing(true)} className="font-bold text-primary underline">Write some</button> or ask Fret to draft a chorus.
        </p>
      )}
    </section>
  )
}
