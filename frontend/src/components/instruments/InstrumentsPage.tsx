import { lazy, Suspense, useEffect, useState } from 'react'
import type { SynthPart } from '../../beatmaker/engine/types'
import type { SynthPatch } from '../../beatmaker/genres'
import { askFret, startFretRecording } from '../../assistant/bus'
import { hrefFor } from '../../lib/route'
import { registerSongEditor } from '../../lyrics/sheet'
import { applyEdit, EditError, type SongEdit } from '../../song/edit'
import { commit, currentVersion, loadHistory, saveHistory, type SongHistory } from '../../song/history'
import type { SongSpec } from '../../song/spec'
import { DRUM_SETS } from '../../song/instruments'
import { SynthPanel } from '../beatmaker/SynthPanel'
import { GuitarRig } from '../create/GuitarRig'
import { InstrumentPicker } from '../create/InstrumentPicker'
import { PlayAlong } from '../create/PlayAlong'
import { useSongPlayer } from '../create/useSongPlayer'
import { EYEBROW, PAGE_TITLE, PlayButton } from '../ui/PlayButton'
import { Workstation } from '../workstation/Workstation'
import { BassRigPanel } from './BassRigPanel'
import { SoundTools } from './SoundTools'
import { INSTRUMENT_TABS, OPEN_INSTRUMENT_EVENT, saveInstrumentTab, savedInstrumentTab, type InstrumentTab } from './instrumentTab'

// The garage drum machine imports Tone.js directly, so it loads only when the Drums tab opens.
const DrumWorkstation = lazy(() => import('../drums/DrumWorkstation').then((module) => ({ default: module.DrumWorkstation })))

const CARD = 'rounded-3xl border border-foreground/10 bg-surface p-4 sm:p-5'
const H2 = 'text-[11px] font-black uppercase tracking-[0.2em] text-secondary'
const LINK = 'rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/75 hover:border-primary/60 hover:text-foreground'

/** One block per instrument: how it sounds, playing it, and what to do with it. */
function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={CARD} aria-label={title}>
      <h2 className={`${H2} mb-3`}>{title}</h2>
      {children}
    </section>
  )
}

/**
 * The instrument rack: Keys, Guitar, Bass, Drums and Synth, each with its sound, a way to play it
 * over your song, and what to do next. Edits go into the same song (and undo history) as Create.
 */
