import { useCallback, useEffect, useRef, useState } from 'react'
import { listProjects } from '../../services/api'
import { FretBot } from '../assistant/FretBot'
import { startFretRecording } from '../../assistant/bus'
import { AUDIO_PURPOSES as PURPOSES, deliverAudio, OPEN_ADD_AUDIO_EVENT, type AudioPurpose } from './addAudioBus'


type Stage =
  | { kind: 'pick' }
  | { kind: 'purpose'; audio: Blob; label: string; fileName?: string }
  | { kind: 'error'; message: string }


const PROMPT: Record<AudioPurpose, string> = {
  like: 'Upload a song you love, or play it near your mic (the radio, your phone, a speaker).',
  fx: 'Upload a song whose guitar, bass or drum sound you like, or play it near your mic.',
  sound: 'Record or upload a short sound: a drum hit, a loop to slice, or one note of an instrument (a bass note, a guitar pluck, your voice).',
  beatbox: 'Beatbox a bar or two close to the mic: "b" for kick, "k" or "pf" for snare, "ts" for hats.',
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
  const close = useCallback(() => {
    setOpen(false)
    setStage({ kind: 'pick' })
  }, [])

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

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>('button')?.focus())
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const finish = useCallback((purpose: AudioPurpose, audio: Blob, label: string, fileName?: string) => {
    deliverAudio({ purpose, audio, label, fileName })
    setOpen(false)
    setStage({ kind: 'pick' })
  }, [])

  const got = useCallback((audio: Blob, label: string, fileName?: string) => {
    if (preset) finish(preset, audio, label, fileName)
    else setStage({ kind: 'purpose', audio, label, fileName })
  }, [finish, preset])

  // Recording happens on Fret's red record button; the dialog hands over the job it was opened for.
  const startRecording = () => { const purpose = preset; close(); startFretRecording(purpose) }

  if (!open) return null
  const choices = PURPOSES.filter((item) => item.id !== 'stems' || stemsReady)

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/60 p-3 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) close() }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="add-audio-title" className="w-full max-w-lg rounded-3xl border border-foreground/15 bg-surface p-5 shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
        <div className="flex items-start gap-3">
          <FretBot mood={stage.kind === 'purpose' ? 'ready' : 'idle'} size={44} />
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
            <button type="button" onClick={startRecording} className="rounded-2xl border border-primary/60 px-4 py-4 text-left text-foreground hover:bg-primary/10">
              <span className="block text-base font-black">● Record</span>
              <span className="block text-xs text-foreground/60">With Fret's recorder, up to 3 minutes</span>
            </button>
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
