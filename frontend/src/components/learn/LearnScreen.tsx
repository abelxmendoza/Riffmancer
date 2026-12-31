import { VisualSelect } from '../ui/VisualSelect'
import { useEffect, useMemo, useRef, useState } from 'react'
import { STEPS_PER_BAR } from '../../riff/notes'
import { renderTab } from '../../riff/tab'
import { currentVersion, loadHistory } from '../../song/history'
import { sectionName, sectionStarts, type SongSpec } from '../../song/spec'
import { absoluteStep, BASS_TUNINGS, DIFFICULTIES, learnPart, notesAround, suggestBassTuning, type Difficulty } from '../../learn/bassPart'
import { hrefFor } from '../../lib/route'
import { useSongPlayer } from '../create/useSongPlayer'
import { PianoRoll } from '../riff/PianoRoll'
import { PAGE_TITLE, PlayButton, SECTION_LABEL } from '../ui/PlayButton'
import { fetchLocalSong } from '../../studio/localSong'
import { giveWords, rehearse } from '../../rehearse/open'
import { findWords } from '../../studio/findWords'
import type { RehearsalSong } from '../../rehearse/store'
import { SampleButton } from '../ui/SampleButton'
import { followStudio, songToLearn } from '../../studio/learnSong'
import { SunoLinks } from '../ui/SunoLinks'
import { LearnArt } from '../art/Scenes'
import { SongLearn } from './SongLearn'
import { Fretboard } from './Fretboard'
import { TabStrip } from './TabStrip'

const SPEEDS = [0.5, 0.75, 1]
const TUNING_KEY = 'riffmancer.learn.tuning'
const DIFFICULTY_KEY = 'riffmancer.learn.difficulty'

const read = (key: string) => { try { return localStorage.getItem(key) ?? undefined } catch { return undefined } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* private window */ } }

