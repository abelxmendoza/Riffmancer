import { useEffect, useRef, useState } from 'react'
import { VocalGuideSynth } from '../../audio/VocalGuideSynth'
import { NOTE_NAMES, SCALE_LABELS, type ScaleName } from '../../beatmaker/theory'
import {
  applyLyricsToPhrase,
  generateVocalGuidePhrase,
  REGISTER_RANGES,
  shiftGuideNote,
  VOWEL_FORMANTS,
  type VocalGuidePhrase,
  type VocalGuideRegister,
  type VocalGuideStyle,
  type VocalGuideVowel,
} from '../../practice/vocalGuide'
import { PauseIcon, PlayIcon } from '../Icons'
import { StatusBadge } from './StatusBadge'

interface VocalGuidePanelProps {
  root?: number
  scale?: ScaleName
  bpm?: number
  soundOutTrigger?: { seq: number; style?: VocalGuideStyle; register?: VocalGuideRegister; vowel?: VocalGuideVowel }
}

const STYLES: ReadonlyArray<{ id: VocalGuideStyle; label: string }> = [
  { id: 'hook', label: 'Hook' },
  { id: 'post-punk', label: 'Post-Punk' },
  { id: 'ballad', label: 'Ballad' },
  { id: 'anthem', label: 'Anthem' },
]

