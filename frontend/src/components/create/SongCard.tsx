import { Menu } from '../ui/Menu'
import { DRUM_VOICES, getGenre, type DrumVoice } from '../../beatmaker/genres'
import { commercialOk, creditLine, sampleLabel, validSample, type SampleRef } from '../../song/samples'
import { NOTE_NAMES, SCALE_LABELS } from '../../beatmaker/theory'
import { DRUM_SETS } from '../../song/instruments'
import type { SongHistory } from '../../song/history'
import { formatDuration, sectionName, type SectionKind, type SongSpec } from '../../song/spec'
import { PlayButton } from '../ui/PlayButton'
import type { Position } from './useSongPlayer'

/** Section colours come from the theme, so the song map matches whichever genre look is on. */
export const KIND_COLORS: Record<SectionKind, string> = {
  intro: 'bg-secondary/15 border-secondary/35',
  verse: 'bg-foreground/10 border-foreground/20',
  build: 'bg-secondary/30 border-secondary/55',
  chorus: 'bg-primary/30 border-primary/60',
  drop: 'bg-primary/30 border-primary/60',
  bridge: 'bg-foreground/20 border-foreground/40',
  breakdown: 'bg-primary/15 border-primary/40 border-dashed',
  break: 'bg-foreground/5 border-foreground/15',
  solo: 'bg-amber-500/35 border-amber-300/60',
  outro: 'bg-secondary/15 border-secondary/35',
}

const SHORT: Record<SectionKind, string> = { intro: 'I', verse: 'V', build: 'Bu', chorus: 'C', drop: 'D', bridge: 'Br', breakdown: 'BD', break: 'Bk', solo: 'S', outro: 'O' }

/** "V2", "C3": section names that fit on a phone. */
function shortName(song: SongSpec, index: number): string {
  const kind = song.sections[index].kind
  const same = song.sections.filter((section) => section.kind === kind).length
  const number = song.sections.slice(0, index + 1).filter((section) => section.kind === kind).length
  return same > 1 ? `${SHORT[kind]}${number}` : SHORT[kind]
}

interface SongCardProps {
  song: SongSpec
  history: SongHistory
  playing: boolean
  position: Position | undefined
  selected: number | undefined
  loopSection: number | undefined
  drawerOpen: boolean
  onPlay: () => void
  onSelect: (index: number) => void
  onPlayFrom: (index: number) => void
  onLoop: (index: number | undefined) => void
  onAskAbout: (index: number) => void
  onUndo: () => void
  onRedo: () => void
  onVersion: (index: number) => void
  onToggleDrawer: () => void
  lyricsOpen?: boolean
  onToggleLyrics?: () => void
  onExportDawPack?: () => void
  exportingDawPack?: boolean
  /** Packs the song for BandLab. */
  onBandlab?: () => void
  /** A totally different song in the same genre or style. */
  onNext: () => void
  /** Recorded instruments are still downloading. */
  loadingSounds?: boolean
  /** Takes a real drum sample off, back to the synth drum. */
  onRemoveSample?: (voice: DrumVoice) => void
  bouncing: boolean
  onSingOver: () => void
}

/** "Picked bass · Distorted guitar · Guitar solo · Acoustic kit": who's playing, recorded or synth. */
function bandLine(song: SongSpec): string {
  const parts = (['bass', 'chords', 'lead'] as const).map((part) => song.sounds[part].name.replace(/ \(edited\)$/, ''))
  const kit = DRUM_SETS.find((set) => set.id === song.kit.set)?.name ?? 'Synth drums'
  return [...parts, kit].join(' · ')
}