const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-xs font-bold transition ${on ? 'border-primary bg-primary text-background' : 'border-foreground/15 text-foreground/70 hover:border-primary hover:text-foreground'}`

const FILES = /\.(zip|wav|mp3|m4a|flac|ogg|txt|lrc)$/i

/** Learn: a Suno song with your band, or the bass of a song Fret wrote. */
export function LearnScreen() {
  const [song, setSong] = useState<RehearsalSong | null>()
  const [other, setOther] = useState(false)
  const [fret, setFret] = useState(false)
  const [over, setOver] = useState(false)
  const [problem, setProblem] = useState<string>()
  const picker = useRef<HTMLInputElement>(null)
  const hasFretSong = useMemo(() => Boolean(currentVersion(loadHistory())?.song), [])

  useEffect(() => {
    void (async () => {
      const saved = await songToLearn()
      if (saved) { setSong(saved); return }
      const local = await fetchLocalSong().catch(() => undefined)
      setSong(local ? await rehearse(local.files, local.text, local.title) : null)
    })()
  }, [])

  // A song without its words: find them in its own files. The part shows meanwhile.
  const looked = useRef('')
  useEffect(() => {
    if (!song || song.lines.length || looked.current === song.id) return
    looked.current = song.id
    void findWords(song.files).then((words) => (words ? giveWords(song, words) : undefined)).then((next) => { if (next) setSong((now) => (now?.id === next.id ? next : now)) }).catch(() => undefined)
  }, [song])

  const take = async (files: File[]) => {
    const good = files.filter((file) => FILES.test(file.name))
    if (!good.length) { setProblem('Add the stems zip from Suno, or the stems as WAV or MP3.'); return }
    setProblem(undefined)
    followStudio(false)
    const next = await rehearse(good, '')
    setSong(next)
    setOther(false)
  }

  if (fret) return <FretBass onBack={() => setFret(false)} />
  if (song && !other) return <SongLearn key={song.id} song={song} onWords={async (words) => setSong(await giveWords(song, words))} onOther={() => setOther(true)} />
  if (song === undefined) return <p role="status" className="py-20 text-center text-foreground/65">Opening your song…</p>
  return (
    <section aria-label="Learn a song" className="mx-auto max-w-3xl space-y-5 py-2 sm:py-4">
      <div className="h-36 overflow-hidden rounded-3xl border border-foreground/10 bg-surface sm:h-44"><LearnArt /></div>
      <div>
        <h1 className={PAGE_TITLE}>Learn it with your band</h1>
        <p className="mt-2 max-w-xl text-base leading-6 text-foreground/75">Drop in a Suno song’s stems and pick your instrument. You get tab or notes that follow the real track, slow it down, loop the hard part, then turn the recorded player off and take over.</p>
      </div>
      <div onDragOver={(event) => { event.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(event) => { event.preventDefault(); setOver(false); void take(Array.from(event.dataTransfer.files)) }}
        className={`rounded-3xl border-2 border-dashed px-6 py-7 transition ${over ? 'border-primary bg-primary/10' : 'border-foreground/20 hover:border-foreground/35'}`}>
        <button type="button" onClick={() => picker.current?.click()} className="btn-primary">Choose the stems</button>
        <span className="ml-4 text-sm text-foreground/65">or drop the zip here</span>
        <input ref={picker} type="file" multiple hidden data-testid="learn-files" accept=".zip,.txt,.lrc,audio/*,.wav,.mp3,.m4a,.flac,.ogg" onChange={(event) => { const list = Array.from(event.target.files ?? []); event.target.value = ''; void take(list) }} />
      </div>
      {problem && <p role="alert" className="text-amber-300">{problem}</p>}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SampleButton onReady={(ready) => { setSong(ready); setOther(false) }} where="learn" />
        <SunoLinks />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold">
        {song && <button type="button" onClick={() => setOther(false)} className="min-h-10 text-primary underline underline-offset-4">Back to {song.title}</button>}
        {hasFretSong && <button type="button" onClick={() => setFret(true)} className="min-h-10 text-primary underline underline-offset-4">Learn the bass of the song Fret wrote</button>}
      </div>
    </section>
  )
}

/**
 * Learn the bass part of the song made on Create: a lit fretboard, tab and piano roll that follow
 * the playback, with slower speeds, a section loop, a count-in and the band without the bass.
 */
function FretBass({ onBack }: { onBack: () => void }) {
  const [song] = useState<SongSpec | undefined>(() => currentVersion(loadHistory())?.song)
  const [difficulty, setDifficulty] = useState<Difficulty>(() => (read(DIFFICULTY_KEY) as Difficulty) ?? 'full')
  const [tuningId, setTuningId] = useState(() => read(TUNING_KEY) ?? (song ? suggestBassTuning(song) : 'bass'))
  const [speed, setSpeed] = useState(1)
  const [bandOnly, setBandOnly] = useState(false)
  const [countIn, setCountIn] = useState(true)
  const [counting, setCounting] = useState(0)
  const [viewBar, setViewBar] = useState(0)
  const [copied, setCopied] = useState(false)
  const timers = useRef<number[]>([])
  const run = useRef(0)
  const [preparing, setPreparing] = useState(false)
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 640px)').matches)
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 640px)')
    if (!query) return
    const update = () => setNarrow(query.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  const part = useMemo(() => (song ? learnPart(song, difficulty, tuningId) : undefined), [song, difficulty, tuningId])
  const playSong = useMemo(() => song && part && { ...song, bpm: Math.round(song.bpm * speed), levels: { ...song.levels, bass: bandOnly ? 0 : song.levels.bass }, practiceBass: difficulty === 'full' ? undefined : part.riff.notes }, [song, part, difficulty, speed, bandOnly])
  const player = useSongPlayer(playSong)

  useEffect(() => () => { run.current += 1; timers.current.forEach((id) => window.clearTimeout(id)) }, [])

  if (!song || !part || !playSong) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 rounded-[2rem] border border-foreground/10 bg-surface p-8 text-center">
        <h1 className={PAGE_TITLE}>Make a song first</h1>
        <p className="text-foreground/65">Learn shows you how to play the bass part of the song you make on Create: where your fingers go, the tab, and the notes, slowed down if you like.</p>
        <a href={hrefFor('create')} className="btn-primary inline-block">Make a song →</a>
      </div>
    )
  }

  const step = player.position ? absoluteStep(song, player.position) : undefined
  const { now, next } = step !== undefined ? notesAround(part.notes, step) : { now: undefined, next: part.notes.find((note) => note.step >= viewBar * STEPS_PER_BAR) }
  const span = narrow ? 1 : 2
  const shownBar = step !== undefined ? Math.floor(step / STEPS_PER_BAR / span) * span : viewBar
  const starts = sectionStarts(song)
  const sectionOfBar = (bar: number) => Math.max(0, starts.findIndex((start, index) => bar >= start && bar < (starts[index + 1] ?? Infinity)))
  const barLabel = (bar: number) => `${sectionName(song, sectionOfBar(bar))} · bar ${bar - starts[sectionOfBar(bar)] + 1}`
  const lastFret = Math.max(0, ...part.notes.map((note) => note.fret))
  const windowRiff = { ...part.riff, bars: span, notes: part.riff.notes.filter((note) => note.step >= shownBar * STEPS_PER_BAR && note.step < (shownBar + span) * STEPS_PER_BAR).map((note) => ({ ...note, step: note.step - shownBar * STEPS_PER_BAR })) }
  const tabText = `${song.title}: bass (${part.tuning.name}), ${DIFFICULTIES.find((d) => d.id === difficulty)?.label}\n${song.bpm} BPM\n\n${renderTab({ tuning: part.tuning, positions: part.notes, moved: part.moved }, part.bars, 2)}`
  const lowestMissing = part.moved > 0

  const stopAll = () => { run.current += 1; timers.current.forEach((id) => window.clearTimeout(id)); timers.current = []; setCounting(0); setPreparing(false); player.stop() }
  const start = async (sectionIndex: number) => {
    stopAll()
    if (!countIn) { void player.play(sectionIndex, playSong); return }
    // Load the instruments first, so the four clicks are even and the song lands on the next downbeat.
    const mine = run.current
    setPreparing(true)
    const ok = await player.prepare(playSong)
    if (run.current !== mine) return
    setPreparing(false)
    if (!ok) return
    const beat = 60000 / playSong.bpm
    for (let count = 0; count < 4; count += 1) {
      timers.current.push(window.setTimeout(() => { setCounting(4 - count); void player.audition('rim') }, count * beat))
    }
    timers.current.push(window.setTimeout(() => { setCounting(0); void player.play(sectionIndex, playSong) }, 4 * beat))
  }
  const toggle = () => (player.playing || counting || preparing ? stopAll() : void start(player.loopSection ?? sectionOfBar(viewBar)))
  const loop = (index: number | undefined) => { player.setLoopSection(index); if (index !== undefined) setViewBar(starts[index]); if (player.playing) void start(index ?? 0) }
  const copy = async () => { try { await navigator.clipboard.writeText(tabText); setCopied(true); window.setTimeout(() => setCopied(false), 1500) } catch { setCopied(false) } }
  const download = () => {
    const url = URL.createObjectURL(new Blob([tabText], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${song.title.replace(/[^\w -]+/g, '').trim() || 'song'} - bass tab.txt`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button type="button" onClick={onBack} className="min-h-10 text-sm font-bold text-primary underline underline-offset-4">Back to your songs</button>
          <h1 className={PAGE_TITLE}>{song.title}</h1>
          <p className="mt-1 text-sm text-foreground/60">{song.bpm} BPM{speed !== 1 ? `, playing at ${playSong.bpm}` : ''} · {part.notes.length} notes · {part.tuning.name}</p>
        </div>
        <div className="flex items-center gap-3">
          {counting > 0 && <span aria-live="polite" className="font-display text-4xl font-black text-secondary">{counting}</span>}
          {player.loadingSounds && <span className="text-xs text-foreground/50">Loading sounds…</span>}
          <PlayButton playing={player.playing || counting > 0 || preparing} onClick={toggle} label="Play and follow along" size="lg" />
        </div>
      </header>

      <section aria-label="Where to put your fingers" className="space-y-2">
        <Fretboard tuning={part.tuning} now={now} next={next} lastFret={lastFret} narrow={narrow} />
        <p className="text-sm text-foreground/65" aria-live="polite">
          {now ? <>Now <strong className="text-primary">{now.name}</strong>: {now.fret === 0 ? 'open string' : `fret ${now.fret}, finger ${now.finger}`}</> : step !== undefined ? 'Rest' : 'Press play. The green dot is the note to play, numbered with the finger to use (1 index, 4 pinky, O open). The ring is the next note.'}
          {next && step !== undefined && <span className="text-foreground/45"> · next {next.name}</span>}
        </p>
      </section>

      <section aria-label="Tab" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className={SECTION_LABEL}>Tab</h2>
          {step === undefined && (
            <div className="flex gap-1">
              <button type="button" onClick={() => setViewBar((bar) => Math.max(0, bar - span))} disabled={viewBar === 0} className="btn-outline btn-sm disabled:opacity-30" aria-label="Earlier bars">◀</button>
              <button type="button" onClick={() => setViewBar((bar) => Math.min(part.bars - span, bar + span))} disabled={viewBar >= part.bars - span} className="btn-outline btn-sm disabled:opacity-30" aria-label="Later bars">▶</button>
            </div>
          )}
        </div>
        <TabStrip tuning={part.tuning} notes={part.notes} startBar={shownBar} bars={span} playhead={step} barLabel={barLabel} />
        <h2 className={`${SECTION_LABEL} pt-2`}>Notes (MIDI)</h2>
        <PianoRoll riff={windowRiff} playhead={step !== undefined ? step - shownBar * STEPS_PER_BAR : undefined} compact label={`Bass notes from bar ${shownBar + 1}`} />
      </section>

      <section aria-label="Practice settings" className="grid gap-4 rounded-3xl border border-foreground/10 bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4">
        <fieldset>
          <legend className={SECTION_LABEL}>Speed</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SPEEDS.map((value) => <button key={value} type="button" aria-pressed={speed === value} onClick={() => setSpeed(value)} className={chip(speed === value)}>{Math.round(value * 100)}%</button>)}
          </div>
        </fieldset>
        <fieldset>
          <legend className={SECTION_LABEL}>Difficulty</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DIFFICULTIES.map((option) => <button key={option.id} type="button" title={option.detail} aria-pressed={difficulty === option.id} onClick={() => { setDifficulty(option.id); write(DIFFICULTY_KEY, option.id) }} className={chip(difficulty === option.id)}>{option.label}</button>)}
          </div>
          <p className="mt-1.5 text-xs text-foreground/50" data-testid="playable-note">
            {difficulty !== 'full' ? 'The band plays this easier line too, so you hear what you play. ' : ''}
            {part.folded ? `${part.folded} note${part.folded === 1 ? '' : 's'} moved an octave to stay near your hand. ` : ''}
            {part.hard.length ? `Watch for ${part.hard.length} quick shift${part.hard.length === 1 ? '' : 's'}: bar${part.hard.length === 1 ? '' : 's'} ${[...new Set(part.hard.map((spot) => Math.floor(spot.step / STEPS_PER_BAR) + 1))].slice(0, 6).join(', ')}.` : difficulty !== 'full' ? 'No big hand jumps.' : ''}
          </p>
        </fieldset>
        <label className="block">
          <span className={SECTION_LABEL}>Your bass</span>
          <VisualSelect art="instrument" value={tuningId} onChange={(event) => { setTuningId(event.target.value); write(TUNING_KEY, event.target.value) }} className="mt-2 w-full rounded-full border border-foreground/15 bg-background px-3 py-2 text-base text-foreground sm:text-sm">
            {BASS_TUNINGS.map((tuning) => <option key={tuning.id} value={tuning.id}>{tuning.name}</option>)}
          </VisualSelect>
          {lowestMissing && <span className="mt-1.5 block text-xs text-amber-300">{part.moved} low notes moved up an octave to fit. {tuningId !== 'bass-five' ? 'A 5-string or drop tuning reaches them.' : ''}</span>}
        </label>
        <fieldset>
          <legend className={SECTION_LABEL}>Practice</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" aria-pressed={bandOnly} onClick={() => setBandOnly((on) => !on)} className={chip(bandOnly)}>Band without bass</button>
            <button type="button" aria-pressed={countIn} onClick={() => setCountIn((on) => !on)} className={chip(countIn)}>Count-in</button>
          </div>
        </fieldset>
      </section>

      <section aria-label="Sections" className="space-y-2">
        <h2 className={SECTION_LABEL}>Loop a section</h2>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" aria-pressed={player.loopSection === undefined} onClick={() => loop(undefined)} className={chip(player.loopSection === undefined)}>Whole song</button>
          {song.sections.map((section, index) => (
            <button key={index} type="button" aria-pressed={player.loopSection === index} onClick={() => loop(index)} className={chip(player.loopSection === index)}>{sectionName(song, index)} · {section.bars} bars</button>
          ))}
        </div>
      </section>

      <details className="rounded-3xl border border-foreground/10 bg-surface p-4">
        <summary className="cursor-pointer font-bold text-foreground">Whole tab as text</summary>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={() => void copy()} className="btn-outline btn-sm">{copied ? 'Copied' : 'Copy'}</button>
          <button type="button" onClick={download} className="btn-outline btn-sm">Download .txt</button>
        </div>
        <pre className="mt-3 max-h-[28rem] overflow-auto rounded-2xl bg-background/70 p-3 font-mono text-xs leading-5 text-foreground/85">{tabText}</pre>
      </details>

      {player.error && <p role="alert" className="text-sm text-red-300">{player.error}</p>}
    </div>
  )
}
