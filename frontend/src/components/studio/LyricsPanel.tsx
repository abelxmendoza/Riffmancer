import { VisualSelect } from '../ui/VisualSelect'
import { SECTION_LABEL } from '../ui/PlayButton'
import { useEffect, useMemo, useRef, useState } from 'react'
import { addBot } from '../../assistant/fretChat'
import { getGenre } from '../../beatmaker/genres'
import { autoTimes, lineAt, type LyricsReport } from '../../lyrics/analyze'
import { FEELINGS, findFeeling, hookIdeas, metaphors, shapeFor, TECHNIQUES, type FeelingBank } from '../../lyrics/brainstorm'
import { parseLyricsAsk } from '../../lyrics/bus'
import { fetchInspiration, parseInspirationAsk, studySummary, type InspirationAsk, type InspirationStudy } from '../../lyrics/inspiration'
import { askCoach, probeCoach } from '../../lyrics/coach'
import { beatLabel, stressMarks, type LineStress } from '../../lyrics/prosody'
import { findRhymes, RHYME_TYPES, rhymesByType, rhymeType, type Dict, type RhymeGroup, type RhymeResults } from '../../lyrics/words'
import { firstSungBar, homeNote, keyLabel, mapBeat, noteLabel, planLyrics, planText, type BeatMap, type LineGuide, type PlanSection, type Voice } from '../../lyrics/guide'
import { NOTE_NAMES, noteName } from '../../beatmaker/theory'
import type { SongInput } from '../../song/listen'
import type { LyricsGuideSettings, StudioLyrics } from '../../studio/project'
import { clock } from '../../studio/timing'
import { readTimedLyrics, STARTER_LYRICS } from '../../studio/lyrics'

type Tab = 'write' | 'ideas' | 'karaoke'

