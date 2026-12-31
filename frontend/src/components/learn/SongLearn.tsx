import { VisualSelect } from '../ui/VisualSelect'
import type { FoundWords } from '../../studio/findWords'
import { AddWords } from '../studio/AddWords'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { bassUnderBeats, findDownbeat, onsetBands, trackBeats } from '../../rehearse/beats'
import { DRUMS, readDrums, type DrumHit } from '../../rehearse/drums'
import { drumPaper, keyText, noteName, notesPaper, partMidi, tabPaper, type PaperInfo } from '../../rehearse/paper'
import { nextString, onTheNeck, type PartInfo, type TimedNote } from '../../rehearse/parts'
import { analyzeSong } from '../../song/listen'
import { chordName, findChords, type ChordSpan } from '../../rehearse/chords'
import { hitsOf, loudnessOf, shapeOf, type Feel } from '../../rehearse/feel'
import { drumRoad, keyRoad, stringRoad } from '../../stage/road/layout'
import { Dock, useCalm } from '../ui/Dock'
import { SongMap, type Span } from '../ui/SongMap'
import { SAMPLE_TITLE } from '../../sample/sample'
import { readPart, refresh } from '../../rehearse/readPart'
import { myVoice } from '../../rehearse/voice'
import { RehearsalPlayer, type Fader } from '../../rehearse/player'
import { changeKey } from '../../audio/key/run'
import { keyWords } from '../../studio/songKey'
import { addInto, decodeMono, listStems, playingSeconds, RATE, threeTracks, type StemSource } from '../../rehearse/stems'
import { loadGrid, loadPart, loadRehearsal, saveGrid, savePart, type RehearsalSong, type SavedGrid, type SavedPart } from '../../rehearse/store'
import { getTuning, TUNINGS } from '../../riff/tab'
import { hrefFor } from '../../lib/route'
import { dispatchStudio } from '../../assistant/bus'
import { Slider } from '../beatmaker/Slider'
import { Menu } from '../ui/Menu'
import { PAGE_TITLE, PlayButton } from '../ui/PlayButton'
import { PartHighway } from './PartHighway'
import { Road } from './Road'

const SPEEDS = [0.5, 0.65, 0.8, 1]
const PICK_KEY = 'riffmancer.learn.part'
const FLAT_KEY = 'riffmancer.learn.flat'
/** The 3D road, unless it was turned off or this browser has no 3D. */
const startsFlat = () => { try { return localStorage.getItem(FLAT_KEY) === '1' || typeof WebGL2RenderingContext === 'undefined' } catch { return typeof WebGL2RenderingContext === 'undefined' } }
const pause = () => new Promise((resolve) => setTimeout(resolve, 20))
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const small = 'min-h-11 rounded-full border border-foreground/20 px-4 text-sm font-bold text-foreground/85 hover:border-foreground/50 hover:text-foreground disabled:opacity-40'

function save(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 5000)
}

