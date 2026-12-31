import { VisualSelect } from '../ui/VisualSelect'
import { GUIDE_VOICES, loadGuideVoice, saveGuideVoice, type GuideVoiceKind } from '../../audio/guideVoice'
import { useRef, useState } from 'react'
import type { Dict } from '../../lyrics/words'
import { sectionGuide } from '../../song/lyricGuide'
import { findSyllables, mumbleToLines, wordsForPattern, type MumbleLine } from '../../song/mumble'
import { singBack, type SingBack } from '../../song/singBack'
import { lyricLines, sectionBeats } from '../../song/songLyrics'
import { sectionName, type SongSpec } from '../../song/spec'

interface Player {
  playing: boolean
  stop: () => void
  setLoopSection: (index: number | undefined) => void
  playGuide: (section: number, notes: { beat: number; beats: number; midi: number | null }[], beats: number, voice?: GuideVoiceKind) => Promise<void>
  playFrom: (section: number) => Promise<number>
}

type Mumble = { state: 'idle' } | { state: 'recording'; left: number; check: boolean } | { state: 'thinking' } | { state: 'done'; lines: MumbleLine[] } | { state: 'checked'; result: SingBack } | { state: 'error'; message: string }

/**
 * Two ways to hear lyrics against the song: "Hear it" loops the section with a sung guide melody,
 * and "Mumble it" records you singing nonsense over the section and turns the rhythm into lines.
 */
