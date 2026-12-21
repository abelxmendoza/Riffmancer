import { useCallback, useEffect, useRef, useState } from 'react'
import { addBot } from '../../assistant/fretChat'
import { listProjects } from '../../services/api'
import { FretBot } from '../assistant/FretBot'
import { handOffAudio, OPEN_ADD_AUDIO_EVENT, PURPOSE_ROUTE, type AudioPurpose } from './addAudioBus'

const MAX_RECORD = 60
const MIN_RECORD = 2

type Stage =
  | { kind: 'pick' }
  | { kind: 'recording'; seconds: number }
  | { kind: 'purpose'; audio: Blob; label: string; fileName?: string }
  | { kind: 'error'; message: string }

const PURPOSES: { id: AudioPurpose; title: string; text: string; reply: (label: string) => string }[] = [
  { id: 'like', title: '🎧 Make a song like it', text: "I'll hear its tempo, key and sound and write a brand-new song in that spirit.", reply: (label) => `🎧 Got ${label}. Writing a new song in that spirit on Create.` },
  { id: 'fx', title: '🎛️ Copy the instrument sound', text: 'Estimate the distortion, chorus, echo and room on its guitars, bass and drums, and put them on your song.', reply: (label) => `🎛️ Got ${label}. Listening to its instrument effects on Create.` },
  { id: 'sound', title: '🥁 Use it as a sound (sampler)', text: 'A drum hit goes on the drum it sounds like, a loop gets sliced into a kit, a note becomes an instrument.', reply: (label) => `🥁 Got ${label}. Putting it in the sampler on Create.` },
  { id: 'tabs', title: '🎸 Notes and tabs', text: 'Turn playing or humming into notes and tabs you can clean up, improve and build on.', reply: (label) => `🎸 Got ${label}. Working out the notes and tabs in the Riff Lab.` },
  { id: 'backing', title: '🎚️ Record over it', text: 'Put it in the Studio as the backing track, as it is, and record your vocals on top.', reply: (label) => `🎚️ Got ${label}. It's the backing track in the Studio now.` },
  { id: 'karaoke', title: '🎙️ Sing over it (karaoke)', text: 'Mute the vocals, show your lyrics karaoke-style, and record yourself over it in the Studio.', reply: (label) => `🎙️ Got ${label}. Muting its vocals in the Studio so you can sing over it.` },
  { id: 'vocal', title: '🎤 Copy the vocal sound', text: 'Estimate the reverb, echo, tone and grit on the voice and make it a preset for yours.', reply: (label) => `🎤 Got ${label}. Copying its vocal sound in the Studio.` },
  { id: 'listen', title: '▶️ Just play it', text: 'Add it to the Player and watch the visuals move to it.', reply: (label) => `▶️ Got ${label}. Playing it in the Player.` },
  { id: 'stems', title: '🎚️ Split into stems', text: 'Pull out vocals, drums, bass and the rest. Needs the Riffmancer server on your computer.', reply: (label) => `🎚️ Got ${label}. Splitting it into stems in the Player.` },
]

const PROMPT: Record<AudioPurpose, string> = {
  like: 'Upload a song you love, or play it near your mic (the radio, your phone, a speaker).',
  fx: 'Upload a song whose guitar, bass or drum sound you like, or play it near your mic.',
  sound: 'Record or upload a short sound: a drum hit, a loop to slice, or one note of an instrument (a bass note, a guitar pluck, your voice).',
  tabs: 'Upload a recording, or play your riff into the mic: guitar, bass, keys, humming, anything.',
  vocal: 'Upload a song whose vocal sound you like, or play it near your mic.',
  stems: 'Upload a finished song to split into vocals, drums, bass and the rest.',
  karaoke: 'Upload the song you want to sing over. I will mute its vocals.',
  backing: 'Upload the instrumental you want to record over.',
  listen: 'Upload a song to play with visuals.',
}

/**
 * The one way to bring audio in. Upload or record once, then pick what Fret should do with it;
 * the audio goes to the page that does that job.
 */
