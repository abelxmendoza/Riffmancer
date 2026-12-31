import { useEffect, useMemo, useRef, useState } from 'react'
import { bestTake, describeScore, dropUnused, lineWindows, passesOf, playingTake, takesOfLine } from '../../studio/bestLines'
import { lineIdeas, linePrompt, sameLines, type LineIdeas } from '../../studio/lineWords'
import { mainVocals, type StudioProject } from '../../studio/project'
import { voiceTrack } from '../../studio/singMode'
import { clock } from '../../studio/timing'
import { takeColor } from './takeColors'
import { lineSyllables } from '../../lyrics/lineDoctor'
import { loadDict, type Dict } from '../../lyrics/words'

export interface LineBoardProps {
  project: StudioProject
  lines: { text: string; section: string }[]
  times: number[]
  duration: number
  /** The line at the playhead. */
  current: number
  /** Changes when Fret asks to see the list. */
  ask?: number
  busy: boolean
  editing?: number
  /** Shows only these lines, such as one part of the song that was clicked. */
  only?: { from: number; to: number; name: string }
  onShowAll?: () => void
  onEdit: (line: number | undefined) => void
  onChooseTake: (line: number, takeId: string) => void
  onBest: () => void
  onDropTakes: () => void
  onRedoLine: (line: number, start?: number) => void
  onPreviewTake: (line: number, takeId: string) => void
  onShortlist: (line: number, takeId: string) => void
  /** Deletes a take from one line, or everywhere when `everywhere`. */
  onDeleteTake?: (line: number, takeId: string, everywhere: boolean) => void
  onUseShortlist: () => void
  onPlayLine: (line: number) => void
  /** Returns how many lines changed; 0 when the words can't be a sung line. */
  onLineWords: (line: number, words: string, everywhere: boolean) => number
  /** Puts the next take on this main vocal track. */
  onSingOn?: (trackId: string) => void
  /** Adds another main vocal track, for lines that overlap. */
  onAddLead?: () => void
  /** Adds a harmony track and sings on it. */
  onAddHarmony?: () => void
}

const quiet = 'rounded-full px-3 py-1.5 text-sm font-bold text-foreground/70 hover:bg-foreground/10 hover:text-foreground disabled:opacity-40'
const small = 'rounded-full border border-foreground/20 px-4 py-2 text-sm font-bold text-foreground/80 hover:border-foreground/50 hover:text-foreground disabled:opacity-40'