export function VocalGuidePanel({
  root = 4,
  scale = 'minor',
  bpm = 120,
  soundOutTrigger,
}: VocalGuidePanelProps) {
  const [register, setRegister] = useState<VocalGuideRegister>('tenor')
  const [vowel, setVowel] = useState<VocalGuideVowel>('ooh')
  const [style, setStyle] = useState<VocalGuideStyle>('post-punk')
  const [seed, setSeed] = useState(0)
  const [lyricDraft, setLyricDraft] = useState('')
  const [playing, setPlaying] = useState(false)
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)

  const [phrase, setPhrase] = useState<VocalGuidePhrase>(() =>
    generateVocalGuidePhrase({ root, scale, register: 'tenor', style: 'post-punk', seed: 0 }),
  )

  const synthRef = useRef<VocalGuideSynth | null>(null)

  useEffect(() => {
    setPhrase(generateVocalGuidePhrase({ root, scale, register, style, seed, lyricText: lyricDraft }))
  }, [root, scale, register, style, seed])

  useEffect(() => () => {
    synthRef.current?.dispose()
    synthRef.current = null
  }, [])

  const stop = () => {
    synthRef.current?.stop()
    setPlaying(false)
    setActiveNoteId(null)
  }

  const playPhrase = (targetPhrase: VocalGuidePhrase, activeVowel: VocalGuideVowel) => {
    const synth = synthRef.current ?? new VocalGuideSynth()
    synthRef.current = synth
    setPlaying(true)
    synth.playPhrase(targetPhrase.notes, {
      bpm,
      vowel: activeVowel,
      onNoteActive: setActiveNoteId,
      onComplete: () => {
        setPlaying(false)
        setActiveNoteId(null)
      },
    })
  }

  const togglePlay = () => {
    if (playing) {
      stop()
      return
    }
    playPhrase(phrase, vowel)
  }

  useEffect(() => {
    if (!soundOutTrigger || soundOutTrigger.seq === 0) return
    const nextStyle = soundOutTrigger.style ?? style
    const nextRegister = soundOutTrigger.register ?? register
    const nextVowel = soundOutTrigger.vowel ?? vowel
    const nextSeed = seed + 1
    setStyle(nextStyle)
    setRegister(nextRegister)
    setVowel(nextVowel)
    setSeed(nextSeed)
    const generated = generateVocalGuidePhrase({
      root,
      scale,
      register: nextRegister,
      style: nextStyle,
      seed: nextSeed,
      lyricText: lyricDraft,
    })
    setPhrase(generated)
    playPhrase(generated, nextVowel)
  }, [soundOutTrigger?.seq])

  return (
    <section aria-label="Melodic vocal guide voice" className="rounded-3xl border border-foreground/10 bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.22em] text-primary">Melodic Guide Voice</p>
            <StatusBadge status="ready-locally" detail="Local browser formant vocal synth — no downloads or cloud uploads" />
          </div>
          <h2 className="mt-1 text-lg font-black text-foreground">
            Sound out a vocal melody in {NOTE_NAMES[root]} {SCALE_LABELS[scale]} · {bpm} BPM
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              stop()
              setSeed((s) => s + 1)
            }}
            className="rounded-full border border-foreground/15 px-3.5 py-2 text-xs font-bold text-foreground/80 transition hover:border-primary hover:text-primary"
          >
            New idea
          </button>
          <button
            type="button"
            onClick={togglePlay}
            aria-pressed={playing}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider transition ${
              playing
                ? 'bg-secondary text-background'
                : 'bg-primary text-background hover:bg-secondary'
            }`}
          >
            {playing ? <PauseIcon className="h-3.5 w-3.5" /> : <PlayIcon className="h-3.5 w-3.5" />}
            {playing ? 'Stop guide' : 'Sound out melody'}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">
          Voice register
          <select
            aria-label="Guide voice register"
            value={register}
            onChange={(event) => setRegister(event.target.value as VocalGuideRegister)}
            className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-1.5 text-xs normal-case tracking-normal text-foreground"
          >
            {(Object.keys(REGISTER_RANGES) as VocalGuideRegister[]).map((key) => (
              <option key={key} value={key}>{REGISTER_RANGES[key].label}</option>
            ))}
          </select>
        </label>

        <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">
          Guide vowel
          <select
            aria-label="Guide voice vowel"
            value={vowel}
            onChange={(event) => setVowel(event.target.value as VocalGuideVowel)}
            className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-1.5 text-xs normal-case tracking-normal text-foreground"
          >
            {(Object.keys(VOWEL_FORMANTS) as VocalGuideVowel[]).map((key) => (
              <option key={key} value={key}>{VOWEL_FORMANTS[key].label}</option>
            ))}
          </select>
        </label>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Contour style</p>
          <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label="Guide melody style">
            {STYLES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={style === item.id}
                onClick={() => setStyle(item.id)}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                  style === item.id
                    ? 'bg-primary text-background'
                    : 'border border-foreground/15 text-foreground/65 hover:text-foreground'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">
          Optional lyric line to map onto notes
          <input
            type="text"
            aria-label="Guide lyric words"
            value={lyricDraft}
            onChange={(event) => {
              const next = event.target.value
              setLyricDraft(next)
              setPhrase((current) => applyLyricsToPhrase(current, next))
            }}
            placeholder="e.g. midnight static in the dark hall now"
            className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-1.5 text-xs normal-case tracking-normal text-foreground placeholder:text-foreground/35"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" aria-label="Editable guide melody notes">
        {phrase.notes.map((note) => {
          const active = activeNoteId === note.id
          return (
            <div
              key={note.id}
              className={`flex flex-col items-center rounded-2xl border px-3 py-2 transition ${
                active
                  ? 'border-primary bg-primary/20 shadow-[0_0_16px_rgba(163,230,53,0.3)]'
                  : 'border-foreground/10 bg-background/60'
              }`}
            >
              <button
                type="button"
                aria-label={`Raise ${note.note} one semitone`}
                onClick={() => setPhrase((cur) => shiftGuideNote(cur, note.id, 1))}
                className="text-[10px] font-bold text-foreground/45 hover:text-primary"
              >
                ▲
              </button>
              <span className={`font-mono text-sm font-black ${active ? 'text-primary' : 'text-foreground'}`}>
                {note.note}
              </span>
              {note.lyric && (
                <span className="max-w-[72px] truncate text-[10px] font-semibold text-secondary">
                  {note.lyric}
                </span>
              )}
              <button
                type="button"
                aria-label={`Lower ${note.note} one semitone`}
                onClick={() => setPhrase((cur) => shiftGuideNote(cur, note.id, -1))}
                className="text-[10px] font-bold text-foreground/45 hover:text-primary"
              >
                ▼
              </button>
            </div>
          )
        })}
      </div>

      <p className="mt-3 text-[11px] text-foreground/45">
        Synthesizes an editable vowel formant guide voice locally so you can hear pitch intervals and contour before recording your own vocal take.
      </p>
    </section>
  )
}
