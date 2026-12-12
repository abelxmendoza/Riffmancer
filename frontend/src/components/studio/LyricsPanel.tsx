import { useEffect, useMemo, useRef, useState } from 'react'
import { addBot } from '../../assistant/fretChat'
import { getGenre } from '../../beatmaker/genres'
import { analyzeLyrics, autoTimes, lineAt, type LyricsReport } from '../../lyrics/analyze'
import { FEELINGS, findFeeling, hookIdeas, metaphors, shapeFor, TECHNIQUES, type FeelingBank } from '../../lyrics/brainstorm'
import { parseLyricsAsk } from '../../lyrics/bus'
import { askCoach, probeCoach } from '../../lyrics/coach'
import { findRhymes, loadDict, type Dict, type RhymeResults } from '../../lyrics/words'
import type { StudioLyrics } from '../../studio/project'
import { clock } from '../../studio/timing'

type Tab = 'write' | 'ideas' | 'karaoke'

/** Start time per line: tapped where tapped, else from the bars each line needs. */
export function lineTimes(lyrics: StudioLyrics, report: LyricsReport, bpm: number, beatsPerBar: number): number[] {
  const auto = autoTimes(report, { bpm, beatsPerBar, startBar: lyrics.startBar })
  return auto.map((time, index) => lyrics.times[index] ?? time)
}

