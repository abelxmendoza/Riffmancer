import { useEffect, useMemo, useState } from 'react'
import { currentLineIndex, lineProgress, placeLyrics, placeLyricsAt } from '../../studio/lyrics'

const TIMING_NOTE = {
  tapped: 'Following your line timing.',
  partly: 'Following your line timing; lines without a time are estimated.',
  estimated: 'Line timing is estimated. For exact timing, use “Tap the timing” in the Karaoke tab.',
} as const

/**
 * Rock Band-style sing-along display: big current line with karaoke fill,
 * next line queued below, section name and a delivery tip. Lines follow the
 * same start times as the karaoke strip (tapped where tapped, else estimated,
 * and labeled as such). Display only — the one
 * lyrics editor is LyricsPanel below (#lyrics); "Edit lyrics" scrolls there.
 */
export function SingAlong({ lyrics, genre, durationSeconds, getSeconds, onEditLyrics, times, timing = 'estimated' }: {
  /** Opens the Lyrics tab; the editor is only on the page while that tab is open. */
  onEditLyrics?: () => void
  lyrics: string
  genre: string
  durationSeconds: number
  getSeconds: () => number
  /** Start time per sung line, shared with the karaoke strip. */
  times?: readonly number[]
  /** Whether those times were tapped for every line, for some, or are all estimated. */
  timing?: 'tapped' | 'partly' | 'estimated'
}) {
  const [seconds, setSeconds] = useState(0)
  const editLyrics = () => {
    if (onEditLyrics) onEditLyrics()
    else document.getElementById('lyrics')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    window.setTimeout(() => document.getElementById('lyrics-text')?.focus(), 400)
  }
  const placed = useMemo(() => {
    const estimate = placeLyrics(lyrics, durationSeconds, genre)
    return times ? placeLyricsAt(estimate, times, timing !== 'tapped') : estimate
  }, [lyrics, durationSeconds, genre, times, timing])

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
        <span className="text-[11px] text-foreground/45">{TIMING_NOTE[timing]}</span>
        <button type="button" onClick={editLyrics} className="ml-auto rounded-full border border-foreground/20 px-3 py-1 text-xs font-bold hover:border-primary">
          Edit lyrics ↓
        </button>
      </div>

      {current ? (
        <div className="mt-6 text-center" aria-live="off">
          <p className="min-h-6 text-base font-bold text-foreground/35">{previous?.text ?? ' '}</p>
          <p className="relative mx-auto mt-2 max-w-3xl text-3xl font-black leading-tight sm:text-4xl">
            <span className="text-foreground/30">{current.text}</span>
            <span
              aria-hidden
              data-testid="sing-along-fill"
              className="absolute inset-0 text-primary"
              style={{ clipPath: `inset(0 ${100 - Math.round(lineProgress(current, seconds) * 100)}% 0 0)` }}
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
          No lyrics yet. <button type="button" onClick={editLyrics} className="font-bold text-primary underline">Write some</button> or ask Fret to draft a chorus.
        </p>
      )}
    </section>
  )
}
