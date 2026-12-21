import { useRef, useState } from 'react'
import type { Dict } from '../../lyrics/words'
import { sectionGuide } from '../../song/lyricGuide'
import { findSyllables, mumbleToLines, wordsForPattern, type MumbleLine } from '../../song/mumble'
import { lyricLines, sectionBeats } from '../../song/songLyrics'
import { sectionName, type SongSpec } from '../../song/spec'

interface Player {
  playing: boolean
  stop: () => void
  setLoopSection: (index: number | undefined) => void
  playGuide: (section: number, notes: { beat: number; beats: number; midi: number | null }[], beats: number) => Promise<void>
  playFrom: (section: number) => Promise<number>
}

type Mumble = { state: 'idle' } | { state: 'recording'; left: number } | { state: 'thinking' } | { state: 'done'; lines: MumbleLine[] } | { state: 'error'; message: string }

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
  const cancel = useRef<() => void>(undefined)
  const lines = lyricLines(song.sections[section]?.lyrics)
  const written = lines.filter(Boolean).length
  const beats = sectionBeats(song, section)
  const seconds = (beats * 60) / song.bpm

  const hear = async () => {
    if (guiding) { player.stop(); player.setLoopSection(undefined); onGuiding(false); return }
    const guide = sectionGuide(song, section, dict)
    onGuiding(true)
    await player.playGuide(section, guide.notes, guide.beats)
  }

  const record = async () => {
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
    setMumble({ state: 'recording', left: Math.ceil(seconds) })
    timer = window.setInterval(() => {
      const left = Math.ceil((end - Date.now()) / 1000)
      if (left <= 0) finish()
      else setMumble({ state: 'recording', left })
    }, 200)
    const blob = await done
    if (cancelled) { setMumble({ state: 'idle' }); return }
    setMumble({ state: 'thinking' })
    try {
      const context = new AudioContext()
      const buffer = await context.decodeAudioData(await blob.arrayBuffer())
      void context.close()
      const heard = findSyllables(buffer.getChannelData(0), buffer.sampleRate)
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
        <button type="button" onClick={() => void record()} disabled={mumble.state === 'thinking'}
          className={`rounded-full border px-3 py-1.5 text-xs font-bold ${mumble.state === 'recording' ? 'border-red-400 bg-red-500/20 text-red-200' : 'border-secondary/60 text-secondary hover:bg-secondary hover:text-background'} disabled:opacity-40`}>
          {mumble.state === 'recording' ? `● Mumbling… ${mumble.left}s (stop)` : mumble.state === 'thinking' ? 'Listening back…' : '🎙️ Mumble it'}
        </button>
        <span className="text-[11px] text-foreground/45">
          {guiding ? `Looping ${sectionName(song, section)} with a guide melody: a note for every syllable.` : 'Hear it plays this part with a guide melody. Mumble it: sing "da da DA" over the part and get the rhythm back as lines.'}
        </span>
      </div>
      {mumble.state === 'error' && <p role="alert" className="text-xs text-red-200">{mumble.message}</p>}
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