/** Follows the transport and says which line is being sung. Re-renders only when the line changes. */
export function useCurrentLine(times: number[], getPosition: () => number, progressRef?: React.RefObject<HTMLDivElement | null>) {
  const [current, setCurrent] = useState(-1)
  const timesRef = useRef(times)
  timesRef.current = times
  useEffect(() => {
    let frame = 0
    let last = -2
    const loop = () => {
      const seconds = getPosition()
      const list = timesRef.current
      const index = lineAt(list, seconds)
      if (index !== last) { last = index; setCurrent(index) }
      if (progressRef?.current) {
        const start = list[index] ?? 0
        const end = list[index + 1] ?? start + 4
        progressRef.current.style.transform = `scaleX(${index < 0 ? 0 : Math.min(1, Math.max(0, (seconds - start) / Math.max(0.1, end - start)))})`
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [getPosition, progressRef])
  return current
}

/** Two lines of lyrics that follow the song, shown by the transport while you record. */
export function KaraokeStrip({ lines, times, getPosition }: { lines: string[]; times: number[]; getPosition: () => number }) {
  const progress = useRef<HTMLDivElement>(null)
  const current = useCurrentLine(times, getPosition, progress)
  const now = current < 0 ? '♪ …' : lines[current]
  const next = lines[current + 1]
  return (
    <div className="w-full basis-full rounded-2xl border border-primary/30 bg-background/70 px-4 py-2" aria-live="off">
      <p className="truncate font-display text-xl font-black text-primary sm:text-2xl">{now}</p>
      <div className="mt-1 h-0.5 overflow-hidden rounded bg-foreground/10"><div ref={progress} className="h-full origin-left bg-primary" style={{ transform: 'scaleX(0)' }} /></div>
      <p className="mt-1 truncate text-sm text-foreground/50">{next ?? ' '}</p>
    </div>
  )
}

interface LyricsPanelProps {
  lyrics: StudioLyrics
  bpm: number
  beatsPerBar: number
  genreId: string
  onChange: (lyrics: StudioLyrics) => void
  getPosition: () => number
  playing: boolean
  /** Starts playback from a time (for tapping timings). */
  onPlayFrom: (seconds: number) => void
  /** A request from Fret, with a counter so the same request twice still runs. */
  request?: { text: string; id: number }
}

const STRESS = (stress: number[]) => stress.map((value) => (value ? '●' : '·')).join('')

/** Write lyrics against the beat, brainstorm with Fret, and sing along karaoke-style while recording. */
export function LyricsPanel({ lyrics, bpm, beatsPerBar, genreId, onChange, getPosition, playing, onPlayFrom, request }: LyricsPanelProps) {
  const [tab, setTab] = useState<Tab>(lyrics.text ? 'write' : 'ideas')
  const [dict, setDict] = useState<Dict>()
  const [feeling, setFeeling] = useState<FeelingBank>(FEELINGS[0])
  const [about, setAbout] = useState('')
  const [seed, setSeed] = useState(1)
  const [rhymeWord, setRhymeWord] = useState('')
  const [rhymes, setRhymes] = useState<RhymeResults & { word: string }>()
  const [hookLine, setHookLine] = useState('')
  const [question, setQuestion] = useState('')
  const [coach, setCoach] = useState<{ state: 'idle' | 'busy' | 'done' | 'error'; text: string }>({ state: 'idle', text: '' })
  const [live, setLive] = useState(false)
  const [tapping, setTapping] = useState(false)

  useEffect(() => { void loadDict().then(setDict).catch(() => undefined) }, [])
  useEffect(() => { void probeCoach().then(setLive) }, [])

  const report = useMemo(() => analyzeLyrics(lyrics.text, { bpm, beatsPerBar, genreId, dict }), [lyrics.text, bpm, beatsPerBar, genreId, dict])
  const times = useMemo(() => lineTimes(lyrics, report, bpm, beatsPerBar), [lyrics, report, bpm, beatsPerBar])
  const lines = report.lines.map((line) => line.text)
  const genre = getGenre(genreId)
  const shape = shapeFor(genreId)
  const random = useMemo(() => { let state = seed * 9301 + 49297; return () => { state = (state * 9301 + 49297) % 233280; return state / 233280 } }, [seed])
  const ideas = useMemo(() => metaphors(feeling, random, 5), [feeling, random])

  const lookUpRhymes = (word: string) => {
    setRhymeWord(word)
    if (!dict || !word.trim()) return undefined
    const found = { ...findRhymes(word, dict, 30), word }
    setRhymes(found)
    return found
  }

  const askTheCoach = async (ask: string) => {
    if (!ask.trim()) return
    setTab('ideas')
    if (!live) {
      setCoach({ state: 'done', text: [`Offline tips for "${ask.trim()}":`, ...report.tips.slice(0, 4)].join('\n• ') })
      return
    }
    setCoach({ state: 'busy', text: '' })
    try {
      const answer = await askCoach({ ask, lyrics: lyrics.text, genre: genre.name, bpm, feeling: about || feeling.label })
      setCoach({ state: 'done', text: answer })
    } catch (reason) {
      setCoach({ state: 'error', text: reason instanceof Error ? reason.message : 'The coach is unreachable.' })
    }
  }

  // Requests from Fret.
  const handled = useRef(0)
  useEffect(() => {
    if (!request || request.id === handled.current) return
    handled.current = request.id
    const ask = parseLyricsAsk(request.text)
    if (ask.kind === 'karaoke') {
      onChange({ ...lyrics, karaoke: true })
      setTab('karaoke')
      addBot(lines.length ? '🎤 Karaoke is on: your lyrics follow the song by the transport. Hit record and sing. Tap the timing in the Karaoke tab if a line comes in early or late.' : '🎤 Karaoke is on, but there are no lyrics yet. Paste or write them in the Lyrics panel first.')
    } else if (ask.kind === 'rhymes') {
      setTab('ideas')
      if (!dict) { setRhymeWord(ask.word); addBot(`Looking up rhymes for "${ask.word}" in the Lyrics panel.`); return }
      const found = lookUpRhymes(ask.word)
      addBot(found?.known ? `Rhymes for "${ask.word}":` : `I don't know "${ask.word}" yet. Try a more common word.`, found?.known ? { list: [`Perfect: ${found.perfect.slice(0, 12).join(', ') || 'none'}`, `Near: ${found.near.slice(0, 12).join(', ') || 'none'}`] } : {})
    } else if (ask.kind === 'metaphor') {
      const bank = findFeeling(ask.feeling) ?? FEELINGS[0]
      setFeeling(bank)
      setAbout(ask.feeling)
      setTab('ideas')
      addBot(`Some fresh images for ${bank.label.toLowerCase()}:`, { list: metaphors(bank, Math.random, 4) })
    } else {
      void askTheCoach(ask.question)
      addBot(live ? '✍️ Asking the lyrics coach. The answer is in the Lyrics panel.' : '✍️ Opened the Lyrics panel with tips for your words. (Live coaching needs the AI key on the server.)')
    }
  }, [request]) // eslint-disable-line react-hooks/exhaustive-deps

  // Rhymes asked for before the dictionary loaded.
  useEffect(() => { if (dict && rhymeWord && !rhymes) lookUpRhymes(rhymeWord) }, [dict]) // eslint-disable-line react-hooks/exhaustive-deps

  // Tap timing: each press of Space or the button stamps the next line's start.
  const tapIndex = useRef(0)
  const tap = () => {
    const index = tapIndex.current
    if (index >= lines.length) { setTapping(false); return }
    const next = [...lyrics.times]
    while (next.length < lines.length) next.push(null)
    next[index] = Math.round(getPosition() * 100) / 100
    tapIndex.current = index + 1
    onChange({ ...lyrics, times: next })
    if (index + 1 >= lines.length) setTapping(false)
  }
  const tapRef = useRef(tap)
  tapRef.current = tap
  useEffect(() => {
    if (!tapping) return
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' && event.key !== 'Enter') return
      event.preventDefault()
      event.stopPropagation()
      tapRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [tapping])

  const startTapping = () => {
    tapIndex.current = 0
    onChange({ ...lyrics, times: lines.map(() => null) })
    setTapping(true)
    onPlayFrom(0)
  }

  const karaokeProgress = useRef<HTMLDivElement>(null)
  const current = useCurrentLine(times, getPosition, karaokeProgress)

  const tabButton = (value: Tab, label: string) => (
    <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={`rounded-full px-3 py-1.5 text-xs font-bold ${tab === value ? 'bg-secondary text-background' : 'bg-foreground/5 text-foreground/60 hover:text-foreground'}`}>{label}</button>
  )

  return (
    <section aria-label="Lyrics" className="rounded-3xl border border-foreground/10 bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-black uppercase tracking-[0.2em] text-foreground/60">Lyrics</h2>
          <p className="mt-1 text-xs text-foreground/50">{genre.name} · {bpm} BPM · {lines.length} lines{dict ? '' : ' · loading rhymes…'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-2" role="tablist">{tabButton('write', '✍️ Write')}{tabButton('ideas', '💡 Brainstorm')}{tabButton('karaoke', '🎤 Karaoke')}</div>
          <label className="flex items-center gap-1.5 rounded-full border border-primary/40 px-3 py-1.5 text-xs font-bold text-foreground/80">
            <input type="checkbox" checked={lyrics.karaoke} onChange={(event) => onChange({ ...lyrics, karaoke: event.target.checked })} className="accent-[var(--color-primary)]" />
            Lyrics by the record button
          </label>
        </div>
      </div>

      {tab === 'write' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <label htmlFor="lyrics-text" className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Your lyrics <span className="normal-case tracking-normal text-foreground/40">(mark parts with [Verse], [Chorus]…)</span></label>
            <textarea
              id="lyrics-text"
              value={lyrics.text}
              onChange={(event) => onChange({ ...lyrics, text: event.target.value })}
              onKeyDown={(event) => event.stopPropagation()}
              onKeyUp={(event) => event.stopPropagation()}
              rows={16}
              placeholder={'[Verse]\nOne plate in the sink, the TV talks to no one\n…\n\n[Chorus]\n…'}
              className="mt-1 w-full resize-y rounded-2xl border border-foreground/15 bg-background p-3 font-mono text-sm leading-6 text-foreground placeholder:text-foreground/30 focus:border-primary focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-foreground/45">Saved with your session, in this browser only.</p>
          </div>
          <div className="min-w-0 space-y-3">
            <ul className="space-y-1.5 text-sm">
              {report.tips.slice(0, 4).map((tip) => <li key={tip} className="rounded-xl bg-primary/5 px-3 py-2 text-xs leading-5 text-foreground/80">💡 {tip}</li>)}
            </ul>
            {report.hook && <p className="text-xs text-foreground/70"><strong className="text-foreground">Hook:</strong> “{report.hook}”{report.repeatedLines[0] ? ` (×${report.repeatedLines[0].count})` : ''}</p>}
            {report.sections.length > 0 && <p className="text-xs text-foreground/60">{report.sections.map((section) => `${section.name}: ${section.scheme}`).join(' · ')} <span className="text-foreground/40">(rhyme scheme, x = no rhyme)</span></p>}
            <p className="text-xs text-foreground/60">Imagery: {Math.round(report.imagery * 100)}% concrete {report.imagery < 0.35 && report.lines.length >= 4 ? '(try more things you can see and hear)' : ''}</p>
            <ol className="max-h-[22rem] space-y-1 overflow-y-auto pr-1">
              {report.lines.map((line) => (
                <li key={line.index} className="rounded-xl border border-foreground/10 px-3 py-1.5">
                  <div className="flex items-baseline gap-2 text-xs">
                    <span className="w-5 shrink-0 font-black text-secondary">{line.rhyme || '·'}</span>
                    <span className="min-w-0 flex-1 truncate text-foreground/85">{line.text}</span>
                    <span className="shrink-0 font-mono text-[10px] text-foreground/50" title="Syllables, and how many bars it takes at this tempo">{line.syllables} syl · {line.bars.toFixed(1)} bar</span>
                  </div>
                  <p className="pl-7 font-mono text-[10px] tracking-widest text-foreground/35" title="Stressed syllables (●) should land on strong beats">{STRESS(line.stress)}</p>
                  {line.notes.map((note) => <p key={note} className="pl-7 text-[11px] leading-4 text-amber-300/90">{note}</p>)}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {tab === 'ideas' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <label className="block">
              <span className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">What do you want to get out?</span>
              <input value={about} onChange={(event) => { setAbout(event.target.value); const found = findFeeling(event.target.value); if (found) setFeeling(found) }} onKeyDown={(event) => event.stopPropagation()} placeholder="she left and I can't sleep" className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm text-foreground placeholder:text-foreground/35 focus:border-primary focus:outline-none" />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {FEELINGS.map((bank) => <button key={bank.id} type="button" onClick={() => setFeeling(bank)} className={`rounded-full px-3 py-1 text-xs font-bold ${bank.id === feeling.id ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/70 hover:border-primary'}`}>{bank.label}</button>)}
            </div>
            <div className="rounded-2xl border border-foreground/10 p-3 text-xs leading-5">
              <p className="font-black text-foreground">Show it, don't say it</p>
              <ul className="mt-1 list-disc pl-4 text-foreground/75">{feeling.images.map((image) => <li key={image}>{image}</li>)}</ul>
              <p className="mt-2 text-foreground/60"><strong className="text-foreground/80">Places:</strong> {feeling.places.join(' · ')}</p>
              <p className="text-foreground/60"><strong className="text-foreground/80">Objects:</strong> {feeling.objects.join(' · ')}</p>
              <p className="text-foreground/60"><strong className="text-foreground/80">Verbs:</strong> {feeling.verbs.join(' · ')}</p>
              <p className="mt-2 font-black text-foreground">Ask yourself</p>
              <ul className="list-disc pl-4 text-foreground/75">{feeling.questions.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
            <div className="rounded-2xl border border-foreground/10 p-3 text-xs leading-5">
              <div className="flex items-center justify-between"><p className="font-black text-foreground">Metaphors to steal from yourself</p><button type="button" onClick={() => setSeed((value) => value + 1)} className="rounded-full border border-foreground/15 px-2 py-0.5 text-[11px] font-bold text-foreground/70 hover:border-primary">🎲 More</button></div>
              <ul className="mt-1 list-disc pl-4 text-foreground/75">{ideas.map((idea) => <li key={idea}>{idea}</li>)}</ul>
            </div>
          </div>
          <div className="space-y-3">
            <form className="rounded-2xl border border-foreground/10 p-3 text-xs" onSubmit={(event) => { event.preventDefault(); lookUpRhymes(rhymeWord) }}>
              <label className="font-black text-foreground" htmlFor="rhyme-word">Rhymes</label>
              <div className="mt-1 flex gap-2">
                <input id="rhyme-word" value={rhymeWord} onChange={(event) => setRhymeWord(event.target.value)} onKeyDown={(event) => event.stopPropagation()} placeholder="fire" className="min-w-0 flex-1 rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none" />
                <button type="submit" disabled={!dict} className="rounded-full bg-primary px-3 py-1.5 font-black text-background disabled:opacity-40">Find</button>
              </div>
              {rhymes && (rhymes.known
                ? <div className="mt-2 space-y-1 leading-5"><p><strong className="text-foreground/80">Perfect:</strong> <span className="text-foreground/70">{rhymes.perfect.join(', ') || 'none'}</span></p><p><strong className="text-foreground/80">Near:</strong> <span className="text-foreground/70">{rhymes.near.join(', ') || 'none'}</span></p></div>
                : <p className="mt-2 text-foreground/60">I don't know "{rhymes.word}". Try a more common word.</p>)}
              {report.lines.length > 0 && <p className="mt-2 text-foreground/50">Your line endings: {[...new Set(report.lines.map((line) => line.endWord).filter(Boolean))].slice(0, 10).map((word) => <button key={word} type="button" onClick={() => lookUpRhymes(word)} className="mr-1 underline decoration-dotted hover:text-primary">{word}</button>)}</p>}
            </form>
            <div className="rounded-2xl border border-foreground/10 p-3 text-xs leading-5">
              <p className="font-black text-foreground">Make it a hook</p>
              <input value={hookLine || report.hook || ''} onChange={(event) => setHookLine(event.target.value)} onKeyDown={(event) => event.stopPropagation()} placeholder="your strongest line" className="mt-1 w-full rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none" />
              <ul className="mt-2 list-disc pl-4 text-foreground/75">{hookIdeas(hookLine || report.hook || '').map((idea) => <li key={idea}>{idea}</li>)}</ul>
            </div>
            <form className="rounded-2xl border border-secondary/40 bg-secondary/5 p-3 text-xs" onSubmit={(event) => { event.preventDefault(); void askTheCoach(question) }}>
              <label htmlFor="coach-ask" className="font-black text-secondary">Ask the coach {live ? '(live AI)' : '(offline tips)'}</label>
              <div className="mt-1 flex gap-2">
                <input id="coach-ask" value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => event.stopPropagation()} placeholder="How do I make the chorus hit harder?" className="min-w-0 flex-1 rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none" />
                <button type="submit" disabled={coach.state === 'busy'} className="rounded-full bg-secondary px-3 py-1.5 font-black text-background disabled:opacity-40">{coach.state === 'busy' ? '…' : 'Ask'}</button>
              </div>
              {coach.text && <p role={coach.state === 'error' ? 'alert' : undefined} className="mt-2 whitespace-pre-wrap leading-5 text-foreground/80">{coach.text}</p>}
            </form>
            <details className="rounded-2xl border border-foreground/10 p-3 text-xs leading-5">
              <summary className="cursor-pointer font-black text-foreground">Song shape for {shape.name}</summary>
              <ol className="mt-1 list-decimal pl-4 text-foreground/75">{shape.parts.map((part, index) => <li key={`${part}-${index}`}>{part}</li>)}</ol>
              <p className="mt-1 text-foreground/60">{shape.note}</p>
              <p className="mt-2 text-foreground/60"><strong className="text-foreground/80">Delivery:</strong> {report.delivery.tip}</p>
            </details>
            <details className="rounded-2xl border border-foreground/10 p-3 text-xs leading-5">
              <summary className="cursor-pointer font-black text-foreground">Songwriting and poetry tricks</summary>
              <ul className="mt-1 space-y-1.5">{TECHNIQUES.map((item) => <li key={item.name}><strong className="text-foreground/85">{item.name}:</strong> <span className="text-foreground/70">{item.how}</span> <span className="text-foreground/45">{item.example}</span></li>)}</ul>
            </details>
          </div>
        </div>
      )}

      {tab === 'karaoke' && (
        <div className="space-y-4">
          {!lines.length ? (
            <p className="rounded-2xl border border-dashed border-foreground/15 p-6 text-center text-sm text-foreground/60">Write or paste your lyrics in the Write tab first.</p>
          ) : (
            <>
              <div className="rounded-3xl border border-primary/30 bg-background/70 px-5 py-6 text-center">
                <p className="truncate text-sm text-foreground/35">{lines[current - 1] ?? ' '}</p>
                <p className="mt-2 font-display text-2xl font-black text-primary sm:text-4xl">{current < 0 ? '♪ Get ready…' : lines[current]}</p>
                <div className="mx-auto mt-2 h-1 max-w-md overflow-hidden rounded bg-foreground/10"><div ref={karaokeProgress} className="h-full origin-left bg-primary" style={{ transform: 'scaleX(0)' }} /></div>
                <p className="mt-3 truncate text-lg text-foreground/60">{lines[current + 1] ?? ' '}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {tapping ? (
                  <>
                    <button type="button" onClick={tap} className="rounded-full bg-primary px-5 py-2.5 text-sm font-black text-background">Tap: line {Math.min(tapIndex.current + 1, lines.length)} starts now (Space)</button>
                    <button type="button" onClick={() => setTapping(false)} className="rounded-full border border-foreground/15 px-3 py-2 font-bold text-foreground/70">Stop tapping</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={startTapping} className="rounded-full border border-primary/60 px-4 py-2 font-black text-primary hover:bg-primary hover:text-background">⏱ Tap the timing</button>
                    <label className="flex items-center gap-2 font-bold text-foreground/60">Auto timing starts at bar
                      <input type="number" min={1} max={200} value={lyrics.startBar} onChange={(event) => onChange({ ...lyrics, startBar: Math.max(1, Math.min(200, Number(event.target.value) || 1)) })} className="w-16 rounded-lg border border-foreground/15 bg-background px-2 py-1 font-mono text-sm text-foreground" />
                    </label>
                    {lyrics.times.some((time) => time !== null) && <button type="button" onClick={() => onChange({ ...lyrics, times: [] })} className="rounded-full border border-foreground/15 px-3 py-2 font-bold text-foreground/70">Clear taps, use auto</button>}
                  </>
                )}
                <span className="text-foreground/45">{playing ? 'Playing' : 'Press play or record'}: the lyrics follow the song.</span>
              </div>
              <p className="text-xs leading-5 text-foreground/50">Auto timing gives each line the bars it needs at {bpm} BPM. For exact timing, hit “Tap the timing”, the song plays from the start, and you press Space as each line should begin. Then arm a track and record: the lyrics scroll while you sing.</p>
              <ol className="grid gap-1 text-xs sm:grid-cols-2">
                {lines.map((line, index) => <li key={`${index}-${line}`} className={`flex gap-2 rounded-lg px-2 py-1 ${index === current ? 'bg-primary/15 text-foreground' : 'text-foreground/60'}`}><span className="w-12 shrink-0 font-mono text-foreground/45">{clock(times[index] ?? 0)}</span><span className="truncate">{line}</span>{lyrics.times[index] !== null && lyrics.times[index] !== undefined && <span title="Tapped" className="text-secondary">•</span>}</li>)}
              </ol>
            </>
          )}
        </div>
      )}
    </section>
  )
}
