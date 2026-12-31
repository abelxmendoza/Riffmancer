import { VisualSelect } from '../ui/VisualSelect'
import { useState } from 'react'
import type { MixPart } from '../../beatmaker/engine/types'
import { getGenre, type DrumVoice } from '../../beatmaker/genres'
import { cycleVelocity, gridToPattern, parseDrumPattern } from '../../beatmaker/pattern'
import { chordLabel, NOTE_NAMES, SCALE_LABELS, SCALES, type ScaleName } from '../../beatmaker/theory'
import type { SongEdit } from '../../song/edit'
import { DRUM_SETS } from '../../song/instruments'
import { MAX_BARS, MAX_SECTIONS, SECTION_KINDS, SECTION_LABELS, sectionName, type SectionKind, type LinePart, type SectionParts, type SongSpec } from '../../song/spec'
import { partLabel } from '../../stage/instruments'
import { hrefFor } from '../../lib/route'
import { DrumGrid } from '../beatmaker/DrumGrid'
import { Slider } from '../beatmaker/Slider'
import { Menu } from '../ui/Menu'
import { EvenSpread } from './EvenSpread'
import { NoteEditor } from './NoteEditor'

interface SongLanesProps {
  song: SongSpec
  section: number
  playStep: number | undefined
  /** Where playback is in this section, in 16ths from its start (for the note editor). */
  playAt?: number
  onSection: (index: number) => void
  /** Hand edits go through the same edits Fret uses. `note` groups repeated clicks into one version. */
  onEdit: (edit: SongEdit, note: string) => void
  onSong: (song: SongSpec, note: string) => void
  onAudition: (voice: DrumVoice) => void
  /** Puts a request in Fret's box, pointed at this lane and section. */
  onAsk: (text: string) => void
  onFixMix?: () => void
  mixing?: string
}

type Lane = keyof SectionParts

/**
 * The parts of the selected section as one lane per instrument: who plays (the dot), what it sounds
 * like (the chip), how loud (the fader), and the part itself (chords per bar, the drum grid).
 * Every control is an undoable step, the same as a Fret edit.
 */