/** The one thing on screen besides Fret: the song, its parts, and its versions. */
export function SongCard(props: SongCardProps) {
  const { song, history, playing, position, selected, loopSection } = props
  const genre = getGenre(song.genreId)
  const key = `${NOTE_NAMES[song.root]} ${SCALE_LABELS[song.scale].split(' ')[0].toLowerCase()}`
  const samples = DRUM_VOICES.flatMap((voice) => { const sample = validSample(song.samples?.[voice]); return sample ? [[voice, sample] as [DrumVoice, SampleRef]] : [] })
  const band = bandLine(song)
  const selectedIndex = selected !== undefined && selected < song.sections.length ? selected : undefined
  return (
    <section aria-label="Your song" className="rounded-3xl border border-foreground/10 bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-4">
        <PlayButton playing={playing} onClick={props.onPlay} label="Play the song" size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-2xl font-black text-foreground sm:text-3xl">{song.title}</h1>
          <p className="mt-0.5 truncate text-xs font-bold text-foreground/50">{song.style ?? genre.name} · {song.bpm} BPM · {key} · {formatDuration(song)}</p>
          <p className="mt-1 truncate text-[11px] text-foreground/45" title={band}>{props.loadingSounds ? 'Loading the instruments…' : band}</p>
        </div>
        <button
          type="button"
          onClick={props.onNext}
          title={`Don't like it? Get a totally different ${song.style ?? genre.name} song`}
          className="flex shrink-0 flex-col items-center rounded-2xl border border-primary/50 px-3 py-2 text-primary hover:bg-primary hover:text-background"
        >
          <span className="text-lg font-black leading-none" aria-hidden="true">⏭</span>
          <span className="mt-0.5 text-[11px] font-black uppercase tracking-wider">Next</span>
        </button>
      </div>

      <div className="mt-4 flex gap-1" role="group" aria-label="Song parts">
        {song.sections.map((section, index) => {
          const current = position?.sectionIndex === index
          const progress = current && position ? (position.barInSection * 16 + position.step + 1) / (section.bars * 16) : 0
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => props.onSelect(index)}
              style={{ flexGrow: section.bars, flexBasis: 0 }}
              aria-pressed={selectedIndex === index}
              aria-label={`${sectionName(song, index)}, ${section.bars} bars`}
              className={`relative h-14 min-w-0 overflow-hidden rounded-xl border px-1.5 text-left transition ${KIND_COLORS[section.kind]} ${selectedIndex === index ? 'ring-2 ring-foreground' : 'hover:brightness-125'}`}
            >
              {current && <span className="absolute inset-y-0 left-0 bg-foreground/15" style={{ width: `${progress * 100}%` }} />}
              <span className="relative block truncate text-[11px] font-black uppercase tracking-wide text-foreground/85"><span className="sm:hidden">{shortName(song, index)}</span><span className="hidden sm:inline">{sectionName(song, index)}</span></span>
              <span className="relative hidden truncate font-mono text-[10px] text-foreground/50 sm:block">{section.bars} bars{loopSection === index ? ' · loop' : ''}</span>
              <span className="relative mt-0.5 flex gap-0.5" aria-hidden="true">
                {Array.from({ length: section.energy }, (_, dot) => <span key={dot} className="h-1 w-1 rounded-full bg-foreground/60" />)}
              </span>
            </button>
          )
        })}
      </div>

      {selectedIndex !== undefined && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-black uppercase tracking-wider text-foreground/60">{sectionName(song, selectedIndex)}</span>
          <button type="button" onClick={() => props.onPlayFrom(selectedIndex)} className="rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/75 hover:border-primary hover:text-foreground">▶ Play from here</button>
          <button type="button" onClick={() => props.onLoop(loopSection === selectedIndex ? undefined : selectedIndex)} aria-pressed={loopSection === selectedIndex} className={`rounded-full border px-3 py-1.5 font-bold ${loopSection === selectedIndex ? 'border-primary bg-primary text-background' : 'border-foreground/15 text-foreground/75 hover:border-primary hover:text-foreground'}`}>⟲ Loop it</button>
          <button type="button" onClick={() => props.onAskAbout(selectedIndex)} className="rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/75 hover:border-primary hover:text-foreground">Ask Fret to change it</button>
        </div>
      )}

      {samples.length > 0 && (
        <div className="mt-4 rounded-2xl border border-foreground/10 bg-background/40 px-3 py-2">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-foreground/50">Real drums{samples.some(([, sample]) => sample.source === 'freesound') ? ' · from Freesound' : ''}</p>
          <ul className="mt-1 space-y-1">
            {samples.map(([voice, sample]) => (
              <li key={voice} className="flex items-center gap-2 text-xs">
                <span className="w-20 shrink-0 font-bold capitalize text-foreground/80">{sampleLabel(voice)}</span>
                {sample.source === 'mine' ? (
                  <span className="min-w-0 flex-1 truncate text-foreground/65" title="Your own sound, kept in this browser">"{sample.name}" · your sound</span>
                ) : (
                  <a href={sample.page} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-foreground/65 underline decoration-foreground/20 underline-offset-2 hover:text-foreground" title={creditLine(sample)}>
                    "{sample.name}" by {sample.author}
                  </a>
                )}
                <span title={commercialOk(sample.license) ? (sample.license === 'CC0' ? 'Free to use, no credit needed' : 'Free to use with credit to the author') : 'Not for commercial releases'} className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${sample.license === 'CC0' ? 'bg-primary/15 text-primary' : commercialOk(sample.license) ? 'bg-foreground/10 text-foreground/70' : 'bg-red-500/15 text-red-300'}`}>{sample.license}</span>
                {props.onRemoveSample && <button type="button" onClick={() => props.onRemoveSample?.(voice)} aria-label={`Back to the synth ${sampleLabel(voice)}`} title="Back to the synth drum" className="shrink-0 rounded-full px-1.5 text-foreground/45 hover:text-foreground">×</button>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-foreground/10 pt-3">
        <button type="button" onClick={props.onUndo} disabled={history.index <= 0} className="rounded-full px-3 py-1.5 text-xs font-bold text-foreground/60 hover:bg-foreground/5 hover:text-foreground disabled:opacity-30">↶ Undo</button>
        <button type="button" onClick={props.onRedo} disabled={history.index >= history.versions.length - 1} className="rounded-full px-3 py-1.5 text-xs font-bold text-foreground/60 hover:bg-foreground/5 hover:text-foreground disabled:opacity-30">↷ Redo</button>
        <label className="order-last min-w-0 basis-full sm:order-none sm:basis-0 sm:flex-1">
          <span className="sr-only">Versions</span>
          <select value={history.index} onChange={(event) => props.onVersion(Number(event.target.value))} className="w-full truncate rounded-full border border-foreground/10 bg-background px-3 py-1.5 text-xs text-foreground/75">
            {history.versions.map((version, index) => (
              <option key={`${version.at}-${index}`} value={index}>v{index + 1} · {version.note}</option>
            )).reverse()}
          </select>
        </label>
        {props.bouncing
          ? <button type="button" onClick={props.onSingOver} aria-pressed className="rounded-full border border-red-400 bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-200">● Recording… stop</button>
          : <Menu label="Take it further" items={[
              { label: '🎤 Sing over it', hint: 'Record the song into the Studio and sing on top', onClick: props.onSingOver },
              { label: '🎸 Learn the bass', hint: 'Fretboard, tab and notes that follow the song', href: '#/learn' },
              ...(props.onExportDawPack ? [{ label: props.exportingDawPack ? '📦 Building pack…' : '📦 Export for any DAW', hint: 'Mix WAV, a WAV and MIDI per part, and a README for Ableton, FL Studio, GarageBand, Reaper and more', onClick: props.onExportDawPack, disabled: props.exportingDawPack }] : []),
              ...(props.onBandlab ? [{ label: '📦 Send to BandLab', hint: 'MIDI per part, drum patterns, WAVs and import steps for BandLab', onClick: props.onBandlab, disabled: props.exportingDawPack }] : []),
            ]} />}
        {props.onToggleLyrics && (
          <button type="button" onClick={props.onToggleLyrics} aria-expanded={props.lyricsOpen} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${props.lyricsOpen ? 'border-secondary text-secondary' : 'border-foreground/15 text-foreground/60 hover:text-foreground'}`}>
            ✍️ Lyrics
          </button>
        )}
        <button type="button" onClick={props.onToggleDrawer} aria-expanded={props.drawerOpen} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${props.drawerOpen ? 'border-secondary text-secondary' : 'border-foreground/15 text-foreground/60 hover:text-foreground'}`}>
          {props.drawerOpen ? 'Close the hood' : 'Under the hood'}
        </button>
      </div>
    </section>
  )
}