/** Every line of the song with the takes you've sung of it. */
export function LineBoard(props: LineBoardProps) {
  const { project, lines, times, duration, current, busy, editing, only } = props
  const shownLine = (index: number) => !only || (index >= only.from && index < only.to)
  const voice = voiceTrack(project)
  const texts = useMemo(() => lines.map((line) => line.text), [lines])
  const windows = useMemo(() => lineWindows(times, project.sing?.notes, duration), [times, project.sing?.notes, duration])
  const passes = useMemo(() => passesOf(voice), [voice])
  const unused = useMemo(() => (voice ? passes.length - dropUnused(voice).passes!.length : 0), [voice, passes])
  const box = useRef<HTMLElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const [startLine, setStartLine] = useState<number>()
  /** The take whose buttons are showing, as `line|takeId`. */
  const [chosen, setChosen] = useState<string>()
  /** The take whose delete choices are open, as `line|takeId`. */
  const [deleting, setDeleting] = useState<string>()
  /** The line whose extra choices are open. */
  const [more, setMore] = useState<number>()
  const target = editing ?? current
  // Each part of the song folds away; the one you're at starts open.
  const sectionOf = (index: number) => { let at = Math.max(0, Math.min(index, lines.length - 1)); while (at > 0 && lines[at - 1]?.section === lines[at]?.section) at--; return at }
  const [openParts, setOpenParts] = useState<Set<number>>(() => new Set([sectionOf(only?.from ?? target)]))
  useEffect(() => { setOpenParts((open) => (open.has(sectionOf(only?.from ?? targetRef.current)) ? open : new Set([...open, sectionOf(only?.from ?? targetRef.current)]))) }, [props.ask, editing, only?.from]) // eslint-disable-line react-hooks/exhaustive-deps
  // Opens on the line you're at. Only the list scrolls after that, never the page.
  const targetRef = useRef(target)
  targetRef.current = target
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    const row = list.current?.querySelector<HTMLElement>(`[data-line="${Math.max(0, targetRef.current)}"]`)
    if (list.current) list.current.scrollTop = row ? row.offsetTop - 60 : 0
  }, [props.ask, editing, only?.from])
  const sung = windows.filter((window, line) => takesOfLine(passes, line, window).length).length
  const shortlisted = Object.values(voice?.lineShortlist ?? {}).reduce((sum, ids) => sum + ids.length, 0)
  const togglePart = (start: number) => setOpenParts((open) => { const next = new Set(open); if (next.has(start)) next.delete(start); else next.add(start); return next })

  return (
    <section ref={box} aria-label="My lines" className="scroll-mb-40 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-foreground">{only ? `Takes for ${only.name}` : 'My takes'}</h2>
          <p className="mt-0.5 text-sm text-foreground/65">
            {!passes.length ? 'Every take you sing is kept here, line by line.'
              : `${sung} of ${lines.length} lines sung. Each line keeps its own takes: tap one to hear it, use it or delete it.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {only && props.onShowAll && <button type="button" onClick={props.onShowAll} className={small}>Show every part</button>}
          {shortlisted > 0 && <button type="button" onClick={props.onUseShortlist} disabled={busy} className={small}>Use my ♥ takes ({shortlisted})</button>}
          {passes.length > 1 && <button type="button" onClick={props.onBest} disabled={busy} className={small} title="Picks the best take of each line for you">Auto-pick the best</button>}
          {unused > 0 && <button type="button" onClick={props.onDropTakes} disabled={busy} className={quiet} title="Deletes takes no line uses">Clear {unused} unused</button>}
        </div>
      </div>
      {props.onSingOn && (() => {
        const leads = [...mainVocals(project), ...project.tracks.filter((track) => track.kind === 'vocal' && track.role === 'harmony')]
        return (
          <div role="group" aria-label="Your vocal tracks" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-bold text-foreground/55">Singing on:</span>
            {leads.map((track) => (
              <button key={track.id} type="button" aria-pressed={track.id === voice?.id} disabled={busy} onClick={() => props.onSingOn?.(track.id)}
                title={`${track.name}: its own takes and its own sound (Settings → Voice sound)${track.role === 'harmony' ? '. The pitch lane shows its harmony notes.' : ''}`}
                className={`rounded-full border px-3 py-1 font-bold disabled:opacity-40 ${track.id === voice?.id ? 'border-red-500 bg-red-500/15 text-foreground' : 'border-foreground/20 text-foreground/70 hover:border-foreground/50'}`}>
                {track.id === voice?.id ? '● ' : ''}{track.name}{track.passes?.length ? ` · ${track.passes.length}` : ''}
              </button>
            ))}
            {voice && !leads.some((track) => track.id === voice.id) && <span className="rounded-full border border-red-500 bg-red-500/15 px-3 py-1 font-bold">● {voice.name}</span>}
            {props.onAddLead && <button type="button" onClick={props.onAddLead} disabled={busy} className={quiet} title="A second lead track for lines that overlap the first. Both count as your main vocals.">+ Another lead track</button>}
            {props.onAddHarmony && <button type="button" onClick={props.onAddHarmony} disabled={busy} className={quiet} title="A harmony track. The pitch lane shows harmony notes in the song’s key for you to sing.">+ Harmony</button>}
          </div>
        )
      })()}
      <ol ref={list} className="relative mt-3 max-h-[60vh] overflow-y-auto overscroll-contain">
        {lines.map((line, index) => {
          if (!shownLine(index)) return null
          const start = sectionOf(index)
          const first = index === start || index === only?.from
          const folded = !only && !openParts.has(start)
          let end = start
          while (end + 1 < lines.length && lines[end + 1].section === line.section) end++
          const header = first && (() => {
            const partSung = Array.from({ length: end - start + 1 }, (_, at) => takesOfLine(passes, start + at, windows[start + at]).length > 0).filter(Boolean).length
            return (
              <button type="button" aria-expanded={!folded} onClick={() => togglePart(start)} disabled={Boolean(only)}
                className="flex w-full items-center gap-2 rounded-xl px-2 pb-1 pt-3 text-left text-sm font-bold text-primary hover:bg-foreground/5 disabled:hover:bg-transparent">
                {!only && <span aria-hidden className={`inline-block transition-transform ${folded ? '' : 'rotate-90'}`}>▸</span>}
                <span className="min-w-0 truncate">{line.section}</span>
                <span className="ml-auto shrink-0 text-xs font-semibold text-foreground/50">{partSung ? `${partSung} of ${end - start + 1} sung` : `${end - start + 1} ${end === start ? 'line' : 'lines'}`}</span>
              </button>
            )
          })()
          if (folded) return header ? <li key={index} data-line={index}>{header}</li> : null
          const takes = takesOfLine(passes, index, windows[index], texts, project.sing?.was)
          const playingId = voice && playingTake(voice.clips, windows[index])
          const playing = takes.find((take) => take.pass.take.id === playingId)
          const best = takes.length > 1 ? bestTake(takes) : undefined
          const was = project.sing?.was?.[index]
          const note = playing?.old ? 'This take sings the old words. Sing it again.' : playing ? describeScore(playing.score) : ''
          return (
            <li key={index} data-line={index} aria-current={index === current || undefined}>
              {header}
              <div className={`rounded-2xl px-3 py-2 ${index === current ? 'bg-primary/10' : ''}`}>
                <div className="flex items-start gap-2">
                  <button type="button" onClick={() => props.onPlayLine(index)} disabled={busy} title="Play this line" className="min-w-0 flex-1 text-left disabled:cursor-default">
                    <span className="mr-3 font-mono text-xs text-foreground/50">{clock(times[index] ?? 0)}</span>
                    <span className="text-base font-semibold text-foreground">{line.text}</span>
                    {(note || was) && <span className={`block text-xs ${playing?.old ? 'text-amber-400' : 'text-foreground/55'}`}>{[note, was ? `AI singer: “${was}”` : ''].filter(Boolean).join(' · ')}</span>}
                  </button>
                  <button type="button" onClick={() => props.onRedoLine(index)} disabled={busy} className={quiet}>{takes.length ? '🎤 Sing again' : '🎤 Sing it'}</button>
                  <button type="button" onClick={() => setMore(more === index ? undefined : index)} aria-expanded={more === index} aria-label={`More for line ${index + 1}`} title="More" disabled={busy} className={quiet}>⋯</button>
                </div>
                {more === index && (
                  <div className="mt-1 flex flex-wrap gap-1 pl-1">
                    <button type="button" onClick={() => { setMore(undefined); setStartLine(startLine === index ? undefined : index) }} disabled={busy} className={quiet}>Start recording earlier</button>
                    <button type="button" onClick={() => { setMore(undefined); props.onEdit(editing === index ? undefined : index) }} disabled={busy} className={quiet}>Change the words</button>
                  </div>
                )}
                {takes.length > 0 && (
                  <div role="group" aria-label={`Takes of line ${index + 1}`} className="mt-2 flex flex-wrap items-center gap-1.5">
                    {takes.map((take) => {
                      // Counted per line: this line's first take is Take 1, however many lines other takes covered.
                      const number = takes.indexOf(take) + 1
                      const id = take.pass.take.id
                      const key = `${index}|${id}`
                      const on = id === playingId
                      const open = chosen === key
                      const picked = !take.old && best?.pass === take.pass
                      const saved = voice?.lineShortlist?.[index]?.includes(id) ?? false
                      const about = [on ? 'playing in your vocal' : '', take.old ? 'old words' : describeScore(take.score), picked ? 'best by estimate' : ''].filter(Boolean).join(', ')
                      return (
                        <div key={id} className={`flex flex-wrap items-center rounded-full border ${open ? 'border-foreground/40 bg-foreground/5' : on ? 'border-primary/60' : 'border-foreground/15'}`}>
                          <button type="button" aria-expanded={open} aria-label={`Take ${number}${on ? ', playing' : ''}`} title={about} onClick={() => { setDeleting(undefined); setChosen(open ? undefined : key) }}
                            className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold text-foreground">
                            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: takeColor(number - 1) }} />
                            Take {number}{picked ? ' ★' : ''}{saved ? ' ♥' : ''}{on && <span className="text-primary">✓</span>}
                          </button>
                          {open && deleting !== key && (
                            <>
                              <button type="button" disabled={busy} className={quiet} aria-label={`Listen to take ${number} of line ${index + 1}`} onClick={() => props.onPreviewTake(index, id)}>▶ Listen</button>
                              {!on && <button type="button" disabled={busy} className={quiet} aria-label={`Use take ${number} for line ${index + 1}`} onClick={() => props.onChooseTake(index, id)}>Use this</button>}
                              <button type="button" disabled={busy} className={quiet} aria-pressed={saved} aria-label={`Shortlist take ${number} of line ${index + 1}`} onClick={() => props.onShortlist(index, id)}>{saved ? '♥' : '♡'}</button>
                              {props.onDeleteTake && <button type="button" disabled={busy} className={`${quiet} hover:text-red-300`} aria-label={`Delete take ${number} of line ${index + 1}`} title="Delete" onClick={() => setDeleting(key)}>🗑</button>}
                            </>
                          )}
                          {open && deleting === key && props.onDeleteTake && (
                            <span role="group" aria-label={`Delete take ${number}`} className="flex flex-wrap items-center gap-1 pr-1">
                              <button type="button" disabled={busy} className={`${quiet} text-red-300`} onClick={() => { setDeleting(undefined); setChosen(undefined); props.onDeleteTake!(index, id, false) }}>Delete take {number}</button>
                              <button type="button" className={quiet} onClick={() => setDeleting(undefined)}>Cancel</button>
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              {startLine === index && <LineStart key={index} initial={Math.max(0, windows[index].from - 1.5)} end={windows[index].to} busy={busy} onRecord={(at) => { setStartLine(undefined); props.onRedoLine(index, at) }} />}
              {editing === index && <LineEditor key={index} project={project} lines={texts} index={index} onClose={() => props.onEdit(undefined)} onLineWords={props.onLineWords} />}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** Type new words for a line, or have Fret suggest some that fit the tune. */
function LineEditor({ project, lines, index, onClose, onLineWords }: { project: StudioProject; lines: string[]; index: number; onClose: () => void; onLineWords: LineBoardProps['onLineWords'] }) {
  const was = project.sing?.was?.[index]
  const original = was ?? lines[index]
  const [words, setWords] = useState(lines[index])
  const [dict, setDict] = useState<Dict>()
  useEffect(() => { void loadDict().then(setDict).catch(() => undefined) }, [])
  // Fret can change the line while it's open.
  useEffect(() => { setWords(lines[index]) }, [lines, index])
  const others = sameLines(lines, index).length
  const [everywhere, setEverywhere] = useState(true)
  const [ideas, setIdeas] = useState<LineIdeas>()
  const [thinking, setThinking] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [copied, setCopied] = useState(false)
  const seed = useRef(0)
  const have = lineSyllables(words, dict)
  const need = lineSyllables(original, dict)
  const save = (text: string) => {
    if (!text.trim()) { setProblem('Type the new words first.'); return }
    if (onLineWords(index, text, everywhere)) onClose()
    else setProblem('That reads as a section name, like “chorus” or “[bridge]”. Type the words you’ll sing.')
  }
  const suggest = async () => {
    setThinking(true)
    try {
      setIdeas(await lineIdeas(lines[index], { lyrics: lines.join('\n'), genre: project.genre, bpm: project.bpm, dict, seed: seed.current++ }))
    } finally {
      setThinking(false)
    }
  }
  return (
    <form onSubmit={(event) => { event.preventDefault(); save(words) }} className="mt-3 rounded-2xl bg-surface p-4">
      <label className="block text-sm font-bold text-foreground" htmlFor={`line-${index}`}>New words</label>
      <input id={`line-${index}`} autoFocus value={words} maxLength={200} autoComplete="off" onChange={(event) => { setWords(event.target.value); setProblem(undefined) }} onKeyDown={(event) => { if (event.key === 'Escape') onClose() }}
        aria-describedby={`line-${index}-fit`} className="mt-2 w-full rounded-xl border border-foreground/25 bg-background px-4 py-3 text-lg text-foreground focus:border-primary focus:outline-none" />
      <p id={`line-${index}-fit`} className={`mt-2 text-sm ${Math.abs(have - need) > 2 ? 'text-amber-400' : 'text-foreground/70'}`}>
        {have} {have === 1 ? 'syllable' : 'syllables'}. The tune was sung with {need}{Math.abs(have - need) > 2 ? `, so this may be ${have > need ? 'a squeeze' : 'a stretch'}` : ''}.
      </p>
      {others > 0 && (
        <label className="mt-2 flex items-center gap-2 text-sm text-foreground/80"><input type="checkbox" checked={everywhere} onChange={(event) => setEverywhere(event.target.checked)} className="h-4 w-4 accent-primary" />Also change it in the {others === 1 ? 'other place' : `${others} other places`} it’s sung</label>
      )}
      {problem && <p role="alert" className="mt-2 text-sm font-semibold text-red-400">{problem}</p>}
      {ideas && (
        <div className="mt-3" aria-live="polite">
          <p className="text-sm text-foreground/70">{ideas.ideas.length ? (ideas.live ? 'Fret’s ideas. Tap one to try it.' : 'Quick word swaps from Fret. Tap one to try it. For whole new lines, copy the prompt into any AI chat.') : 'Fret has no word swaps for this one. Copy the prompt into any AI chat to get whole new lines.'}</p>
          <div className="mt-2 flex flex-wrap gap-2">{ideas.ideas.map((idea) => <button key={idea.text} type="button" onClick={() => { setWords(idea.text); setProblem(undefined) }} className="rounded-xl bg-foreground/10 px-3 py-2 text-left text-sm font-semibold text-foreground hover:bg-foreground/20">{idea.text}</button>)}</div>
          {ideas.rhymes.length > 0 && <p className="mt-2 text-sm text-foreground/70">Rhymes with the last word: {ideas.rhymes.join(', ')}</p>}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="submit" className="btn-primary">Use these words</button>
        <button type="button" onClick={() => void suggest()} disabled={thinking} className={small}>{thinking ? 'Thinking…' : ideas ? 'More ideas' : 'Ask Fret for ideas'}</button>
        <button type="button" onClick={() => { void navigator.clipboard?.writeText(linePrompt(lines, index, dict)).then(() => setCopied(true)).catch(() => setProblem('Your browser didn’t allow copying.')) }} className={small}>{copied ? 'Copied' : 'Copy a prompt'}</button>
        {was && <button type="button" onClick={() => save(was)} className={small}>Put the original back</button>}
        <button type="button" onClick={onClose} className={quiet}>Cancel</button>
      </div>
      <p className="mt-3 text-sm text-foreground/60">The AI singer keeps singing the old words, so record this line yourself.</p>
    </form>
  )
}

/** A per-line punch point, in song seconds. Earlier takes are never overwritten. */
function LineStart({ initial, end, busy, onRecord }: { initial: number; end: number; busy: boolean; onRecord: (at: number) => void }) {
  const [value, setValue] = useState(initial.toFixed(2))
  const at = Number(value)
  const valid = value.trim() !== '' && Number.isFinite(at) && at >= 0 && at < end
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-2xl bg-surface p-3">
      <label className="text-sm font-bold">Start at (seconds)
        <input type="number" min={0} max={end} step={0.01} value={value} onChange={(event) => setValue(event.target.value)} className="ml-2 w-24 rounded-lg border border-foreground/20 bg-background px-2 py-1 font-mono" />
      </label>
      <button type="button" disabled={busy || !valid} className={small} onClick={() => onRecord(at)}>Record fresh take</button>
      <span className="text-xs text-foreground/60">Count-in starts before this point. Previous takes stay saved.</span>
    </div>
  )
}