export function AddAudio() {
  const [open, setOpen] = useState(false)
  const [preset, setPreset] = useState<AudioPurpose>()
  const [stage, setStage] = useState<Stage>({ kind: 'pick' })
  const [stemsReady, setStemsReady] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const recorder = useRef<{ media: MediaRecorder; stream: MediaStream; timer: number; cancelled?: boolean } | undefined>(undefined)

  const stopRecording = useCallback((cancel = false) => {
    const current = recorder.current
    if (!current) return
    recorder.current = undefined
    current.cancelled = cancel
    window.clearInterval(current.timer)
    if (current.media.state !== 'inactive') current.media.stop()
    else current.stream.getTracks().forEach((track) => track.stop())
  }, [])

  const close = useCallback(() => {
    stopRecording(true)
    setOpen(false)
    setStage({ kind: 'pick' })
  }, [stopRecording])

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ purpose?: AudioPurpose; audio?: { audio: Blob; label: string; fileName?: string } }>).detail
      const purpose = detail?.purpose
      setPreset(purpose)
      // Audio attached in Fret's chat skips straight to "what should I do with it?".
      setStage(detail?.audio ? { kind: 'purpose', ...detail.audio } : { kind: 'pick' })
      setOpen(true)
      // Stem splitting needs the local server; only offer it when it answers.
      if (!purpose) listProjects().then(() => setStemsReady(true), () => setStemsReady(false))
    }
    window.addEventListener(OPEN_ADD_AUDIO_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_ADD_AUDIO_EVENT, onOpen)
  }, [])

  useEffect(() => () => stopRecording(true), [stopRecording])
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>('button')?.focus())
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const finish = useCallback((purpose: AudioPurpose, audio: Blob, label: string, fileName?: string) => {
    const choice = PURPOSES.find((item) => item.id === purpose)!
    addBot(choice.reply(label))
    handOffAudio({ purpose, audio, label, fileName })
    setOpen(false)
    setStage({ kind: 'pick' })
    if (window.location.hash !== PURPOSE_ROUTE[purpose]) window.location.hash = PURPOSE_ROUTE[purpose]
  }, [])

  const got = useCallback((audio: Blob, label: string, fileName?: string) => {
    if (preset) finish(preset, audio, label, fileName)
    else setStage({ kind: 'purpose', audio, label, fileName })
  }, [finish, preset])

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStage({ kind: 'error', message: "This browser can't record. Try Chrome, Edge, Firefox or Safari, or upload a file instead." })
      return
    }
    try {
      // The browser's voice cleanup would eat music and room sound, so it's off.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      const media = new MediaRecorder(stream)
      const chunks: Blob[] = []
      let seconds = 0
      const entry = { media, stream, timer: 0, cancelled: false }
      media.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        if (entry.cancelled) return
        if (seconds < MIN_RECORD) { setStage({ kind: 'error', message: `That was too short. Record at least ${MIN_RECORD} seconds.` }); return }
        got(new Blob(chunks, { type: media.mimeType }), 'your recording')
      }
      entry.timer = window.setInterval(() => {
        seconds += 1
        setStage({ kind: 'recording', seconds })
        if (seconds >= MAX_RECORD) stopRecording()
      }, 1000)
      recorder.current = entry
      media.start()
      setStage({ kind: 'recording', seconds: 0 })
    } catch {
      setStage({ kind: 'error', message: 'Microphone access was blocked. Allow the mic for this site, or upload a file instead.' })
    }
  }

  if (!open) return null
  const choices = PURPOSES.filter((item) => item.id !== 'stems' || stemsReady)

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="add-audio-title" className="w-full max-w-lg rounded-3xl border border-foreground/15 bg-surface p-5 shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
        <div className="flex items-start gap-3">
          <FretBot mood={stage.kind === 'recording' ? 'listening' : stage.kind === 'purpose' ? 'ready' : 'idle'} size={44} />
          <div className="min-w-0 flex-1">
            <h2 id="add-audio-title" className="font-display text-lg font-black uppercase tracking-wider text-foreground">{stage.kind === 'purpose' ? 'What should I do with it?' : 'Add audio'}</h2>
            <p className="mt-1 text-sm leading-6 text-foreground/65">
              {stage.kind === 'purpose' ? `Got ${stage.label}. Pick one, and I'll take it to the right place.` : preset ? PROMPT[preset] : 'Upload a file or record with your mic: a song you love, your guitar, your voice, any sound. Then tell me what to do with it.'}
            </p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="-mt-1 rounded-full px-2 text-2xl leading-none text-foreground/50 hover:text-foreground">×</button>
        </div>

        {stage.kind === 'error' && <p role="alert" className="alert-error mt-3">{stage.message}</p>}

        {(stage.kind === 'pick' || stage.kind === 'error') && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => fileInput.current?.click()} className="rounded-2xl bg-primary px-4 py-4 text-left text-background hover:bg-secondary">
              <span className="block text-base font-black">⬆ Upload a file</span>
              <span className="block text-xs font-semibold opacity-80">MP3, WAV, M4A, video</span>
            </button>
            <button type="button" onClick={() => void startRecording()} className="rounded-2xl border border-primary/60 px-4 py-4 text-left text-foreground hover:bg-primary/10">
              <span className="block text-base font-black">● Record</span>
              <span className="block text-xs text-foreground/60">Up to {MAX_RECORD} seconds</span>
            </button>
          </div>
        )}

        {stage.kind === 'recording' && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/5 px-4 py-3">
            <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
            <span className="font-mono text-sm text-foreground/80" role="status">Recording… {stage.seconds}s / {MAX_RECORD}s</span>
            <button type="button" onClick={() => stopRecording()} disabled={stage.seconds < MIN_RECORD} className="ml-auto rounded-full bg-red-500 px-4 py-2 text-sm font-black text-white disabled:opacity-40">■ Done</button>
          </div>
        )}

        {stage.kind === 'purpose' && (
          <div className="mt-4 grid gap-2">
            {choices.map((choice) => (
              <button key={choice.id} type="button" onClick={() => finish(choice.id, stage.audio, stage.label, stage.fileName)} className="rounded-2xl border border-foreground/15 px-4 py-3 text-left hover:border-primary hover:bg-primary/10">
                <span className="block text-sm font-black text-foreground">{choice.title}</span>
                <span className="block text-xs leading-5 text-foreground/60">{choice.text}</span>
              </button>
            ))}
            <button type="button" onClick={() => setStage({ kind: 'pick' })} className="justify-self-start rounded-full px-3 py-1.5 text-xs font-bold text-foreground/55 hover:text-foreground">← Use different audio</button>
          </div>
        )}

        <p className="mt-4 text-[11px] leading-4 text-foreground/45">Everything stays in this browser{stemsReady ? ', except stem splitting, which runs on your computer' : ''}. I never copy songs, I only learn their feel.</p>
        <input ref={fileInput} type="file" accept="audio/*,video/mp4" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) got(file, `"${file.name.replace(/\.[a-z0-9]+$/i, '')}"`, file.name) }} />
      </div>
    </div>
  )
}
