import { useEffect, useMemo, useRef, useState } from 'react'
import { loadDict, RHYME_TYPES, type Dict } from '../../lyrics/words'
import { checkSectionLyrics, lyricLines, rhymeIdeas, type LineCheck } from '../../song/songLyrics'
import { sectionName, type SongSpec } from '../../song/spec'
import { isSpanishLine } from '../../lyrics/spanish'
import { sectionJob, storyLine } from '../../song/story'
import type { SongStory } from '../../song/spec'
import { HookFinder } from './HookFinder'
import { StoryMap } from './StoryMap'
import { LineDoctor } from './LineDoctor'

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
 * Lyrics on the song: pick a section and write in it. Beside each line: syllables against the beats
 * the line gets, and a rhyme letter. Under it: rhymes for the line you're on, and what to fix.
 */
export function LyricLane({ song, section, onSection, onChange, onChangeMany, onStory, extra }: {
  song: SongSpec
  /** Save who's talking, to whom and what changes; each section then gets a job. */
  onStory?: (story: SongStory) => void
  section: number
  onSection: (index: number) => void
  onChange: (index: number, text: string) => void
  /** Several sections at once (the hook going into every chorus). */
  onChangeMany?: (changes: { index: number; text: string }[]) => void
  /** More tools for the line you're on (Hear it, Mumble to words). */
  extra?: (context: { line: string; lineIndex: number; insert: (text: string) => void; dict?: Dict }) => React.ReactNode
}) {
  const [dict, setDict] = useState<Dict>()
  const [caretLine, setCaretLine] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  useEffect(() => { void getDict().then(setDict).catch(() => undefined) }, [])

  const sung = song.sections.map((part, index) => ({ part, index })).filter(({ part }) => SUNG.has(part.kind) || part.lyrics?.trim())
  const current = song.sections[section]
  const text = current?.lyrics ?? ''
  const checks = useMemo(() => checkSectionLyrics(song, section, dict), [song, section, dict])
  const lines = lyricLines(text)
  const line = lines[caretLine] ?? ''
  // Rhymes for the line you're on, or the one before it when you've just started a new line.
  const rhymeSource = line.trim() ? line : lines[caretLine - 1] ?? ''
  const ideas = useMemo(() => rhymeIdeas(rhymeSource, dict), [rhymeSource, dict])
  const issues = checks[caretLine]?.issues ?? []
  if (!current) return null

  const trackCaret = () => {
    const box = area.current
    if (box) setCaretLine(box.value.slice(0, box.selectionStart).split('\n').length - 1)
  }
  const insert = (word: string) => {
    const box = area.current
    if (!box) return
    const at = box.selectionStart
    const before = text.slice(0, at)
    const glue = before && !/\s$/.test(before) ? ' ' : ''
    const next = `${before}${glue}${word}${text.slice(at)}`
    onChange(section, next)
    requestAnimationFrame(() => {
      box.focus()
      const caret = at + glue.length + word.length
      box.setSelectionRange(caret, caret)
    })
  }
  const sungLines = lines.filter(Boolean).length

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
      </div>
      <p className="mt-2 text-xs text-foreground/50">
        {sectionName(song, section)} · {current.bars} bars{sungLines ? ` · ${sungLines} ${sungLines === 1 ? 'line' : 'lines'}, about ${checks.find((check) => check.beats)?.beats ?? 0} beats each` : ' · one sung line per line, usually 2 bars each'}
      </p>
      {sectionJob(song, section) && <p className="mt-1 text-xs text-secondary" data-testid="section-job">🧭 {sectionJob(song, section)}</p>}
      {onStory && <StoryMap story={song.story} onStory={onStory} />}
      <div className="mt-3 flex gap-2 rounded-2xl border border-foreground/10 bg-background/60 focus-within:border-primary">
        <textarea
          ref={area}
          value={text}
          wrap="off"
          rows={Math.max(4, lines.length + 1)}
          aria-label={`Lyrics for ${sectionName(song, section)}`}
          placeholder={'Write a line, press Enter for the next.\nThe numbers on the right show if it fits.'}
          onChange={(event) => { onChange(section, event.target.value); trackCaret() }}
          onKeyUp={(event) => { event.stopPropagation(); trackCaret() }}
          onKeyDown={(event) => event.stopPropagation()}
          onClick={trackCaret}
          onScroll={(event) => { if (gutter.current) gutter.current.scrollTop = event.currentTarget.scrollTop }}
          className="min-w-0 flex-1 resize-none overflow-x-auto bg-transparent px-3 py-2 font-mono text-sm leading-7 text-foreground placeholder:text-foreground/30 focus:outline-none"
        />
        <div ref={gutter} aria-hidden="true" className="w-24 shrink-0 overflow-hidden border-l border-foreground/10 py-2 pr-2 text-right font-mono text-[11px] leading-7">
          {checks.map((check, index) => (
            <div key={index} className="flex h-7 items-center justify-end gap-1.5">
              {check.fit !== 'empty' && <span title={check.issues[0] ?? 'Fits'} className={`rounded px-1.5 leading-5 ${FIT_STYLE[check.fit]}`}>{check.syllables}/{check.beats}</span>}
              <span className="w-3 font-black text-secondary">{check.rhyme ?? ''}</span>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-1 text-[11px] text-foreground/40">Syllables / beats for each line (green fits, amber is a squeeze, red won't fit). Same letter = those lines rhyme.</p>
      {lines.some(isSpanishLine) && <p className="mt-0.5 text-[11px] text-foreground/40">Español: las sílabas se cuentan con sinalefa, y la misma letra marca rima consonante o asonante.</p>}
      {issues.length > 0 && (
        <ul className="mt-2 space-y-1 rounded-2xl border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs leading-5 text-amber-100/90" aria-label="Line notes">
          {issues.slice(0, 2).map((issue) => <li key={issue}>{issue}</li>)}
        </ul>
      )}
      <LineDoctor
        line={line}
        lyrics={text}
        genreId={song.genreId}
        bpm={song.bpm}
        dict={dict}
        story={storyLine(song.story)}
        onUse={(rewrite) => {
          const all = text.split('\n')
          all[caretLine] = rewrite
          onChange(section, all.join('\n'))
        }}
      />
      <HookFinder song={song} dict={dict} onPlace={(changes) => (onChangeMany ? onChangeMany(changes) : changes.forEach(({ index, text: words }) => onChange(index, words)))} />
      {ideas.length > 0 && (
        <div className="mt-3 space-y-1.5" aria-label="Rhyme ideas">
          {ideas.map((group) => (
            <div key={group.type} className="flex flex-wrap items-center gap-1.5">
              <span title={RHYME_TYPES[group.type].feel} className="w-20 shrink-0 text-[10px] font-black uppercase tracking-wider text-foreground/45">{RHYME_TYPES[group.type].label}</span>
              {group.words.map((word) => (
                <button key={word} type="button" onClick={() => insert(word)} className="rounded-full border border-foreground/15 px-2.5 py-1 text-xs text-foreground/80 hover:border-primary hover:text-foreground">{word}</button>
              ))}
            </div>
          ))}
        </div>
      )}
      {extra?.({ line, lineIndex: caretLine, insert, dict })}
    </section>
  )
}