/** Learn your part of a finished song from its own stems: tab or notes that follow the real track. */
export function SongLearn({ song, onOther, onWords }: { song: RehearsalSong; onOther: () => void; onWords: (words: FoundWords) => Promise<void> }) {
  const [stems, setStems] = useState<StemSource[]>([])
  const [parts, setParts] = useState<PartInfo[]>([])
  const [part, setPart] = useState<PartInfo>()
  const [grid, setGrid] = useState<SavedGrid>({ beats: [], downbeat: 0 })
  const [chords, setChords] = useState<ChordSpan[]>([])
  const [saved, setSaved] = useState<SavedPart>()
  const [busy, setBusy] = useState<string>()
  const [reading, setReading] = useState<number>()
  const [error, setError] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [levels, setLevels] = useState<Record<Fader, number>>({ band: 100, part: 60, singer: 60 })
  const [loop, setLoop] = useState<Span>()
  const [feel, setFeel] = useState<Feel>()
  const [sheet, setSheet] = useState<'levels' | 'setup' | 'words'>()
  const [flat, setFlat] = useState(startsFlat)
  const [selected, setSelected] = useState<number>()
  const [seconds, setSeconds] = useState(0)
  const [duration, setDuration] = useState(0)
  const band = useRef<Float32Array<ArrayBuffer>>(new Float32Array(0))
  const singer = useRef<Float32Array<ArrayBuffer>>(new Float32Array(0))
  const player = useRef<RehearsalPlayer>(undefined)
  const mine = useRef<Float32Array<ArrayBuffer>>(undefined)
  const [voice, setVoice] = useState<'ai' | 'me'>('ai')
  const [hasMine, setHasMine] = useState(false)
  useEffect(() => { void myVoice(song.title).then((found) => { mine.current = found; setHasMine(Boolean(found)) }).catch(() => undefined) }, [song.title])
  const run = useRef(0)
  const snares = useRef<number[]>([])

  useEffect(() => {
    const made = new RehearsalPlayer(setPlaying)
    player.current = made
    const timer = window.setInterval(() => { made.tick(); setSeconds(made.position) }, 60)
    return () => { run.current++; window.clearInterval(timer); made.dispose() }
  }, [])

  // In another key, each stem is moved once and kept, except drums and the ones Suno left silent.
  const moved = useRef(new Map<string, Float32Array<ArrayBuffer>>())
  const hear = useCallback(async (stem: StemSource): Promise<Float32Array<ArrayBuffer>> => {
    const kept = moved.current.get(stem.file)
    if (kept) return kept
    const samples = await decodeMono(await stem.read())
    if (!song.key || stem.part?.kind === 'drums' || playingSeconds(samples) < 1) return samples
    const [made] = await changeKey([samples], RATE, song.key, stem.voice)
    moved.current.set(stem.file, made)
    return made
  }, [song.key])

  // Open every stem once: the band, the singer, the beats, and which instruments really play.
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        setBusy('Opening the stems…')
        const list = await listStems(song.files)
        if (!list.some((stem) => stem.part)) throw new Error('No instrument stems in those files. Add the stems zip from Suno.')
        const found: { info: PartInfo; seconds: number }[] = []
        let known = await loadGrid()
        let pulse: Float32Array | undefined
        let bottom: Float32Array | undefined
        let low: Float32Array | undefined
        for (const [index, stem] of list.entries()) {
          if (!alive) return
          setBusy(`Opening the stems (${index + 1} of ${list.length})…`)
          const samples = await hear(stem)
          if (stem.voice) { singer.current = addInto(singer.current, samples); continue }
          band.current = addInto(band.current, samples)
          if (stem.part) found.push({ info: stem.part, seconds: playingSeconds(samples) })
          if (stem.part?.kind === 'drums' && !pulse) pulse = samples
          if (stem.part?.kind === 'bass') { low = loudnessOf(samples, RATE); if (!known) bottom = samples }
          await pause()
        }
        if (!alive) return
        if (!known) {
          setBusy('Finding the beat…')
          await pause()
          const bands = onsetBands(pulse ?? band.current, RATE)
          if (pulse) snares.current = readDrums(pulse, RATE).filter((hit) => hit.drum === 'snare').map((hit) => hit.time)
          const heard = analyzeSong({ sampleRate: RATE, channels: [band.current] })
          const beats = trackBeats(bands.low.map((value, i) => value + bands.mid[i] + bands.high[i]), song.bpm ?? heard.bpm)
          const gaps = beats.slice(1).map((beat, i) => beat - beats[i]).sort((a, b) => a - b)
          known = { beats, downbeat: findDownbeat(beats, bands.low, bottom && bassUnderBeats(bottom, RATE, beats), snares.current), bpm: gaps.length ? 60 / gaps[Math.floor(gaps.length / 2)] : heard.bpm, ...(heard.keyConfidence === 'low' ? {} : { root: heard.root, scale: heard.scale }) }
          void saveGrid(known)
        }
        const order = ['Bass', 'Guitar', 'Drums', 'Keys', 'Synth']
        const real = found.filter((item) => item.seconds >= 8).map((item) => item.info).sort((a, b) => ((order.indexOf(a.name) + 99) % 99) - ((order.indexOf(b.name) + 99) % 99))
        if (!real.length) throw new Error('Those stems are nearly silent, so there is nothing to learn from them.')
        // Drums would blur the harmony, so the chords come from everyone else.
        const tuned = new Float32Array(band.current)
        if (pulse) for (let i = 0; i < Math.min(tuned.length, pulse.length); i++) tuned[i] -= pulse[i]
        setChords(findChords(tuned, RATE, known.beats, known.downbeat))
        setFeel({ singer: loudnessOf(singer.current, RATE), kick: hitsOf(loudnessOf(pulse ?? band.current, RATE, 110)), bass: low ?? new Float32Array(0), band: loudnessOf(band.current, RATE) })
        setGrid(known)
        setStems(list)
        setParts(real)
        setDuration(band.current.length / RATE)
        let last: string | null = null
        try { last = localStorage.getItem(PICK_KEY) } catch { /* private window */ }
        setPart(real.find((item) => item.name === last) ?? real[0])
      } catch (reason) {
        if (alive) setError(reason instanceof Error ? reason.message : 'Could not open that song.')
      } finally {
        if (alive) setBusy(undefined)
      }
    })()
    return () => { alive = false; band.current = new Float32Array(0); singer.current = new Float32Array(0) }
  }, [song.id]) // eslint-disable-line react-hooks/exhaustive-deps -- words arriving later must not reopen the stems

  const open = useRef(true)
  useEffect(() => { open.current = true; return () => { open.current = false } }, [])
  // Each part is read once, whether you're waiting for it or it's being read ahead.
  const readings = useRef(new Map<string, { made: Promise<SavedPart>; tell: Set<(fraction: number) => void> }>())
  const readOnce = useCallback((info: PartInfo, samples: Float32Array, onProgress?: (fraction: number) => void): Promise<SavedPart> => {
    const key = `${song.id}|${info.name}`
    let reading = readings.current.get(key)
    if (!reading) {
      const tell = new Set<(fraction: number) => void>()
      const made = readPart(info, samples, (fraction) => tell.forEach((say) => say(fraction))).then(async (part) => {
        // Another song may have been opened meanwhile, and parts are saved under the open one.
        if (!open.current || (await loadRehearsal())?.id !== song.id) return part
        await savePart(info.name, part)
        // The bass moves on the one, so it settles where the bars start.
        if (info.kind === 'bass' && part.notes) setGrid((now) => { if (now.moved) return now; const next = { ...now, downbeat: findDownbeat(now.beats, new Float32Array(0), part.notes, snares.current) }; void saveGrid(next); return next })
        return part
      })
      reading = { made, tell }
      readings.current.set(key, reading)
      void made.catch(() => undefined).finally(() => readings.current.delete(key))
    }
    if (onProgress) reading.tell.add(onProgress)
    return reading.made
  }, [song.id])

  // Once your part is up, read the others ahead, one at a time, so switching doesn't mean waiting.
  const ready = Boolean(saved)
  useEffect(() => {
    if (!ready || !stems.length) return
    let wanted = true
    void (async () => {
      for (const info of parts) {
        if (!wanted) return
        if (await loadPart(info.name) || !wanted) continue
        const samples = await hear(stems.find((stem) => stem.file === info.file)!)
        if (wanted) await readOnce(info, samples)
      }
    })().catch(() => undefined) // It's read again, with any problem shown, when someone picks it.
    return () => { wanted = false }
  }, [ready, parts, stems, readOnce, hear])

  // Pick a part: take it out of the band, then read its notes.
  useEffect(() => {
    if (!part) return
    const id = ++run.current
    const current = () => run.current === id
    try { localStorage.setItem(PICK_KEY, part.name) } catch { /* private window */ }
    setSaved(undefined); setSelected(undefined); setReading(undefined); setError(undefined)
    void (async () => {
      try {
        setBusy(`Taking the ${part.name.toLowerCase()} out of the band…`)
        player.current?.pause()
        const samples = await hear(stems.find((stem) => stem.file === part.file)!)
        if (!current()) return
        const rest = new Float32Array(band.current)
        for (let i = 0; i < Math.min(rest.length, samples.length); i++) rest[i] -= samples[i]
        player.current?.load(threeTracks([rest, samples, voice === 'me' && mine.current ? mine.current : singer.current]))
        setBusy(undefined)
        const before = await loadPart(part.name)
        if (!current()) return
        if (before) {
          // The sample song's parts were checked by hand, so they stay as they came.
          const better = song.title === SAMPLE_TITLE ? undefined : await refresh(part, before, samples)
          if (!current()) return
          setSaved(better ?? before); if (better) void savePart(part.name, better)
          return
        }
        setReading(0)
        await pause()
        const made = await readOnce(part, samples, (fraction) => { if (current()) setReading(fraction) })
        if (current()) setSaved(made)
      } catch (reason) {
        if (current()) setError(reason instanceof Error ? reason.message : 'Could not read that part.')
      } finally {
        if (current()) { setBusy(undefined); setReading(undefined) }
      }
    })()
  }, [part, stems, voice, readOnce, hear])

  useEffect(() => { for (const fader of ['band', 'part', 'singer'] as const) player.current?.level(fader, (levels[fader] / 100) ** 1.5) }, [levels])
  useEffect(() => { player.current?.speed(speed) }, [speed])

  const sections = useMemo(() => {
    const starts = song.lines.flatMap((line, index) => (song.times[index] !== undefined && (!index || line.section !== song.lines[index - 1].section) ? [{ name: line.section.split(/\s[–-]\s/)[0], time: song.times[index] }] : []))
    // A part starts on its bar line, not on the first word.
    const ones = grid.beats.filter((_, index) => (((index - grid.downbeat) % 4) + 4) % 4 === 0)
    const snap = (time: number) => ones.filter((one) => one <= time + 0.35).at(-1) ?? 0
    const placed = starts.map((start) => ({ ...start, time: snap(start.time) }))
    if (placed.length && placed[0].time > 4 && !/intro/i.test(placed[0].name)) placed.unshift({ name: 'Intro', time: 0 })
    return placed.map((start, index) => ({ ...start, end: placed[index + 1]?.time ?? duration }))
  }, [song, grid, duration])
  const here = sections.findIndex((section) => seconds >= section.time - 0.05 && seconds < section.end - 0.05)
  const line = song.times.reduce((found, time, index) => (time <= seconds + 0.05 ? index : found), -1)

  useEffect(() => { if (player.current) player.current.loop = loop }, [loop])
  const looped = loop && sections.find((section) => Math.abs(section.time - loop.start) < 0.05 && Math.abs(section.end - loop.end) < 0.05)
  /** Loops start and stop on bar lines. */
  const snap = useCallback((time: number) => {
    const ones = [0, ...grid.beats.filter((_, index) => (((index - grid.downbeat) % 4) + 4) % 4 === 0), duration]
    return ones.reduce((best, one) => (Math.abs(one - time) < Math.abs(best - time) ? one : best), 0)
  }, [grid, duration])
  const shape = useMemo(() => (feel ? shapeOf(feel.band, 260) : []), [feel])

  const tuning = getTuning(saved?.tuning ?? (part?.kind === 'bass' ? 'bass' : 'standard'))
  const onStrings = part?.kind === 'bass' || part?.kind === 'guitar'
  const frets = useMemo(() => (onStrings && saved?.notes ? onTheNeck(saved.notes, tuning) : undefined), [onStrings, saved?.notes, tuning])
  const shown: TimedNote[] | undefined = frets ?? saved?.notes
  const picked = selected === undefined ? undefined : shown?.[selected]
  const plan = useMemo(() => (saved?.hits ? drumRoad(saved.hits) : frets ? stringRoad(frets, tuning.strings) : saved?.notes ? keyRoad(saved.notes) : onStrings ? stringRoad([], tuning.strings) : keyRoad([])), [saved, frets, tuning, onStrings])
  const chord = part?.kind === 'drums' ? -1 : chords.findIndex((item) => seconds >= item.start - 0.05 && seconds < item.end - 0.05)
  const nextChord = part?.kind === 'drums' ? undefined : chords.slice(chord < 0 ? 0 : chord + 1).find((item) => item.start > seconds)
  const see = (value: boolean) => { setFlat(value); try { localStorage.setItem(FLAT_KEY, value ? '1' : '0') } catch { /* private window */ } }
  useCalm(playing)
  const empty = saved && !saved.hits?.length && !shown?.length

  const update = (next: SavedPart) => { setSaved(next); if (part) void savePart(part.name, next) }
  const edit = (change?: Partial<TimedNote>) => {
    if (!saved || !picked || !shown) return
    // Edit what's on screen: a note moved an octave to fit the neck stays where it was put.
    const notes = shown.flatMap((note, index) => (index !== selected ? [strip(note)] : change ? [{ ...strip(note), ...change }] : []))
    update({ ...saved, notes, edited: true })
    if (!change) setSelected(undefined)
  }
  const strip = ({ start, end, midi, velocity, string, pinned }: TimedNote): TimedNote => ({ start, end, midi, velocity, ...(pinned ? { string, pinned } : {}) })

  const pickedHit = selected === undefined ? undefined : saved?.hits?.[selected]
  const editHit = (drum?: DrumHit['drum']) => {
    if (!saved?.hits || selected === undefined) return
    update({ ...saved, hits: saved.hits.flatMap((hit, index) => (index !== selected ? [hit] : drum ? [{ ...hit, drum }] : [])), edited: true })
    if (!drum) setSelected(undefined)
  }

  const go = useCallback((time: number) => { player.current?.seek(time); setSeconds(time) }, [])
  const toggle = useCallback(() => { const now = player.current; if (!now) return; if (now.playing) now.pause(); else { setSelected(undefined); void now.play().catch(() => setError('The browser blocked the sound. Press play again.')) } }, [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.code !== 'Space' || (target && /^(INPUT|TEXTAREA|SELECT|BUTTON|SUMMARY)$/.test(target.tagName))) return
      event.preventDefault(); toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  const keyRoot = song.root ?? grid.root
  const info: PaperInfo = { title: song.title, part: part?.name ?? '', bpm: song.bpm ?? grid.bpm, key: keyRoot === undefined ? undefined : keyText(keyRoot, song.scale ?? grid.scale), beats: grid.beats, downbeat: grid.downbeat, sections, chords }
  const fileName = `${song.title} - ${part?.name ?? 'part'}`.replace(/[^\p{L}\p{N}\s._-]/gu, '')
  const paper = () => (saved?.hits ? drumPaper({ ...info, chords: undefined }, saved.hits) : frets ? tabPaper(info, frets, tuning) : notesPaper(info, saved?.notes ?? []))
  const print = () => {
    const sheet = window.open('', '_blank')
    if (!sheet) { setError('The browser blocked the print page. Allow pop-ups, or save the part instead.'); return }
    sheet.document.title = fileName
    const text = sheet.document.createElement('pre')
    text.style.cssText = 'font: 12px/1.35 ui-monospace, Menlo, monospace; margin: 24px; white-space: pre'
    text.textContent = paper()
    sheet.document.body.append(text)
    sheet.print()
  }
  const canSave = ready && !empty

  const tab = (id: NonNullable<typeof sheet>, label: string) => <button type="button" aria-expanded={sheet === id} onClick={() => setSheet((now) => (now === id ? undefined : id))} className={`min-h-11 rounded-full px-4 text-sm font-bold ${sheet === id ? 'bg-foreground text-background' : 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'}`}>{label}</button>
  const pickNote = playing ? undefined : setSelected
  const menus = useRef<HTMLDivElement>(null)
  const getPosition = useCallback(() => player.current?.position ?? 0, [])

  const editor = (picked || pickedHit) && (
    <div className="flex flex-wrap items-center gap-2">
      {picked ? (
        <>
          <span className="mr-2 text-lg font-black text-foreground">{noteName(picked.midi)}</span>
          <button type="button" className={small} onClick={() => edit({ midi: picked.midi - 1, pinned: undefined })}>Lower</button>
          <button type="button" className={small} onClick={() => edit({ midi: picked.midi + 1, pinned: undefined })}>Higher</button>
          {frets && nextString(frets[selected!], tuning) !== undefined && <button type="button" className={small} onClick={() => edit({ string: nextString(frets[selected!], tuning), pinned: true })}>Other string</button>}
          <button type="button" className={small} onClick={() => edit()}>Delete</button>
        </>
      ) : (
        <>
          <span className="mr-2 font-bold text-foreground">This hit is a</span>
          {DRUMS.map(({ id, label }) => <button key={id} type="button" aria-pressed={pickedHit!.drum === id} className={pickedHit!.drum === id ? 'min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-background' : small} onClick={() => editHit(id)}>{label}</button>)}
          <button type="button" className={small} onClick={() => editHit()}>Delete</button>
        </>
      )}
      <button type="button" className={`${small} ml-auto`} onClick={() => setSelected(undefined)}>Done</button>
    </div>
  )

  return (
    <section aria-label="Learn a song">
      {/* The stage fills the window down to the dock */}
      <div className="fixed inset-x-0 bottom-[var(--dock-h,12rem)] top-0 z-0 overflow-hidden">
        {flat
          ? <div className="absolute inset-x-0 bottom-20 px-3 sm:px-6"><PartHighway frets={frets} tuning={tuning} notes={frets ? undefined : saved?.notes} hits={saved?.hits} chords={part?.kind === 'drums' ? undefined : chords} beats={grid.beats} downbeat={grid.downbeat} loop={loop} selected={selected} getPosition={getPosition} onPick={pickNote} /></div>
          : <Road menus={menus} plan={plan} beats={grid.beats} downbeat={grid.downbeat} feel={feel} playing={playing} selected={selected} label={saved?.hits ? 'Drum part' : onStrings ? 'Tab' : 'Notes'} getPosition={getPosition} onPick={pickNote} onFail={() => setFlat(true)} />}
        {!flat && (chord >= 0 || nextChord) && (
          <p className="pointer-events-none absolute bottom-24 left-10 hidden sm:block" aria-live="off">
            <span className="block font-display text-7xl font-black leading-none text-foreground">{chord >= 0 ? chordName(chords[chord]) : ''}</span>
            {nextChord && <span className="mt-2 block text-xl font-bold text-foreground/65">then {chordName(nextChord)}</span>}
          </p>
        )}
        <p className="pointer-events-none absolute inset-x-0 bottom-3 px-4 text-center text-lg font-bold text-foreground [text-shadow:0_1px_10px_var(--color-background),0_0_3px_var(--color-background)] sm:text-2xl">{line >= 0 ? song.lines[line]?.text : ''}</p>
        {(busy || reading !== undefined || empty) && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center" role="status">
            <div className="rounded-2xl bg-surface px-6 py-4 shadow-2xl">
              <p className="text-base font-bold text-foreground">{busy ?? (empty ? 'I couldn’t pick out clear notes here. You can still play along with the track.' : `Working out the notes… ${Math.round((reading ?? 0) * 100)}%`)}</p>
              {!busy && reading !== undefined && <p className="mt-1 text-sm text-foreground/65">Only the first time, and the other parts are read while you play.</p>}
            </div>
          </div>
        )}
      </div>

      <div ref={menus} className="steps-aside relative z-10">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className={`${PAGE_TITLE} min-w-0 truncate !text-2xl sm:!text-3xl`}>{song.title}{song.key ? <span className="ml-3 whitespace-nowrap font-sans text-base font-bold normal-case tracking-normal text-foreground/65">{keyWords(song.key)}</span> : null}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <a href={hrefFor('studio')} onClick={() => dispatchStudio({ type: 'sing' })} className={`${small} inline-flex items-center`}>Sing it</a>
            <button type="button" onClick={onOther} className={small}>Another song</button>
            <Menu label="Save my part" items={[
              { label: 'Print', hint: 'Tab or notes, bar by bar', onClick: print, disabled: !canSave },
              { label: 'Text file', hint: 'To send to your bandmate', onClick: () => save(new Blob([paper()], { type: 'text/plain' }), `${fileName}.txt`), disabled: !canSave },
              { label: 'MIDI', hint: 'Lines up with the stems in any DAW', onClick: () => save(new Blob([partMidi(info, saved?.notes ?? [], saved?.hits, part?.kind === 'bass' ? 33 : part?.kind === 'guitar' ? 29 : 0) as Uint8Array<ArrayBuffer>], { type: 'audio/midi' }), `${fileName}.mid`), disabled: !canSave },
            ]} />
          </div>
        </div>
        {parts.length > 0 && (
          <div role="group" aria-label="Your instrument" className="mt-3 flex flex-wrap gap-1.5">
            {parts.map((item) => <button key={item.file} type="button" aria-pressed={item === part} onClick={() => setPart(item)} className={`min-h-11 rounded-full px-5 text-base font-black transition-colors ${item === part ? 'bg-primary text-background' : 'bg-background/60 text-foreground/80 hover:bg-foreground/10 hover:text-foreground'}`}>{item.name}</button>)}
          </div>
        )}
        {error && <p role="alert" className="mt-3 max-w-2xl rounded-2xl border border-red-400/40 bg-background px-5 py-3 text-foreground">{error}</p>}
      </div>

      <Dock label="Song controls" sheet={editor || (sheet === 'levels' ? (
        <div>
          <div className="grid gap-5 sm:grid-cols-3">
            {([['part', `Recorded ${part?.name.toLowerCase() ?? 'part'}`, 'Turn it down as you learn, off to take its place'], ['band', 'The band', 'Everyone else'], ['singer', 'Singer', 'Helps you keep your place']] as const).map(([fader, label, hint]) => (
              <Slider key={fader} label={label} value={levels[fader]} min={0} max={100} step={1} display={levels[fader] ? `${levels[fader]}%` : 'Off'} hint={hint} onChange={(value) => setLevels((now) => ({ ...now, [fader]: value }))} />
            ))}
          </div>
          {hasMine && <button type="button" aria-pressed={voice === 'me'} disabled={reading !== undefined || Boolean(busy)} onClick={() => setVoice((now) => (now === 'me' ? 'ai' : 'me'))} className={`mt-4 ${voice === 'me' ? 'min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-background' : small}`}>{voice === 'me' ? 'Hearing your vocal' : 'Use my recorded vocal'}</button>}
        </div>
      ) : sheet === 'setup' ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <div role="group" aria-label="View" className="flex items-center gap-1">
            {([[false, '3D road'], [true, 'Flat tab']] as const).map(([value, label]) => <button key={label} type="button" aria-pressed={flat === value} onClick={() => see(value)} className={`min-h-11 rounded-full px-4 text-sm font-bold ${flat === value ? 'bg-foreground text-background' : 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'}`}>{label}</button>)}
          </div>
          {onStrings && (
            <label className="flex items-center gap-2 text-sm text-foreground/75">Tuning
              <VisualSelect art="instrument" value={tuning.id} onChange={(event) => saved && update({ ...saved, tuning: event.target.value })} disabled={!saved} className="min-h-11 rounded-full border border-foreground/20 bg-background px-4 text-sm font-semibold text-foreground">
                {TUNINGS.filter((item) => item.instrument === part?.kind).map((item) => <option key={item.id} value={item.id}>{item.name.replace(/^(Guitar|Bass), /, '')}</option>)}
              </VisualSelect>
            </label>
          )}
          {grid.beats.length > 0 && <button type="button" onClick={() => { const next = { ...grid, downbeat: (grid.downbeat + 1) % 4, moved: true }; setGrid(next); void saveGrid(next) }} title="If the count starts in the wrong place, press until bar 1 lands on the one" className={small}>Move the bars</button>}
          <p className="w-full max-w-3xl text-sm leading-6 text-foreground/65">Riffmancer works the notes, beats and fingering out by ear, so some will be wrong. Pause and tap one to fix it. Everything stays on this computer.</p>
        </div>
      ) : sheet === 'words' && !song.lines.length ? <AddWords onWords={onWords} /> : undefined)}>
        <SongMap seconds={seconds} duration={duration} sections={sections} shape={shape} loop={loop} snap={snap} disabled={!duration}
          onSeek={(time) => { if (loop && (time < loop.start - 0.05 || time >= loop.end)) setLoop(undefined); go(time) }} onLoop={(span) => { setLoop(span); go(span.start) }} />
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 pr-14">
          <PlayButton playing={playing} onClick={toggle} label="Play" disabled={Boolean(busy) || !part} />
          <span className="min-w-24 font-mono text-sm tabular-nums text-foreground/75">{clock(seconds)} / {clock(duration)}</span>
          {(chord >= 0 || nextChord) && <span className="font-black text-foreground sm:hidden">{chord >= 0 ? chordName(chords[chord]) : ''}{nextChord && <span className="font-bold text-foreground/65"> then {chordName(nextChord)}</span>}</span>}
          <div role="group" aria-label="Speed" className="flex">
            {SPEEDS.map((value) => <button key={value} type="button" aria-pressed={speed === value} onClick={() => setSpeed(value)} className={`min-h-11 rounded-full px-3 text-sm font-bold ${speed === value ? 'bg-foreground text-background' : 'text-foreground/75 hover:bg-foreground/10 hover:text-foreground'}`}>{value === 1 ? 'Full speed' : `${value * 100}%`}</button>)}
          </div>
          {sections.length > 1 && <button type="button" aria-pressed={Boolean(loop)} title="Or drag across the song above" onClick={() => { const section = sections[Math.max(0, here)]; setLoop((now) => (now ? undefined : { start: section.time, end: section.end })) }} className={loop ? 'min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-background' : small}>{loop ? `Looping ${looped?.name ?? 'your pick'}` : 'Loop this part'}</button>}
          <div className="flex items-center sm:ml-auto">
            {tab('levels', 'Levels')}{tab('setup', 'Setup')}{!song.lines.length && tab('words', 'Add the words')}
          </div>
        </div>
      </Dock>
    </section>
  )
}