/** Start time per line: tapped where tapped, else from the bars each line needs. */
export function lineTimes(lyrics: StudioLyrics, report: LyricsReport, bpm: number, beatsPerBar: number): number[] {
  const auto = autoTimes(report, { bpm, beatsPerBar, startBar: lyrics.startBar, beatSections: lyrics.guide?.map?.bpm === bpm ? lyrics.guide.map.sections : undefined })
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
/** One-line cue for a sung line: shape, range, the held word, and the first effect. */
export function guideCue(guide: LineGuide | undefined): string {
  if (!guide) return ''
  return [guide.unpitched ? guide.delivery : `${guide.contour} ${guide.range}`, guide.hold ? `hold “${guide.hold.word}” ${guide.hold.beats} beats` : '', guide.effects[0] ?? ''].filter(Boolean).join(' · ')
}

export function KaraokeStrip({ lines, times, getPosition, guides }: { lines: string[]; times: number[]; getPosition: () => number; guides?: LineGuide[] }) {
  const progress = useRef<HTMLDivElement>(null)
  const current = useCurrentLine(times, getPosition, progress)
  const now = current < 0 ? '♪ …' : lines[current]
  const next = lines[current + 1]
  const cue = guideCue(guides?.[current < 0 ? 0 : current])
  return (
    <div className="w-full basis-full rounded-2xl border border-primary/30 bg-background/70 px-4 py-2" aria-live="off">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate font-display text-xl font-black text-primary sm:text-2xl">{now}</p>
        {cue && <p className="hidden shrink-0 font-mono text-[11px] text-secondary sm:block">{cue}</p>}
      </div>
      <div className="mt-1 h-0.5 overflow-hidden rounded bg-foreground/10"><div ref={progress} className="h-full origin-left bg-primary" style={{ transform: 'scaleX(0)' }} /></div>
      <p className="mt-1 truncate text-sm text-foreground/50">{next ?? ' '}</p>
    </div>
  )
}

interface LyricsPanelProps {
  lyrics: StudioLyrics
  dict?: Dict
  report: LyricsReport
  times: number[]
  guides: LineGuide[]
  guide: LyricsGuideSettings
  /** The instrumental's audio and where it sits in the song (seconds), for listening to the beat. */
  getInstrumental?: () => (SongInput & { start: number }) | undefined
  /** Changes the session tempo. */
  onTempo?: (bpm: number) => void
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

/** Fret's one-line take on a rhyme group: what it is and how it feels. */
const rhymeLine = (group: RhymeGroup, count = 10) => `${RHYME_TYPES[group.type].label} (${RHYME_TYPES[group.type].feel}): ${group.words.slice(0, count).join(', ')}`

/** Stress marks per word, with the beat each stressed syllable lands on (↗ = pickup before the beat). */
function StressRow({ prosody, beatsPerBar }: { prosody: LineStress; beatsPerBar: number }) {
  const words: LineStress['syllables'][] = []
  for (const syllable of prosody.syllables) (words[syllable.wordIndex] ??= []).push(syllable)
  return (
    <p className="flex flex-wrap gap-x-2 pl-7 font-mono text-[10px] leading-4 text-foreground/40" title={prosody.hint ?? 'Stressed syllables (●) on the beat number shown; weak ones (·) in between'}>
      {words.filter(Boolean).map((syllables) => (
        <span key={`${syllables[0].wordIndex}`} title={syllables[0].word}>
          {syllables.map((syllable) => {
            const label = syllable.level === 2 || syllable.beat < 0 ? beatLabel(syllable.beat, beatsPerBar) : ''
            return <span key={syllable.syllable} className={syllable.beat < 0 ? 'text-secondary/70' : syllable.level === 2 ? 'text-foreground/70' : undefined}>{stressMarks([syllable])}{label && <sup className="text-[8px] text-primary/80">{label}</sup>}</span>
          })}
        </span>
      ))}
    </p>
  )
}

/** Write lyrics against the beat, brainstorm with Fret, and sing along karaoke-style while recording. */
export function LyricsPanel({ lyrics, dict, report, times, guides, guide, getInstrumental, onTempo, bpm, beatsPerBar, genreId, onChange, getPosition, playing, onPlayFrom, request }: LyricsPanelProps) {
  const [tab, setTab] = useState<Tab>(lyrics.text ? 'write' : 'ideas')
  const [feeling, setFeeling] = useState<FeelingBank>(FEELINGS[0])
  const [about, setAbout] = useState('')
  const [seed, setSeed] = useState(1)
  const [rhymeWord, setRhymeWord] = useState('')
  const [rhymes, setRhymes] = useState<RhymeResults & { word: string; groups: RhymeGroup[] }>()
  const [hookLine, setHookLine] = useState('')
  const [question, setQuestion] = useState('')
  const [coach, setCoach] = useState<{ state: 'idle' | 'busy' | 'done' | 'error'; text: string }>({ state: 'idle', text: '' })
  const [live, setLive] = useState(false)
  const [tapping, setTapping] = useState(false)

  useEffect(() => { void probeCoach().then(setLive) }, [])

  // ---- Inspiration from other artists (studied on the server, lyrics never shown) ----
  const [inspireText, setInspireText] = useState('')
  const [inspiration, setInspiration] = useState<{ state: 'idle' | 'busy' | 'done' | 'error'; study?: InspirationStudy; error?: string; label?: string }>({ state: 'idle' })
  const inspire = async (ask: InspirationAsk, fromFret = false) => {
    const label = ask.album ? `${ask.artists.join(' & ')} – ${ask.album}` : ask.songs.length ? `${ask.songs.join(', ')}${ask.artists.length ? ` by ${ask.artists.join(' & ')}` : ''}` : ask.artists.join(', ')
    setTab('ideas')
    setInspiration({ state: 'busy', label })
    if (fromFret) addBot(`📚 Reading ${label} with Firecrawl. A whole album takes up to a minute. I'll study themes, images and rhyme, and never copy their lines.`)
    try {
      const study = await fetchInspiration(ask)
      setInspiration({ state: 'done', study, label })
      if (fromFret) { const summary = studySummary(study); addBot(summary.text, { list: [...summary.list, ...study.prompts.slice(0, 2).map((prompt) => `✍️ ${prompt}`)] }) }
    } catch (reason) {
      const error = reason instanceof Error ? reason.message : 'The lookup failed.'
      setInspiration({ state: 'error', error, label })
      if (fromFret) addBot(`I couldn't read ${label}: ${error}`)
    }
  }

  const [listening, setListening] = useState<{ state: 'idle' | 'busy' | 'error'; text?: string }>({ state: 'idle' })
  const [plan, setPlan] = useState<PlanSection[]>()
  const setGuide = (changes: Partial<LyricsGuideSettings>) => onChange({ ...lyrics, guide: { ...guide, ...changes } })
  const lines = report.lines.map((line) => line.text)
  const genre = getGenre(genreId)
  const shape = shapeFor(genreId)
  const random = useMemo(() => { let state = seed * 9301 + 49297; return () => { state = (state * 9301 + 49297) % 233280; return state / 233280 } }, [seed])
  const ideas = useMemo(() => metaphors(feeling, random, 5), [feeling, random])

  // ---- Writing to the beat ----
  const listenToBeat = async (atBpm = bpm): Promise<BeatMap | undefined> => {
    const audio = getInstrumental?.()
    if (!audio) { setListening({ state: 'error', text: 'Import an instrumental first (the Import button at the top, or "Sing over it" from Create).' }); return undefined }
    setListening({ state: 'busy' })
    // Let the "listening" state paint before the number crunching.
    await new Promise((resolve) => setTimeout(resolve, 30))
    try {
      const map = mapBeat(audio, { bpm: atBpm, beatsPerBar, start: audio.start, genreId })
      onChange({ ...lyrics, guide: { ...guide, map, root: map.root, scale: map.scale } })
      setListening({ state: 'idle' })
      return map
    } catch (reason) {
      setListening({ state: 'error', text: reason instanceof Error ? reason.message : 'I could not hear that instrumental.' })
      return undefined
    }
  }

  const draftForBeat = (seedValue = seed, map = guide.map) => {
    if (!map) return undefined
    let state = seedValue * 7919 + 13
    const rnd = () => { state = (state * 9301 + 49297) % 233280; return state / 233280 }
    const next = planLyrics({ ...map, bpm }, { genreId, feeling, random: rnd })
    setPlan(next)
    return next
  }

  const applyDraft = (mode: 'replace' | 'add') => {
    if (!plan) return
    const text = planText(plan)
    onChange({ ...lyrics, text: mode === 'add' && lyrics.text.trim() ? `${lyrics.text.trim()}\n\n${text}` : text, times: [], startBar: mode === 'add' && lyrics.text.trim() ? lyrics.startBar : firstSungBar(plan) })
  }

  const askCoachForBeat = () => {
    if (!guide.map) return
    const shape = guide.map.sections.map((section) => `${section.name} (bars ${section.startBar}-${section.startBar + section.bars - 1}, ${section.level} energy)`).join(', ')
    void askTheCoach(`Write original lyrics about "${about || feeling.label}" that fit this instrumental: ${guide.map.bpm} BPM, ${keyLabel(guide.root, guide.scale)}, sections: ${shape}. Use [Section] headers, the right number of lines per section, a repeated hook in the chorus, and short notes on delivery and effects.`)
  }

  const lookUpRhymes = (word: string) => {
    setRhymeWord(word)
    if (!dict || !word.trim()) return undefined
    const found = { ...findRhymes(word, dict, 30), word, groups: rhymesByType(word, dict, 14) }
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
    if (ask.kind === 'beat') {
      setTab('karaoke')
      void (guide.map ? Promise.resolve(guide.map) : listenToBeat()).then((map) => {
        if (!map) { addBot('🎧 I need an instrumental in the Studio first. Import one, or use "Sing over it" on a song from Create.'); return }
        addBot('🎧 I listened to the beat and drafted lyrics for each section in the Karaoke tab, with how many lines and syllables each part wants, where to repeat, and delivery and effect tips. Rewrite the draft lines in your own words.')
        draftForBeat(seed, map)
      })
      return
    }
    if (ask.kind === 'karaoke') {
      onChange({ ...lyrics, karaoke: true })
      setTab('karaoke')
      addBot(lines.length ? '🎤 Karaoke is on: your lyrics follow the song by the transport. Hit record and sing. Tap the timing in the Karaoke tab if a line comes in early or late.' : '🎤 Karaoke is on, but there are no lyrics yet. Paste or write them in the Lyrics panel first.')
    } else if (ask.kind === 'rhymes') {
      setTab('ideas')
      if (!dict) { setRhymeWord(ask.word); addBot(`Looking up rhymes for "${ask.word}" in the Lyrics panel.`); return }
      const found = lookUpRhymes(ask.word)
      addBot(found?.known ? `Rhymes for "${ask.word}", from settled to open. Perfect rhymes close a thought, so save them for the line that should land; family and assonance keep a verse moving without sounding forced.` : `I don't know "${ask.word}" yet. Try a more common word.`, found?.known ? { list: found.groups.map((group) => rhymeLine(group)) } : {})
    } else if (ask.kind === 'pair') {
      const type = dict ? rhymeType(ask.a, ask.b, dict) : undefined
      if (!dict) addBot('The rhyme dictionary is still loading. Ask me again in a second.')
      else if (!type) addBot(`"${ask.a}" and "${ask.b}" don't rhyme by sound: the stressed vowels and the endings both differ. They could still work as an internal echo if the rhythm matches.`)
      else addBot(`"${ask.a}" and "${ask.b}" are a ${RHYME_TYPES[type].label.toLowerCase()} rhyme, which feels ${RHYME_TYPES[type].feel}. ${RHYME_TYPES[type].how} ${RHYME_TYPES[type].use}`)
    } else if (ask.kind === 'rhymeTypes') {
      setTab('ideas')
      addBot('Rhymes from most settled to most open. Pick by how finished you want the line to feel:', { list: Object.values(RHYME_TYPES).map((type) => `${type.label} (${type.feel}): ${type.how} ${type.use}`) })
    } else if (ask.kind === 'stress') {
      setTab('write')
      const flagged = report.lines.filter((line) => line.prosody.issues.length)
      if (!report.lines.length) addBot('Write or paste some lyrics in the Lyrics panel first, then I can check where the stresses land.')
      else if (!flagged.length) addBot(`🎯 Stress check: all ${report.lines.length} lines can sit with their stressed syllables on the beat. The dots under each line show it (● stressed, · weak, ↗ a pickup before the beat, numbers are the beat).`)
      else addBot(`🎯 Stress check: ${flagged.length} of ${report.lines.length} lines need a look. Stressed syllables belong on beats, and lines sung to the same melody need the same number of them:`, { list: flagged.slice(0, 6).map((line) => `“${line.text}”: ${line.prosody.issues[0]}`) })
    } else if (ask.kind === 'inspire') {
      void inspire(ask.ask, true)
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
          <h2 className={SECTION_LABEL}>Lyrics</h2>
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
            <label htmlFor="lyrics-text" className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Your lyrics <span className="normal-case tracking-normal text-foreground/40">(mark parts with [Verse], [Chorus]…; paste lines like [01:23.4] to bring the timing)</span></label>
            <textarea
              id="lyrics-text"
              value={lyrics.text}
              onChange={(event) => {
                // Lyrics pasted with times ("[01:23.4] words") bring their timing with them.
                const timed = readTimedLyrics(event.target.value)
                onChange(timed ? { ...lyrics, ...timed, karaoke: true } : { ...lyrics, text: event.target.value })
              }}
              onKeyDown={(event) => event.stopPropagation()}
              onKeyUp={(event) => event.stopPropagation()}
              rows={16}
              placeholder={'[Verse]\nOne plate in the sink, the TV talks to no one\n…\n\n[Chorus]\n…'}
              className="mt-1 w-full resize-y rounded-2xl border border-foreground/15 bg-background p-3 font-mono text-sm leading-6 text-foreground placeholder:text-foreground/30 focus:border-primary focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-foreground/45">Saved with your session, in this browser only. Ask Fret: “make the lyrics darker”, “shorten the lyrics”, “singing tips”.
              {!lyrics.text && <button type="button" onClick={() => onChange({ ...lyrics, text: STARTER_LYRICS })} className="ml-2 font-bold text-primary underline">Start from a template</button>}
            </p>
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
                    <span className="w-5 shrink-0 font-black text-secondary" title={line.rhymeType ? `${RHYME_TYPES[line.rhymeType].label} rhyme: feels ${RHYME_TYPES[line.rhymeType].feel}` : undefined}>{line.rhyme || '·'}</span>
                    <span className="min-w-0 flex-1 truncate text-foreground/85">{line.text}</span>
                    {line.rhymeType && line.rhymeType !== 'perfect' && <span className="shrink-0 text-[10px] italic text-secondary/70">{RHYME_TYPES[line.rhymeType].label.toLowerCase()}</span>}
                    <span className="shrink-0 font-mono text-[10px] text-foreground/50" title="Syllables, and how many bars it takes at this tempo">{line.syllables} syl · {line.bars.toFixed(1)} bar</span>
                  </div>
                  <StressRow prosody={line.prosody} beatsPerBar={beatsPerBar} />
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
                <button type="submit" disabled={!dict} className="btn-primary btn-sm">Find</button>
              </div>
              {rhymes && (rhymes.known
                ? <div className="mt-2 space-y-1.5 leading-5">
                    {rhymes.groups.length ? rhymes.groups.map((group) => (
                      <p key={group.type} title={`${RHYME_TYPES[group.type].how} ${RHYME_TYPES[group.type].use}`}>
                        <strong className="text-foreground/80">{RHYME_TYPES[group.type].label}</strong> <span className="rounded-full bg-secondary/10 px-1.5 text-[10px] text-secondary">{RHYME_TYPES[group.type].feel}</span>{' '}
                        <span className="text-foreground/70">{group.words.join(', ')}</span>
                      </p>
                    )) : <p className="text-foreground/60">No rhymes found.</p>}
                    <p className="text-[11px] text-foreground/45">Settled rhymes close a thought; open ones keep it moving. Hover a type for how it works.</p>
                  </div>
                : <p className="mt-2 text-foreground/60">I don't know "{rhymes.word}". Try a more common word.</p>)}
              {report.lines.length > 0 && <p className="mt-2 text-foreground/50">Your line endings: {[...new Set(report.lines.map((line) => line.endWord).filter(Boolean))].slice(0, 10).map((word) => <button key={word} type="button" onClick={() => lookUpRhymes(word)} className="mr-1 underline decoration-dotted hover:text-primary">{word}</button>)}</p>}
            </form>
            <div className="rounded-2xl border border-foreground/10 p-3 text-xs leading-5">
              <p className="font-black text-foreground">Make it a hook</p>
              <input value={hookLine || report.hook || ''} onChange={(event) => setHookLine(event.target.value)} onKeyDown={(event) => event.stopPropagation()} placeholder="your strongest line" className="mt-1 w-full rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none" />
              <ul className="mt-2 list-disc pl-4 text-foreground/75">{hookIdeas(hookLine || report.hook || '').map((idea) => <li key={idea}>{idea}</li>)}</ul>
            </div>
            <form className="rounded-2xl border border-foreground/10 p-3 text-xs" onSubmit={(event) => { event.preventDefault(); const ask = parseInspirationAsk(`inspiration from ${inspireText}`); if (ask) void inspire(ask) }}>
              <label htmlFor="inspire-ask" className="font-black text-foreground">Inspiration from artists</label>
              <p className="text-[11px] text-foreground/50">An artist, several artists, an album (“Closer album by Joy Division”) or songs (“Disorder and Shadowplay by Joy Division”). I study their themes and craft; their lyrics are never shown or copied.</p>
              <div className="mt-1 flex gap-2">
                <input id="inspire-ask" value={inspireText} onChange={(event) => setInspireText(event.target.value)} onKeyDown={(event) => event.stopPropagation()} placeholder="Joy Division, Interpol and The Cure" className="min-w-0 flex-1 rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground focus:border-primary focus:outline-none" />
                <button type="submit" disabled={inspiration.state === 'busy' || !inspireText.trim()} className="btn-primary btn-sm">{inspiration.state === 'busy' ? 'Reading…' : 'Study'}</button>
              </div>
              {inspiration.state === 'busy' && <p className="mt-2 text-foreground/60">Reading {inspiration.label}… an album can take up to a minute.</p>}
              {inspiration.state === 'error' && <p role="alert" className="mt-2 text-amber-300/90">{inspiration.error}</p>}
              {inspiration.state === 'done' && inspiration.study && (() => {
                const study = inspiration.study
                const summary = studySummary(study)
                return (
                  <div className="mt-2 space-y-1.5 leading-5" data-testid="inspiration">
                    <p className="text-foreground/80">{summary.text}</p>
                    <ul className="list-disc pl-4 text-foreground/70">{summary.list.map((item) => <li key={item}>{item}</li>)}</ul>
                    {study.prompts.length > 0 && <><p className="font-black text-foreground">Try this</p><ul className="list-disc pl-4 text-foreground/75">{study.prompts.map((prompt) => <li key={prompt}>{prompt}</li>)}</ul></>}
                    <details><summary className="cursor-pointer text-foreground/60">Songs read ({study.songs.length}){study.missing.length ? `, not found: ${study.missing.length}` : ''}</summary>
                      <ul className="mt-1 space-y-0.5 text-foreground/60">{study.songs.map((song) => <li key={song.url}><a href={song.url} target="_blank" rel="noreferrer" className="underline decoration-dotted hover:text-primary">{song.title}</a> <span className="text-foreground/40">({song.artist}) · {song.lines} lines · {song.syllablesPerLine} syl/line · {song.scheme}{song.themes.length ? ` · ${song.themes.join(', ').toLowerCase()}` : ''}</span></li>)}</ul>
                      {study.missing.length > 0 && <p className="mt-1 text-foreground/45">Couldn't read: {study.missing.join(', ')}</p>}
                    </details>
                  </div>
                )
              })()}
            </form>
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
          <div className="rounded-2xl border border-secondary/40 bg-secondary/5 p-3 text-xs leading-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-secondary">🎧 Write to this beat</p>
              {guide.map && <button type="button" onClick={() => void listenToBeat()} disabled={listening.state === 'busy'} className="rounded-full border border-foreground/15 px-3 py-1 font-bold text-foreground/70 hover:border-secondary">{listening.state === 'busy' ? 'Listening…' : 'Listen again'}</button>}
            </div>
            {!guide.map ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => void listenToBeat()} disabled={listening.state === 'busy'} className="rounded-full bg-secondary px-4 py-2 font-black text-background disabled:opacity-50">{listening.state === 'busy' ? 'Listening…' : 'Listen to the instrumental'}</button>
                <span className="text-foreground/60">I'll find its tempo, key and sections, then plan lines, repeats, notes and effects for each part.</span>
              </div>
            ) : (
              <>
                <p className="mt-1 text-foreground/70">
                  Heard about <strong className="text-foreground">{guide.map.heardBpm} BPM</strong> ({guide.map.bpmConfidence} confidence; your session is {bpm}) · key <strong className="text-foreground">{keyLabel(guide.map.root, guide.map.scale)}</strong> ({guide.map.keyConfidence}) · {guide.map.sections.length} sections
                  {onTempo && Math.abs(guide.map.heardBpm - bpm) >= 2 && guide.map.heardBpm >= 50 && guide.map.heardBpm <= 240 && <button type="button" onClick={() => { const value = Math.round(guide.map!.heardBpm); onTempo(value); setPlan(undefined); void listenToBeat(value) }} className="ml-2 rounded-full border border-secondary/60 px-2 py-0.5 font-bold text-secondary hover:bg-secondary hover:text-background">Use {Math.round(guide.map.heardBpm)} BPM</button>}
                </p>
                <div className="mt-2 flex h-9 w-full overflow-hidden rounded-lg border border-foreground/10" aria-label="Sections of the instrumental">
                  {guide.map.sections.map((section) => (
                    <div key={`${section.name}-${section.startBar}`} title={`${section.name}: bars ${section.startBar}–${section.startBar + section.bars - 1}, ${section.level} energy`} style={{ flexGrow: section.bars }} className={`min-w-0 basis-0 border-r border-background/60 px-1 py-0.5 ${section.level === 'high' ? 'bg-primary/70 text-background' : section.level === 'mid' ? 'bg-secondary/40 text-foreground' : 'bg-foreground/10 text-foreground/70'}`}>
                      <p className="truncate text-[10px] font-black leading-4">{section.name}</p>
                      <p className="truncate font-mono text-[9px] leading-3 opacity-80">bar {section.startBar}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 font-bold text-foreground/60">About
                    <VisualSelect art="pitch" value={feeling.id} onChange={(event) => setFeeling(FEELINGS.find((bank) => bank.id === event.target.value) ?? FEELINGS[0])} className="rounded-full border border-foreground/15 bg-background px-2 py-1 text-foreground">
                      {FEELINGS.map((bank) => <option key={bank.id} value={bank.id}>{bank.label}</option>)}
                    </VisualSelect>
                  </label>
                  <button type="button" onClick={() => draftForBeat()} className="rounded-full bg-secondary px-4 py-1.5 font-black text-background">✍️ {plan ? 'Plan again' : 'Plan lyrics for this beat'}</button>
                  {plan && <button type="button" onClick={() => { setSeed((value) => value + 1); draftForBeat(seed + 1) }} className="rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/70 hover:border-secondary">🎲 Other draft lines</button>}
                  {live && <button type="button" onClick={askCoachForBeat} className="rounded-full border border-secondary/60 px-3 py-1.5 font-bold text-secondary hover:bg-secondary hover:text-background">Ask the coach to write it</button>}
                </div>
                {coach.text && tab === 'karaoke' && <p className="mt-2 whitespace-pre-wrap rounded-xl bg-background/60 p-2 text-foreground/80">{coach.state === 'busy' ? '…' : coach.text}</p>}
                {plan && (
                  <div className="mt-3 space-y-2">
                    <ol className="grid gap-2 md:grid-cols-2">
                      {plan.map((part) => (
                        <li key={`${part.section.name}-${part.section.startBar}`} className="rounded-xl border border-foreground/10 bg-background/50 p-2">
                          <p className="font-black text-foreground">{part.section.name} <span className="font-mono text-[10px] font-normal text-foreground/45">bars {part.section.startBar}–{part.section.startBar + part.section.bars - 1}</span></p>
                          <p className="text-foreground/70">{part.lines ? `${part.lines} line${part.lines === 1 ? '' : 's'} × about ${part.syllables} syllables (${part.barsPerLine} bar${part.barsPerLine === 1 ? '' : 's'} each)` : 'No vocals: let the beat play.'}</p>
                          <p className="text-foreground/60"><strong className="text-foreground/75">Repeat:</strong> {part.repeat}</p>
                          <p className="text-foreground/60"><strong className="text-foreground/75">Delivery:</strong> {part.delivery}</p>
                          <p className="mt-1 flex flex-wrap gap-1">{part.effects.map((effect) => <span key={effect} className="rounded-full bg-secondary/15 px-2 py-0.5 text-[10px] font-bold text-secondary">FX: {effect}</span>)}</p>
                          {part.draft.length > 0 && <ul className="mt-1 border-l-2 border-primary/40 pl-2 italic text-foreground/75">{part.draft.map((line, index) => <li key={`${index}-${line}`}>{line}</li>)}</ul>}
                        </li>
                      ))}
                    </ol>
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => applyDraft('replace')} className="btn-primary btn-sm">{lyrics.text.trim() ? 'Replace my lyrics with this' : 'Use this draft'}</button>
                      {lyrics.text.trim() && <button type="button" onClick={() => applyDraft('add')} className="rounded-full border border-primary/60 px-3 py-1.5 font-bold text-primary">Add it below mine</button>}
                      <span className="text-foreground/50">The draft lines are placeholders from your feeling: rewrite them in your own words in the Write tab.</span>
                    </div>
                  </div>
                )}
              </>
            )}
            {listening.state === 'error' && <p role="alert" className="mt-2 text-amber-300">{listening.text}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-black uppercase tracking-wider text-foreground/55">Singing guide</span>
            <label className="flex items-center gap-1.5 font-bold text-foreground/60">Key
              <VisualSelect art="pitch" value={guide.root} onChange={(event) => setGuide({ root: Number(event.target.value) })} className="rounded-full border border-foreground/15 bg-background px-2 py-1 text-foreground">{NOTE_NAMES.map((name, index) => <option key={name} value={index}>{name}</option>)}</VisualSelect>
              <VisualSelect art="pitch" value={guide.scale} onChange={(event) => setGuide({ scale: event.target.value as 'major' | 'minor' })} className="rounded-full border border-foreground/15 bg-background px-2 py-1 text-foreground"><option value="minor">minor</option><option value="major">major</option></VisualSelect>
            </label>
            <label className="flex items-center gap-1.5 font-bold text-foreground/60">Your range
              <VisualSelect art="pitch" value={guide.voice} onChange={(event) => setGuide({ voice: event.target.value as Voice })} className="rounded-full border border-foreground/15 bg-background px-2 py-1 text-foreground">
                <option value="low">Low (home note {noteName(homeNote(guide.root, 'low'))})</option>
                <option value="mid">Middle (home {noteName(homeNote(guide.root, 'mid'))})</option>
                <option value="high">High (home {noteName(homeNote(guide.root, 'high'))})</option>
              </VisualSelect>
            </label>
            <label className="flex items-center gap-1.5 rounded-full border border-secondary/40 px-3 py-1 font-bold text-foreground/80">
              <input type="checkbox" checked={guide.notes} onChange={(event) => setGuide({ notes: event.target.checked })} className="accent-[var(--color-secondary)]" />
              Play guide notes
            </label>
          </div>

          {!lines.length ? (
            <p className="rounded-2xl border border-dashed border-foreground/15 p-6 text-center text-sm text-foreground/60">Write or paste your lyrics in the Write tab, or plan them for the beat above.</p>
          ) : (
            <>
              <div className="rounded-3xl border border-primary/30 bg-background/70 px-5 py-6 text-center">
                <p className="truncate text-sm text-foreground/35">{lines[current - 1] ?? ' '}</p>
                <p className="mt-2 font-display text-2xl font-black text-primary sm:text-4xl">{current < 0 ? '♪ Get ready…' : lines[current]}</p>
                <div className="mx-auto mt-2 h-1 max-w-md overflow-hidden rounded bg-foreground/10"><div ref={karaokeProgress} className="h-full origin-left bg-primary" style={{ transform: 'scaleX(0)' }} /></div>
                {(() => {
                  const shown = guides[current < 0 ? 0 : current]
                  if (!shown) return null
                  return (
                    <div className="mx-auto mt-3 max-w-3xl">
                      <div className="flex flex-wrap justify-center gap-1" aria-label="Suggested notes">
                        {shown.notes.map((note, index) => (
                          <span key={`${index}-${note.word}`} style={{ minWidth: `${Math.max(2.2, note.beats * 3.2)}rem` }} className={`rounded-lg border px-1.5 py-1 text-center ${note.beats >= 1.5 ? 'border-primary/60 bg-primary/10' : 'border-foreground/10'}`}>
                            <span className="block truncate text-[11px] text-foreground/80">{note.syllable === 0 ? note.word : '–'}</span>
                            <span className="block font-mono text-[10px] text-secondary">{noteLabel(note)}</span>
                          </span>
                        ))}
                      </div>
                      <p className="mt-2 text-xs text-foreground/70">{shown.unpitched ? '' : `${shown.contour} ${shown.range} · `}{shown.delivery}{shown.hold ? ` · hold “${shown.hold.word}” ${shown.hold.beats} beats` : ''}</p>
                      <p className="mt-1 flex flex-wrap justify-center gap-1">{shown.effects.map((effect) => <span key={effect} className="rounded-full bg-secondary/15 px-2 py-0.5 text-[10px] font-bold text-secondary">FX: {effect}</span>)}{shown.repeat && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold text-primary">🔁 {shown.repeat}</span>}</p>
                    </div>
                  )
                })()}
                <p className="mt-3 truncate text-lg text-foreground/60">{lines[current + 1] ?? ' '}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {tapping ? (
                  <>
                    <button type="button" onClick={tap} className="btn-primary">Tap: line {Math.min(tapIndex.current + 1, lines.length)} starts now (Space)</button>
                    <button type="button" onClick={() => setTapping(false)} className="rounded-full border border-foreground/15 px-3 py-2 font-bold text-foreground/70">Stop tapping</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={startTapping} className="btn-outline">⏱ Tap the timing</button>
                    <label className="flex items-center gap-2 font-bold text-foreground/60">Auto timing starts at bar
                      <input type="number" min={1} max={200} value={lyrics.startBar} onChange={(event) => onChange({ ...lyrics, startBar: Math.max(1, Math.min(200, Number(event.target.value) || 1)) })} className="w-16 rounded-lg border border-foreground/15 bg-background px-2 py-1 font-mono text-sm text-foreground" />
                    </label>
                    {lyrics.times.some((time) => time !== null) && <button type="button" onClick={() => onChange({ ...lyrics, times: [] })} className="rounded-full border border-foreground/15 px-3 py-2 font-bold text-foreground/70">Clear taps, use auto</button>}
                  </>
                )}
                <span className="text-foreground/45">{playing ? 'Playing' : 'Press play or record'}: the lyrics follow the song.</span>
              </div>
              <p className="text-xs leading-5 text-foreground/50">Notes are suggestions in {keyLabel(guide.root, guide.scale)} for your range; the number after a note is how many beats to hold it. Auto timing gives each line the bars it needs at {bpm} BPM; for exact timing hit “Tap the timing” and press Space as each line should begin.</p>
              <ol className="grid gap-1 text-xs sm:grid-cols-2">
                {lines.map((line, index) => (
                  <li key={`${index}-${line}`} className={`rounded-lg px-2 py-1 ${index === current ? 'bg-primary/15 text-foreground' : 'text-foreground/60'}`}>
                    <div className="flex gap-2"><span className="w-12 shrink-0 font-mono text-foreground/45">{clock(times[index] ?? 0)}</span><span className="truncate">{line}</span>{lyrics.times[index] !== null && lyrics.times[index] !== undefined && <span title="Tapped" className="text-secondary">•</span>}</div>
                    {guides[index] && <p className="truncate pl-14 font-mono text-[10px] text-secondary/80">{guideCue(guides[index])}</p>}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      )}
    </section>
  )
}
