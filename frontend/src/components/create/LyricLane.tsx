import { useEffect, useMemo, useState } from 'react'
import { askFret } from '../../assistant/bus'
import { hrefFor } from '../../lib/route'
import { loadDict, type Dict } from '../../lyrics/words'
import { isSpanishLine } from '../../lyrics/spanish'
import { checkSectionLyrics, lyricLines, type LineCheck } from '../../song/songLyrics'
import { sectionName, type SongSpec } from '../../song/spec'
import { sectionJob } from '../../song/story'

/** Sections people usually sing in; the others are hidden unless they already have words. */
const SUNG = new Set(['verse', 'chorus', 'bridge', 'build', 'breakdown', 'drop'])

const FIT_STYLE: Record<LineCheck['fit'], string> = {
  ok: 'bg-primary/15 text-primary',
  tight: 'bg-amber-400/15 text-amber-300',
  over: 'bg-red-500/20 text-red-200',
  empty: 'text-transparent',
}

let dictPromise: Promise<Dict> | undefined
const getDict = () => (dictPromise ??= loadDict())

/**
 * The song's lyrics on the song card, to read along: one section at a time, with how each line
 * fits the beat. Writing happens in Fret's chat, and editing on the lyric sheet.
 */
export function LyricLane({ song, section, onSection, extra }: {
  song: SongSpec
  section: number
  onSection: (index: number) => void
  /** Tools for this section (Hear it, Mumble it, Sing it back). */
  extra?: (context: { dict?: Dict }) => React.ReactNode
}) {
  const [dict, setDict] = useState<Dict>()
  useEffect(() => { void getDict().then(setDict).catch(() => undefined) }, [])

  const sung = song.sections.map((part, index) => ({ part, index })).filter(({ part }) => SUNG.has(part.kind) || part.lyrics?.trim())
  const current = song.sections[section]
  const checks = useMemo(() => checkSectionLyrics(song, section, dict), [song, section, dict])
  if (!current) return null
  const name = sectionName(song, section)
  const lines = lyricLines(current.lyrics)
  const empty = !lines.some(Boolean)

  return (
    <section aria-label="Lyrics" className="rounded-3xl border border-foreground/10 bg-surface p-4 sm:p-5" data-testid="lyric-lane">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-1 text-xs font-black uppercase tracking-wider text-foreground/60">✍️ Lyrics</h2>
        {sung.map(({ part, index }) => (
          <button key={part.id} type="button" onClick={() => onSection(index)} aria-pressed={index === section}
            className={`rounded-full px-3 py-1 text-xs font-bold ${index === section ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/65 hover:text-foreground'}`}>
            {sectionName(song, index)}{part.lyrics?.trim() ? ' ✓' : ''}
          </button>
        ))}
        <a href={hrefFor('lyrics')} className="ml-auto rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/75 hover:border-primary hover:text-foreground">📄 Lyric sheet{song.lyricsFinal ? ' · Final' : ''}</a>
      </div>
      {sectionJob(song, section) && <p className="mt-2 text-xs text-secondary" data-testid="section-job">🧭 {sectionJob(song, section)}</p>}
      {empty ? (
        <div className="mt-3 rounded-2xl border border-dashed border-foreground/15 p-4 text-sm text-foreground/60">
          No words in {name} yet. Fret writes them with you in the chat.
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => askFret(`write the ${name.toLowerCase()}`)} className="rounded-full border border-secondary/50 px-3 py-1.5 text-xs font-bold text-secondary hover:bg-secondary hover:text-background">Ask Fret to write {name}</button>
            {!song.story && <button type="button" onClick={() => askFret('map the story')} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/70 hover:border-primary hover:text-foreground">Map the story first</button>}
          </div>
        </div>
      ) : (
        <>
          <ol className="mt-3 space-y-0.5 rounded-2xl border border-foreground/10 bg-background/60 px-3 py-2" aria-label={`Lyrics for ${name}`}>
            {lines.map((line, index) => {
              const check = checks[index]
              return (
                <li key={index} className="flex min-h-7 items-center gap-2 font-mono text-sm leading-7 text-foreground">
                  <span className="min-w-0 flex-1 truncate">{line || '\u00a0'}</span>
                  {check && check.fit !== 'empty' && <span title={check.issues[0] ?? 'Fits'} className={`shrink-0 rounded px-1.5 text-[11px] leading-5 ${FIT_STYLE[check.fit]}`}>{check.syllables}/{check.beats}</span>}
                  <span className="w-3 shrink-0 text-[11px] font-black text-secondary">{check?.rhyme ?? ''}</span>
                </li>
              )
            })}
          </ol>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <p className="mr-auto text-[11px] text-foreground/40">Syllables / beats (green fits, amber is a squeeze, red won't fit). Same letter = rhyme.</p>
            <button type="button" onClick={() => askFret(`check my ${name.toLowerCase()}`)} className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/70 hover:border-primary hover:text-foreground">Ask Fret to check it</button>
            <button type="button" onClick={() => askFret('find my hook')} className="rounded-full border border-foreground/15 px-3 py-1 text-xs font-bold text-foreground/70 hover:border-primary hover:text-foreground">Find the hook</button>
          </div>
          {lines.some(isSpanishLine) && <p className="mt-0.5 text-[11px] text-foreground/40">Español: las sílabas se cuentan con sinalefa, y la misma letra marca rima consonante o asonante.</p>}
        </>
      )}
      {extra?.({ dict })}
    </section>
  )
}
