import { VisualSelect } from '../ui/VisualSelect'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { publishLiveStatus, registerLiveHandler, type LiveAction } from '../../live/bus'
import { buildVocalChart } from '../../live/vocalChart'
import { hrefFor } from '../../lib/route'
import { loadDict, type Dict } from '../../lyrics/words'
import { currentVersion, loadHistory } from '../../song/history'
import { guitarStrings, partInstrument } from '../../stage/instruments'
import { sectionName, sectionStarts, STEPS_PER_BAR, type SongSpec } from '../../song/spec'
import { useSongPlayer } from '../create/useSongPlayer'
import { SampleButton } from '../ui/SampleButton'
import { EYEBROW, PlayButton } from '../ui/PlayButton'
import { InputPanel } from './InputPanel'
import { SAMPLE_TITLE } from '../../sample/sample'
import { showLiveTab } from '../../live/tabs'
import { VocalHighway } from './VocalHighway'

const BandStagePanel = lazy(() => import('../stage/BandStage').then((module) => ({ default: module.BandStagePanel })))

/** The parts you can take over. Guitar is the chords part, keys/lead is the lead line. */
export const MY_PARTS = [
  { id: 'drums', label: '🥁 Drums', mutes: ['drums'] },
  { id: 'bass', label: '🎸 Bass', mutes: ['bass'] },
  { id: 'guitar', label: '🎸 Guitar', mutes: ['chords'] },
  { id: 'keys', label: '🎹 Keys or lead', mutes: ['lead'] },
  { id: 'vocals', label: '🎤 Vocals', mutes: [] },
] as const
export type MyPart = (typeof MY_PARTS)[number]['id']

const PARTS_KEY = 'riffmancer.live.myParts'
const COUNT_KEY = 'riffmancer.live.countIn'

function loadParts(): MyPart[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PARTS_KEY) ?? '["bass"]') as unknown
    return Array.isArray(saved) ? saved.filter((id): id is MyPart => MY_PARTS.some((part) => part.id === id)) : ['bass']
  } catch { return ['bass'] }
}

/** The song with your parts taken out of the band's mix. */
export function bandWithout(song: SongSpec, mine: MyPart[]): SongSpec {
  const levels = { ...song.levels }
  for (const part of MY_PARTS) if (mine.includes(part.id)) for (const mixPart of part.mutes) levels[mixPart] = 0
  return { ...song, levels }
}

const chip = (on: boolean) => `rounded-full border px-4 py-2 text-sm font-bold transition ${on ? 'border-primary bg-primary text-background' : 'border-foreground/15 text-foreground/70 hover:border-primary hover:text-foreground'}`

/**
 * Live with Fret's band: the song you made on Create plays as a band in the background while you
 * play your own instrument (plugged in or in the room) and sing with a scrolling vocal viewer.
 * Works on the website, no local server.
 */