export function SongLanes({ song, section: index, playStep, playAt, onSection, onEdit, onSong, onAudition, onAsk, onFixMix, mixing }: SongLanesProps) {
  const [openDrums, setOpenDrums] = useState(false)
  const [showSong, setShowSong] = useState(false)
  const [openNotes, setOpenNotes] = useState<LinePart>()
  const at = song.sections[index] ? index : 0
  const section = song.sections[at]
  const position = at + 1
  const name = sectionName(song, at)
  const lower = name.toLowerCase()
  const genre = getGenre(song.genreId)

  const toggleStep = (voice: DrumVoice, step: number) => {
    const grid = parseDrumPattern(section.drums)
    grid[voice][step] = cycleVelocity(grid[voice][step])
    onEdit({ type: 'set_drums', section: position, drums: gridToPattern(grid) }, `hand-edited the drums in ${lower}`)
  }

  // One chord per bar: the progression repeats, so show as many bars as the section has (up to 8 for the strip).
  const barCount = Math.min(section.bars, 8)
  const chordAt = (bar: number) => section.progression[bar % section.progression.length]
  const setChord = (bar: number, degree: number) => {
    const progression = Array.from({ length: Math.max(barCount, section.progression.length) }, (_, i) => chordAt(i))
    progression[bar] = degree
    onEdit({ type: 'set_progression', section: position, progression: progression.slice(0, Math.max(barCount, 1)) }, `changed the chords in ${lower}`)
  }
  const chordName = (degree: number) => chordLabel(degree, song.root, song.scale, genre.voicing).name

  const lanes: { id: Lane; label: string; sound: string; level: MixPart; soundPart: 'drums' | 'bass' | 'chords' | 'lead' }[] = [
    { id: 'chords', label: partLabel(song, 'chords'), sound: song.sounds.chords.name, level: 'chords', soundPart: 'chords' },
    { id: 'drums', label: 'Drums', sound: DRUM_SETS.find((set) => set.id === song.kit.set)?.name ?? 'Synth kit', level: 'drums', soundPart: 'drums' },
    { id: 'bass', label: 'Bass', sound: song.sounds.bass.name, level: 'bass', soundPart: 'bass' },
    { id: 'lead', label: partLabel(song, 'lead'), sound: song.sounds.lead.name, level: 'lead', soundPart: 'lead' },
  ]

  const canAdd = song.sections.length < MAX_SECTIONS
  const sectionMenu = [
    { label: '⧉ Duplicate', hint: 'Add a copy right after it', disabled: !canAdd, onClick: () => { onEdit({ type: 'add_section', kind: section.kind, copy: position, position: position + 1 }, `duplicated ${lower}`); onSection(at + 1) } },
    { label: '← Move earlier', disabled: at === 0, onClick: () => { onEdit({ type: 'move_section', section: position, to: position - 1 }, `moved ${lower}`); onSection(at - 1) } },
    { label: '→ Move later', disabled: at === song.sections.length - 1, onClick: () => { onEdit({ type: 'move_section', section: position, to: position + 1 }, `moved ${lower}`); onSection(at + 1) } },
    { label: '✕ Remove', hint: 'Undo brings it back', disabled: song.sections.length <= 1, onClick: () => { onEdit({ type: 'remove_section', section: position }, `removed ${lower}`); onSection(Math.max(0, at - 1)) } },
  ]

  return (
    <section aria-label="Parts" className="rounded-3xl border border-foreground/10 bg-surface p-4 sm:p-5" data-testid="song-lanes">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs font-black uppercase tracking-wider text-foreground/55">
          <span className="sr-only">Section</span>
          <VisualSelect art="pitch" aria-label="Section" value={at} onChange={(event) => onSection(Number(event.target.value))} className="rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm font-black normal-case tracking-normal text-foreground">
            {song.sections.map((other, other_index) => <option key={other.id} value={other_index}>{sectionName(song, other_index)}</option>)}
          </VisualSelect>
        </label>
        <label className="text-[11px] font-bold uppercase tracking-wider text-foreground/50">
          <span className="sr-only">Kind</span>
          <VisualSelect art="pitch" aria-label="What this section is" value={section.kind} onChange={(event) => onEdit({ type: 'set_section', section: position, to: event.target.value as SectionKind }, `changed what ${lower} is`)} className="rounded-full border border-foreground/10 bg-background px-2.5 py-1 text-xs normal-case tracking-normal text-foreground/80">
            {SECTION_KINDS.map((kind) => <option key={kind} value={kind}>{SECTION_LABELS[kind]}</option>)}
          </VisualSelect>
        </label>
        <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-foreground/50">
          <button type="button" aria-label="Fewer bars" disabled={section.bars <= 1} onClick={() => onEdit({ type: 'set_bars', section: position, bars: section.bars - 1 }, `changed the length of ${lower}`)} className="h-7 w-7 rounded-full bg-foreground/5 text-foreground hover:bg-foreground/10 disabled:opacity-30">−</button>
          <span className="min-w-[3.5rem] text-center normal-case tracking-normal text-foreground/80">{section.bars} bars</span>
          <button type="button" aria-label="More bars" disabled={section.bars >= MAX_BARS} onClick={() => onEdit({ type: 'set_bars', section: position, bars: section.bars + 1 }, `changed the length of ${lower}`)} className="h-7 w-7 rounded-full bg-foreground/5 text-foreground hover:bg-foreground/10 disabled:opacity-30">+</button>
        </span>
        <span role="group" aria-label="Energy" className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-foreground/50">
          Energy
          {([1, 2, 3] as const).map((level) => (
            <button key={level} type="button" aria-pressed={section.energy === level} aria-label={`Energy ${level} of 3`} onClick={() => onEdit({ type: 'set_section', section: position, level }, `set the energy of ${lower}`)} className={`h-7 w-7 rounded-full font-mono text-sm ${section.energy === level ? 'bg-primary text-background' : 'bg-foreground/5 text-foreground/70'}`}>{level}</button>
          ))}
        </span>
        <span className="ml-auto"><Menu label={<span aria-label={`More for ${lower}`}>⋯</span>} items={sectionMenu} /></span>
      </div>

      <ul className="mt-4 space-y-2">
        {lanes.map((lane) => {
          const on = section.parts[lane.id]
          return (
            <li key={lane.id} className={`rounded-2xl border p-3 transition ${on ? 'border-foreground/12 bg-background/50' : 'border-foreground/10 bg-background/25 opacity-80'}`} data-lane={lane.id}>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${lane.label} plays in ${lower}`}
                  title={on ? 'Playing here. Tap to mute in this section' : 'Muted here. Tap to bring it back'}
                  onClick={() => onEdit({ type: 'parts', section: position, part: lane.id, on: !on }, `switched parts in ${lower}`)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wider transition ${on ? 'border-primary/60 bg-primary/15 text-primary' : 'border-foreground/20 bg-surface text-foreground/55 hover:border-foreground/40 hover:text-foreground'}`}
                >
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${on ? 'bg-primary' : 'bg-foreground/35'}`} />
                  <span>{on ? 'On' : 'Muted'}</span>
                </button>
                <span className="shrink-0 text-sm font-black text-foreground sm:w-28">{lane.label}</span>
                <button
                  type="button"
                  onClick={() => onEdit({ type: 'next_sound', part: lane.soundPart }, `new ${lane.label.toLowerCase()} sound`)}
                  title="Try another sound, same notes"
                  aria-label={`${lane.label} sound: ${lane.sound}. Try another`}
                  className="max-w-[12rem] truncate rounded-full border border-foreground/15 px-2.5 py-1 text-[11px] font-bold text-foreground/70 hover:border-primary hover:text-foreground"
                >
                  {lane.sound} ↻
                </button>
                <label className="ml-auto flex items-center gap-2 text-[11px] text-foreground/50">
                  <span className="sr-only">{lane.label} volume</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={song.levels[lane.level]}
                    aria-label={`${lane.label} volume`}
                    onChange={(event) => onSong({ ...song, levels: { ...song.levels, [lane.level]: Number(event.target.value) } }, 'changed the mix')}
                    className="w-24 accent-[var(--color-primary)]"
                  />
                  <span className="w-8 font-mono text-foreground/60">{Math.round(song.levels[lane.level] * 100)}</span>
                </label>
                <button type="button" onClick={() => onAsk(`In ${lower}, make the ${lane.label.toLowerCase()} `)} className="rounded-full px-2 py-1 text-[11px] font-bold text-secondary hover:underline">Ask Fret</button>
              </div>

              {lane.id === 'chords' && (
                <div role="group" aria-label={`Chords in ${lower}`} className="mt-2 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${barCount}, minmax(0, 1fr))` }}>
                  {Array.from({ length: barCount }, (_, bar) => (
                    <VisualSelect art="pitch"
                      key={bar}
                      aria-label={`Bar ${bar + 1} chord`}
                      value={chordAt(bar)}
                      onChange={(event) => setChord(bar, Number(event.target.value))}
                      className="min-w-0 rounded-lg border border-foreground/10 bg-surface px-1 py-1.5 text-center text-sm font-black text-foreground"
                    >
                      {[1, 2, 3, 4, 5, 6, 7].map((degree) => <option key={degree} value={degree}>{chordName(degree)}</option>)}
                    </VisualSelect>
                  ))}
                  {section.bars > barCount && <p className="col-span-full text-[11px] text-foreground/45">The {barCount}-bar pattern repeats for all {section.bars} bars.</p>}
                </div>
              )}

              {lane.id === 'drums' && (
                <div className="mt-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" aria-expanded={openDrums} onClick={() => setOpenDrums((open) => !open)} className="text-[11px] font-bold text-foreground/55 hover:text-foreground">{openDrums ? '▾ Hide the grid' : '▸ Show the grid'}</button>
                    <button type="button" aria-pressed={section.fill} onClick={() => onEdit({ type: 'set_fill', section: position, on: !section.fill }, `changed the fill in ${lower}`)} className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${section.fill ? 'border-primary text-foreground' : 'border-foreground/15 text-foreground/55'}`}>Fill at the end</button>
                  </div>
                  {openDrums && (
                    <div className="mt-2 space-y-3">
                      <DrumGrid grid={parseDrumPattern(section.drums)} playStep={playStep} onToggle={toggleStep} onAudition={onAudition} />
                      <EvenSpread key={section.id} section={section} position={position} name={name} onEdit={onEdit} />
                    </div>
                  )}
                </div>
              )}

              {(lane.id === 'bass' || lane.id === 'lead') && (
                <div className="mt-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" aria-expanded={openNotes === lane.id} onClick={() => setOpenNotes((open) => (open === lane.id ? undefined : lane.id as LinePart))} className="text-xs font-bold text-foreground/75 hover:text-primary">{openNotes === lane.id ? '▾ Hide the notes' : '▸ Edit the notes'}</button>
                    <span className="text-xs text-foreground/60">
                      {section.notes?.[lane.id] ? `Written by hand (${section.notes[lane.id]!.length} notes).` : lane.id === 'bass' ? 'Follows the chords.' : 'The melody over the chords.'}
                    </span>
                  </div>
                  {openNotes === lane.id && <NoteEditor key={`${section.id}-${lane.id}`} song={song} index={at} part={lane.id} name={lower} playStep={playAt} onEdit={onEdit} />}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className="mt-4 border-t border-foreground/10 pt-3">
        <button type="button" aria-expanded={showSong} onClick={() => setShowSong((open) => !open)} className="text-xs font-black uppercase tracking-wider text-foreground/55 hover:text-foreground">
          {showSong ? '▾' : '▸'} Whole song: tempo, swing, key, mix
        </button>
        {showSong && (
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {onFixMix && (
              <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3 sm:col-span-2" data-testid="fix-mix">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-foreground">Fix my mix</p>
                    <p className="text-xs leading-5 text-foreground/55">Measures every part, sets the levels, carves out clashes like kick vs bass, and sets streaming loudness ({song.mix?.lufs !== undefined ? `now about ${song.mix.lufs} LUFS` : 'about -14 LUFS'}).</p>
                  </div>
                  <button type="button" disabled={Boolean(mixing)} onClick={onFixMix} className="btn-primary shrink-0 disabled:opacity-60">{mixing ?? (song.mix ? 'Mix it again' : '🎚️ Fix my mix')}</button>
                </div>
                {song.mix && song.mix.notes.length > 0 && (
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs leading-5 text-foreground/60">
                    {song.mix.notes.map((note) => <li key={note}>{note}</li>)}
                  </ul>
                )}
              </div>
            )}
            <Slider label="Tempo" value={song.bpm} min={60} max={240} step={1} display={`${song.bpm} BPM`} onChange={(bpm) => onSong({ ...song, bpm }, 'changed the tempo')} />
            <Slider label="Swing" value={song.swing} min={0} max={0.6} display={`${Math.round(song.swing * 100)}%`} onChange={(swing) => onSong({ ...song, swing }, 'changed the swing')} />
            <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">Key
              <VisualSelect art="pitch" className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-2 py-1.5 text-sm normal-case tracking-normal text-foreground" value={song.root} onChange={(event) => onEdit({ type: 'set_key', root: Number(event.target.value) }, 'changed the key')}>
                {NOTE_NAMES.map((note, root) => <option key={note} value={root}>{note}</option>)}
              </VisualSelect>
            </label>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">Mood
              <VisualSelect art="pitch" className="mt-1 w-full rounded-xl border border-foreground/10 bg-background px-2 py-1.5 text-sm normal-case tracking-normal text-foreground" value={song.scale} onChange={(event) => onEdit({ type: 'set_key', scale: event.target.value as ScaleName }, 'changed the mood')}>
                {(Object.keys(SCALES) as ScaleName[]).map((scale) => <option key={scale} value={scale}>{SCALE_LABELS[scale]}</option>)}
              </VisualSelect>
            </label>
            <a href={hrefFor('instruments')} className="text-xs font-bold text-secondary hover:underline sm:col-span-2">Amps, rigs, kits and saved sounds are on Instruments →</a>
          </div>
        )}
      </div>
    </section>
  )
}