export function InstrumentsPage() {
  const [history, setHistory] = useState<SongHistory>(loadHistory)
  const song = currentVersion(history)?.song
  const [tab, setTabState] = useState<InstrumentTab>(savedInstrumentTab)
  const [synthPart, setSynthPart] = useState<SynthPart>('lead')
  const [note, setNote] = useState('')
  const player = useSongPlayer(song)

  useEffect(() => { saveHistory(history) }, [history])
  useEffect(() => registerSongEditor({
    get: () => currentVersion(history)?.song,
    set: (next, said) => setHistory((current) => commit(current, next, said, true)),
  }), [history])
  useEffect(() => {
    const open = (event: Event) => setTabState((event as CustomEvent<InstrumentTab>).detail)
    window.addEventListener(OPEN_INSTRUMENT_EVENT, open)
    return () => window.removeEventListener(OPEN_INSTRUMENT_EVENT, open)
  }, [])
  useEffect(() => () => player.stop(), [])

  const setTab = (next: InstrumentTab) => { setTabState(next); saveInstrumentTab(next) }
  const setSong = (next: SongSpec, said: string) => setHistory((current) => commit(current, next, said, true))
  const onEdit = (edit: SongEdit, said: string) => {
    if (!song) return
    try {
      const result = applyEdit(song, edit)
      setSong(result.song, said)
      setNote(`✓ ${result.summary.charAt(0).toUpperCase()}${result.summary.slice(1)}.`)
    } catch (reason) {
      setNote(reason instanceof EditError ? reason.message : 'That change did not work.')
    }
  }

  const noSong = (
    <div className={`${CARD} text-center`}>
      <p className="text-sm text-foreground/65">These sounds belong to a song. Make one on Create (or ask Fret), then come back to pick the rig.</p>
      <a href={hrefFor('create')} className="mt-3 inline-block rounded-full bg-primary px-5 py-2 text-sm font-black text-background hover:bg-secondary">Go to Create</a>
    </div>
  )

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={EYEBROW}>Make</p>
          <h1 className={PAGE_TITLE}>Instruments</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-foreground/60">
            Pick how each instrument sounds, play it over your song, and take it further. Changes land in {song ? <strong className="text-foreground">{song.title}</strong> : 'your song'} with undo on Create.
          </p>
        </div>
        {song && (
          <div className="flex items-center gap-3">
            <PlayButton playing={player.playing} label="Hear the song" onClick={() => (player.playing ? player.stop() : void player.play(0))} />
            <span className="text-xs text-foreground/55">{player.loadingSounds ? 'Loading sounds…' : player.playing ? 'Playing. Change a sound to hear it.' : 'Hear the song'}</span>
          </div>
        )}
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Instrument">
        {INSTRUMENT_TABS.map((option) => (
          <button key={option.id} type="button" role="tab" aria-selected={tab === option.id} onClick={() => setTab(option.id)}
            className={`rounded-full px-4 py-2 text-sm font-black ${tab === option.id ? 'bg-secondary text-background' : 'bg-foreground/5 text-foreground/65 hover:text-foreground'}`}>
            {option.label}
          </button>
        ))}
      </div>
      {note && <p role="status" className="text-sm text-primary">{note}</p>}

      {tab === 'keys' && (
        <>
          {song && (
            <Block title="Play along with your song">
              <PlayAlong song={song} />
            </Block>
          )}
          <Workstation />
        </>
      )}

      {tab === 'guitar' && (song ? (
        <>
          <Block title="Sound">
            <GuitarRig song={song} onEdit={onEdit} />
            <div className="mt-3"><SoundTools song={song} part="chords" onEdit={onEdit} /></div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={LINK} onClick={() => askFret('fingerpick the guitar')}>Fingerpick it (acoustic)</button>
              <button type="button" className={LINK} onClick={() => askFret('strum the guitar')}>Strum it (acoustic)</button>
            </div>
          </Block>
          <Block title="Play">
            <PlayAlong song={song} fixedPart="chords" />
          </Block>
          <Block title="Use it">
            <div className="flex flex-wrap gap-2">
              <button type="button" className={LINK} onClick={() => startFretRecording('tabs')}>● Record your guitar, get tabs</button>
              <a className={LINK} href={hrefFor('riff')}>Riff Lab</a>
              <button type="button" className={LINK} onClick={() => askFret('write a guitar riff for the verse')}>Ask Fret for a riff</button>
            </div>
          </Block>
        </>
      ) : noSong)}

      {tab === 'bass' && (song ? (
        <>
          <Block title="Bass rig">
            <BassRigPanel song={song} onEdit={onEdit} />
            <div className="mt-3"><SoundTools song={song} part="bass" onEdit={onEdit} /></div>
          </Block>
          <Block title="Play">
            <PlayAlong song={song} fixedPart="bass" />
          </Block>
          <Block title="Use it">
            <div className="flex flex-wrap gap-2">
              <a className={LINK} href={hrefFor('learn')}>Learn this bass line (fretboard and tabs)</a>
              <button type="button" className={LINK} onClick={() => startFretRecording('tabs')}>● Record your bass, get tabs</button>
              <button type="button" className={LINK} onClick={() => askFret('jam with me on bass')}>Jam with Fret on bass</button>
            </div>
          </Block>
        </>
      ) : noSong)}

      {tab === 'drums' && (song ? (
        <>
          <Block title="Kit">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Drum kit">
              {[{ id: 'synth', name: 'Synth drums' }, ...DRUM_SETS].map((set) => {
                const on = (song.kit.set ?? 'synth') === set.id
                return (
                  <button key={set.id} type="button" role="radio" aria-checked={on} onClick={() => onEdit({ type: 'set_instrument', part: 'drums', instrument: set.id }, 'drum kit')}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold ${on ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/65 hover:text-foreground'}`}>{set.name}</button>
                )
              })}
            </div>
            <div className="mt-3"><SoundTools song={song} part="drums" onEdit={onEdit} /></div>
          </Block>
          <Block title="Use it">
            <div className="flex flex-wrap gap-2">
              <button type="button" className={LINK} onClick={() => askFret('new drums')}>New beat</button>
              <button type="button" className={LINK} onClick={() => askFret('roomy live drums')}>Roomy live drums</button>
              <button type="button" className={LINK} onClick={() => startFretRecording('like')}>● Record a beat you like</button>
              <a className={LINK} href={hrefFor('create')}>Edit the drum grid (Create → Parts → Drums)</a>
            </div>
          </Block>
        </>
      ) : noSong)}
      {tab === 'drums' && (
        <Block title="Drum machine (on its own, no song needed)">
          <Suspense fallback={<p className="text-sm text-foreground/55">Loading the drum machine…</p>}>
            <DrumWorkstation />
          </Suspense>
        </Block>
      )}

      {tab === 'synth' && (song ? (
        <>
          <Block title="Who plays each part">
            <InstrumentPicker song={song} onEdit={onEdit} />
          </Block>
          <Block title="Synth sounds">
            <div className="mb-3"><SoundTools key={synthPart} song={song} part={synthPart} onEdit={onEdit} /></div>
            <SynthPanel part={synthPart} patches={song.sounds} onPart={setSynthPart} onChange={(part, patch: SynthPatch) => setSong({ ...song, sounds: { ...song.sounds, [part]: patch } }, `tweaked the ${part} sound`)} />
          </Block>
          <Block title="Play">
            <PlayAlong song={song} fixedPart={synthPart} />
          </Block>
        </>
      ) : noSong)}
    </div>
  )
}