export function LiveBand() {
  const [song, setSong] = useState<SongSpec | undefined>(() => currentVersion(loadHistory())?.song)
  const [mine, setMine] = useState<MyPart[]>(loadParts)
  const [countIn, setCountIn] = useState(() => { try { return Number(window.localStorage.getItem(COUNT_KEY) ?? 4) } catch { return 4 } })
  const [counting, setCounting] = useState(0)
  const [preparing, setPreparing] = useState(false)
  const [dict, setDict] = useState<Dict>()
  const timers = useRef<number[]>([])
  const run = useRef(0)

  useEffect(() => { try { window.localStorage.setItem(PARTS_KEY, JSON.stringify(mine)) } catch { /* private mode */ } }, [mine])
  useEffect(() => { try { window.localStorage.setItem(COUNT_KEY, String(countIn)) } catch { /* private mode */ } }, [countIn])
  useEffect(() => { loadDict().then(setDict).catch(() => undefined) }, [])

  const playSong = useMemo(() => (song ? bandWithout(song, mine) : undefined), [song, mine])
  const player = useSongPlayer(playSong)
  const singing = mine.includes('vocals')
  const chart = useMemo(() => (song && singing ? buildVocalChart(song, dict) : undefined), [song, singing, dict])

  // Where the song is, in beats, smoothed between the engine's 16th-note ticks for the vocal viewer.
  const clock = useRef<{ beat: number; at: number } | undefined>(undefined)
  const starts = useMemo(() => (song ? sectionStarts(song) : []), [song])
  useEffect(() => {
    if (!song || !player.position) { clock.current = undefined; return }
    const step = ((starts[player.position.sectionIndex] ?? 0) + player.position.barInSection) * STEPS_PER_BAR + player.position.step
    clock.current = { beat: step / 4, at: performance.now() }
  }, [player.position, song, starts])
  const getBeat = useCallback(() => {
    const now = clock.current
    if (!now || !song) return undefined
    return now.beat + Math.min(0.5, ((performance.now() - now.at) / 1000) * (song.bpm / 60))
  }, [song])

  useEffect(() => () => { run.current += 1; timers.current.forEach((id) => window.clearTimeout(id)) }, [])

  const stopAll = useCallback(() => {
    run.current += 1
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
    setCounting(0)
    setPreparing(false)
    player.stop()
  }, [player])

  const start = useCallback(async (sectionIndex = 0) => {
    if (!song || !playSong) return
    stopAll()
    if (!countIn) { void player.play(sectionIndex, playSong); return }
    const mine = ++run.current
    setPreparing(true)
    const ok = await player.prepare(playSong)
    setPreparing(false)
    if (!ok || mine !== run.current) return
    const beat = 60000 / song.bpm
    for (let count = 0; count < countIn; count++) {
      timers.current.push(window.setTimeout(() => { setCounting(countIn - count); void player.audition('rim') }, count * beat))
    }
    timers.current.push(window.setTimeout(() => { setCounting(0); void player.play(sectionIndex, playSong) }, countIn * beat))
  }, [song, playSong, countIn, player, stopAll])

  const busy = player.playing || counting > 0 || preparing
  const toggle = useCallback(() => (busy ? stopAll() : void start(player.loopSection ?? 0)), [busy, stopAll, start, player.loopSection])
  const loop = (index: number | undefined) => { player.setLoopSection(index); if (player.playing) void start(index ?? 0) }
  const take = (id: MyPart, on?: boolean) => setMine((current) => {
    const has = current.includes(id)
    const want = on ?? !has
    return want ? (has ? current : [...current, id]) : current.filter((part) => part !== id)
  })

  const sectionNow = player.position?.sectionIndex ?? player.loopSection ?? 0

  // Fret drives this page too: "play", "stop", "loop this", "I'll play bass", "I'll sing".
  const handle = useCallback((action: LiveAction) => {
    switch (action.type) {
      case 'play': if (!busy) void start(player.loopSection ?? 0); break
      case 'pause': stopAll(); break
      case 'toggle': toggle(); break
      case 'next': if (song) void start(Math.min(song.sections.length - 1, sectionNow + 1)); break
      case 'previous': void start(Math.max(0, sectionNow - 1)); break
      case 'loop': player.setLoopSection(action.on === false ? undefined : action.on === true || player.loopSection === undefined ? sectionNow : undefined); break
      case 'countIn': setCountIn(action.beats); break
      case 'muteStem': take(action.stem === 'other' ? 'guitar' : action.stem, action.muted); break
      case 'vocals': take('vocals', action.on); break
      case 'click': break
    }
  }, [busy, start, stopAll, toggle, song, sectionNow, player])
  useEffect(() => registerLiveHandler(handle), [handle])
  useEffect(() => {
    publishLiveStatus({ ready: Boolean(song), playing: player.playing, title: song?.title ?? '', loopOn: player.loopSection !== undefined, clickOn: false, songs: song ? 1 : 0 })
  }, [song, player.playing, player.loopSection])

  if (!song || !playSong) {
    return (
      <section className="mx-auto max-w-2xl space-y-4 rounded-[2rem] border border-foreground/10 bg-surface p-8 text-center">
        <p className={EYEBROW}>Live with Fret's band</p>
        <h1 className="font-display text-4xl font-black uppercase text-foreground">Make a song first</h1>
        <p className="text-foreground/65">Fret's band plays the song you make on Create, so you can play your instrument and sing over it like a real band.</p>
        <a href={hrefFor('create')} className="btn-primary inline-block">Make a song →</a>
        <SampleButton where="live" onBand={setSong} className="mx-auto" />
      </section>
    )
  }

  const upcoming = song.sections[sectionNow + 1] ? sectionName(song, sectionNow + 1) : undefined
  const bar = player.position ? player.position.barInSection + 1 : undefined
  const noWords = singing && chart && chart.notes.length === 0

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <main className="min-w-0 space-y-6">
        <section className="rounded-3xl border border-foreground/10 bg-surface p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Live · Fret's band</p>
          <h1 className="mt-3 break-words font-display text-4xl font-black uppercase leading-[1.02] text-foreground sm:text-6xl">{song.title}</h1>
          <p className="mt-3 text-xl font-black text-foreground/80">
            {song.bpm} BPM
            {mine.length > 0 && <span className="text-primary"> · you play {mine.map((id) => MY_PARTS.find((part) => part.id === id)?.label.replace(/^\S+ /, '').toLowerCase()).join(' + ')}</span>}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-5">
            <PlayButton playing={busy} onClick={toggle} label={busy ? 'Stop the band' : 'Count me in'} size="lg" />
            {counting > 0 && <span aria-live="polite" className="font-display text-7xl font-black text-primary">{counting}</span>}
            {counting === 0 && player.playing && (
              <div>
                <p className="font-display text-3xl font-black uppercase text-foreground">{sectionName(song, sectionNow)}{bar ? <span className="text-foreground/45"> · bar {bar}</span> : null}</p>
                <p className="text-sm font-bold text-foreground/50">{player.loopSection !== undefined ? 'Looping this part' : upcoming ? `Next: ${upcoming}` : 'Last part'}</p>
              </div>
            )}
            {player.loadingSounds && <span className="text-xs text-foreground/50">Loading sounds…</span>}
          </div>
          <div className="mt-6 space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-foreground/55">I play</p>
            <div className="flex flex-wrap gap-2">
              {MY_PARTS.map((part) => <button key={part.id} type="button" aria-pressed={mine.includes(part.id)} onClick={() => take(part.id)} className={chip(mine.includes(part.id))}>{part.label}</button>)}
            </div>
            <p className="text-xs text-foreground/45">The parts you pick drop out of the band, so the song has room for you. Vocals opens the vocal viewer.</p>
          </div>
          <div className="mt-6 space-y-3">
            <p className="text-xs font-black uppercase tracking-wider text-foreground/55">Play</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={player.loopSection === undefined} onClick={() => loop(undefined)} className={chip(player.loopSection === undefined)}>Whole song</button>
              {song.sections.map((section, index) => (
                <button key={index} type="button" aria-pressed={player.loopSection === index} onClick={() => loop(index)} className={chip(player.loopSection === index)}>Loop {sectionName(song, index)}</button>
              ))}
            </div>
            <label className="flex items-center gap-3 text-sm text-foreground/70">
              Count-in
              <VisualSelect art="rhythm" value={countIn} onChange={(event) => setCountIn(Number(event.target.value))} className="rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm text-foreground">
                <option value={0}>Off</option>
                <option value={4}>4 beats</option>
                <option value={8}>8 beats</option>
              </VisualSelect>
            </label>
          </div>
          {player.error && <p role="alert" className="mt-4 text-sm text-red-300">{player.error}</p>}
        </section>

        {singing && chart && !noWords && <VocalHighway chart={chart} recorded={Boolean(song.sung)} getBeat={getBeat} playing={player.playing} />}
        {noWords && (
          <section className="rounded-3xl border border-foreground/10 bg-surface p-5 text-sm leading-6 text-foreground/65">
            This song has no words yet, so there's nothing for the vocal viewer to show. <a href={hrefFor('lyrics')} className="font-bold text-primary underline underline-offset-4">Write them with Fret</a>, then come back.
          </section>
        )}

        <Suspense fallback={null}><BandStagePanel title="Fret's band" guitarStrings={song ? guitarStrings(song) : undefined} chordsOn={song && partInstrument(song, 'chords') === 'keys' ? 'keys' : 'guitar'} leadOn={song && partInstrument(song, 'lead') === 'guitar' ? 'guitar' : 'keys'} /></Suspense>
      </main>
      <aside className="space-y-6">
        <InputPanel bpm={song.bpm} />
        <section className="rounded-3xl border border-foreground/10 bg-surface p-5 text-sm leading-6 text-foreground/60">
          <h2 className="text-sm font-black uppercase tracking-wider text-foreground">Ask Fret</h2>
          <p className="mt-2">"Count me in", "loop this part", "I'll play guitar", "I'll sing", "stop".</p>
          <p className="mt-2">Want a different song? <a href={hrefFor('create')} className="font-bold text-primary underline underline-offset-4">Make one on Create</a> and it shows up here.</p>
          {song.title !== SAMPLE_TITLE && <SampleButton where="live" onBand={(next) => { stopAll(); setSong(next) }} className="mt-3" />}
          <p className="mt-2">Got your own song or a live recording? Upload it in <button type="button" onClick={() => showLiveTab('setlist')} className="font-bold text-primary underline underline-offset-4">My setlist</button> and mute the part you play.</p>
        </section>
      </aside>
    </div>
  )
}