export function LyricTools({ song, section, player, dict, onChange, guiding, onGuiding }: {
  song: SongSpec
  section: number
  player: Player
  dict?: Dict
  onChange: (text: string) => void
  guiding: boolean
  onGuiding: (on: boolean) => void
}) {
  const [mumble, setMumble] = useState<Mumble>({ state: 'idle' })
  const [voice, setVoice] = useState<GuideVoiceKind>(loadGuideVoice)
  const cancel = useRef<() => void>(undefined)
  const lines = lyricLines(song.sections[section]?.lyrics)
  const written = lines.filter(Boolean).length
  const beats = sectionBeats(song, section)
  const seconds = (beats * 60) / song.bpm

  const hear = async () => {
    if (guiding) { player.stop(); player.setLoopSection(undefined); onGuiding(false); return }
    const guide = sectionGuide(song, section, dict)
    onGuiding(true)
    await player.playGuide(section, guide.notes, guide.beats, voice)
  }

  const pickVoice = (next: GuideVoiceKind) => {
    setVoice(next)
    saveGuideVoice(next)
    if (guiding) { const guide = sectionGuide(song, section, dict); void player.playGuide(section, guide.notes, guide.beats, next) }
  }

  const record = async (check = false) => {
    if (mumble.state === 'recording') { cancel.current?.(); return }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch {
      setMumble({ state: 'error', message: 'I need the mic for this. Allow it in the browser, then try again.' })
      return
    }
    const media = new MediaRecorder(stream)
    const chunks: Blob[] = []
    media.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
    let cancelled = false
    let timer = 0
    const done = new Promise<Blob>((resolve) => { media.onstop = () => resolve(new Blob(chunks, { type: media.mimeType })) })
    const finish = () => { window.clearInterval(timer); if (media.state !== 'inactive') media.stop(); stream.getTracks().forEach((track) => track.stop()); player.stop() }
    cancel.current = () => { cancelled = true; finish() }
    const recordStart = performance.now()
    media.start()
    const playStart = await player.playFrom(section)
    const offset = (playStart - recordStart) / 1000
    const end = Date.now() + seconds * 1000 + 300
    setMumble({ state: 'recording', left: Math.ceil(seconds), check })
    timer = window.setInterval(() => {
      const left = Math.ceil((end - Date.now()) / 1000)
      if (left <= 0) finish()
      else setMumble({ state: 'recording', left, check })
    }, 200)
    const blob = await done
    if (cancelled) { setMumble({ state: 'idle' }); return }
    setMumble({ state: 'thinking' })
    try {
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(await blob.arrayBuffer())
      void context.close()
      const heard = findSyllables(buffer.getChannelData(0), buffer.sampleRate)
      if (check) {
        const guide = sectionGuide(song, section, dict)
        setMumble({ state: 'checked', result: singBack({ notes: guide.notes, lineStarts: guide.lineStarts, heard, bpm: song.bpm, offset }) })
        return
      }
      const lineCount = written || Math.max(1, Math.round(song.sections[section].bars / 2))
      const result = mumbleToLines(heard, { bpm: song.bpm, beats, lines: lineCount, offset })
      if (!result.some((line) => line.stresses.length)) setMumble({ state: 'error', message: "I didn't hear any syllables. Sing \"da da DA\" a bit louder, close to the mic." })
      else setMumble({ state: 'done', lines: result })
    } catch {
      setMumble({ state: 'error', message: "Couldn't read that recording. Try again." })
    }
  }

  /** With nothing written yet, the rhythm you sang becomes the section's dummy lines to write over. */
  const useDummies = (result: MumbleLine[]) => {
    onChange(result.map((line) => line.pattern).filter(Boolean).join('\n'))
    setMumble({ state: 'idle' })
  }

  return (
    <div className="mt-4 space-y-3 border-t border-foreground/10 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void hear()} disabled={!written && !guiding} aria-pressed={guiding}
          className={`rounded-full border px-3 py-1.5 text-xs font-bold ${guiding ? 'border-secondary bg-secondary text-background' : 'border-primary/50 text-primary hover:bg-primary hover:text-background'} disabled:opacity-40`}>
          {guiding ? '■ Stop' : '▶ Hear it'}
        </button>
        <label className="flex items-center gap-1 text-[11px] font-bold text-foreground/55" title="How the guide melody sings">
          <span className="sr-only">Guide voice</span>
          <VisualSelect art="vocal" value={voice} onChange={(event) => pickVoice(event.target.value as GuideVoiceKind)} aria-label="Guide voice" className="rounded-full border border-foreground/15 bg-background px-2 py-1 text-[11px] font-bold text-foreground/75">
            {GUIDE_VOICES.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </VisualSelect>
        </label>
        <button type="button" onClick={() => void record()} disabled={mumble.state === 'thinking' || (mumble.state === 'recording' && mumble.check)}
          className={`rounded-full border px-3 py-1.5 text-xs font-bold ${mumble.state === 'recording' && !mumble.check ? 'border-red-400 bg-red-500/20 text-red-200' : 'border-secondary/60 text-secondary hover:bg-secondary hover:text-background'} disabled:opacity-40`}>
          {mumble.state === 'recording' && !mumble.check ? `● Mumbling… ${mumble.left}s (stop)` : mumble.state === 'thinking' ? 'Listening back…' : '🎙️ Mumble it'}
        </button>
        <button type="button" onClick={() => void record(true)} disabled={!written || mumble.state === 'thinking' || (mumble.state === 'recording' && !mumble.check)}
          className={`rounded-full border px-3 py-1.5 text-xs font-bold ${mumble.state === 'recording' && mumble.check ? 'border-red-400 bg-red-500/20 text-red-200' : 'border-primary/50 text-primary hover:bg-primary hover:text-background'} disabled:opacity-40`}>
          {mumble.state === 'recording' && mumble.check ? `● Singing… ${mumble.left}s (stop)` : '🎤 Sing it back'}
        </button>
        <span className="text-[11px] text-foreground/45">
          {guiding ? `Looping ${sectionName(song, section)} with a guide melody: a note for every syllable.` : 'Hear it plays this part with a guide melody. Mumble it: sing "da da DA" and get the rhythm back as lines. Sing it back: sing your words and see which ones fell off the beat.'}
        </span>
      </div>
      {mumble.state === 'error' && <p role="alert" className="text-xs text-red-200">{mumble.message}</p>}
      {mumble.state === 'checked' && (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3 text-xs" aria-label="Sing it back result" data-testid="sing-back">
          <p className="font-bold text-foreground/80">{mumble.result.summary} <span className="font-normal text-foreground/50">({Math.round(mumble.result.landed * 100)}% of words on the guide rhythm)</span></p>
          <ul className="mt-2 space-y-1.5">
            {mumble.result.lines.map((line) => (
              <li key={line.line} className="flex flex-wrap gap-x-1.5 gap-y-1 font-mono">
                {line.words.map((word, index) => (
                  <span key={index} title={word.status === 'on' ? 'On the beat' : word.status === 'missing' ? 'Not heard' : `${word.status === 'early' ? 'Early' : 'Late'} by ${Math.abs(word.off ?? 0).toFixed(2)} beats`}
                    className={`rounded px-1 ${word.status === 'on' ? 'text-primary' : word.status === 'missing' ? 'text-foreground/35 line-through' : 'bg-amber-400/15 text-amber-300'}`}>
                    {word.status === 'early' ? '«' : ''}{word.word}{word.status === 'late' ? '»' : ''}
                  </span>
                ))}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-foreground/45">Green landed, «early, late», crossed out wasn't heard. It compares you with the guide rhythm from Hear it, so a deliberate behind-the-beat feel shows as late. Use headphones so the band doesn't count as singing.</p>
          <button type="button" onClick={() => setMumble({ state: 'idle' })} className="mt-2 rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/65">Close</button>
        </div>
      )}
      {mumble.state === 'done' && (
        <div className="rounded-2xl border border-secondary/30 bg-secondary/5 p-3 text-xs" aria-label="Mumble result">
          <p className="font-bold text-foreground/80">What you sang, line by line (DA = leaned on). Words with the same shape:</p>
          <ul className="mt-2 space-y-2">
            {mumble.lines.filter((line) => line.stresses.length).map((line) => (
              <li key={line.line}>
                <span className="font-mono text-secondary">{line.pattern}</span>
                {dict && (
                  <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-foreground/65">
                    {wordsForPattern(line.stresses, dict, 4).map((slot, index) => (
                      <span key={index}><span className="font-mono text-foreground/40">{slot.shape}:</span> {slot.words.join(', ')}</span>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            {!written && <button type="button" onClick={() => useDummies(mumble.lines)} className="rounded-full bg-secondary px-3 py-1.5 font-black text-background">Add as dummy lines</button>}
            <button type="button" onClick={() => setMumble({ state: 'idle' })} className="rounded-full border border-foreground/15 px-3 py-1.5 font-bold text-foreground/65">Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
