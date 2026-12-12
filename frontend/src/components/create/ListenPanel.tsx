import { useEffect, useRef, useState } from 'react'

const MAX_RECORD = 30

type Stage = { kind: 'pick' } | { kind: 'recording'; seconds: number } | { kind: 'error'; message: string }

/**
 * "Make one like a song": upload a song or record one playing nearby (the radio, a phone, a
 * speaker). Hands the audio to Fret, which listens and writes a new song in that spirit.
 */
export function ListenPanel({ genreName, busy, onAudio, onClose }: { genreName?: string; busy: boolean; onAudio: (audio: Blob, label: string) => void; onClose: () => void }) {
  const [stage, setStage] = useState<Stage>({ kind: 'pick' })
  const fileInput = useRef<HTMLInputElement>(null)
  const recorder = useRef<{ media: MediaRecorder; stream: MediaStream; timer: number } | undefined>(undefined)

  useEffect(() => () => {
    const current = recorder.current
    if (current) { window.clearInterval(current.timer); current.stream.getTracks().forEach((track) => track.stop()) }
  }, [])

  const stopRecording = () => {
    const current = recorder.current
    if (!current) return
    recorder.current = undefined
    window.clearInterval(current.timer)
    if (current.media.state !== 'inactive') current.media.stop()
  }

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStage({ kind: 'error', message: "This browser can't record. Try Chrome, Edge, Firefox or Safari, or upload the song instead." })
      return
    }
    try {
      // The browser's voice cleanup would eat the music, so it's off.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      const media = new MediaRecorder(stream)
      const chunks: Blob[] = []
      let seconds = 0
      media.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      media.onstop = () => {
        stream.getTracks().forEach((track) => track.stop())
        if (seconds < 5) { setStage({ kind: 'error', message: 'That was too short. Record at least 5 seconds of the song.' }); return }
        setStage({ kind: 'pick' })
        onAudio(new Blob(chunks, { type: media.mimeType }), 'your recording')
      }
      const timer = window.setInterval(() => {
        seconds += 1
        setStage({ kind: 'recording', seconds })
        if (seconds >= MAX_RECORD) stopRecording()
      }, 1000)
      recorder.current = { media, stream, timer }
      media.start()
      setStage({ kind: 'recording', seconds: 0 })
    } catch {
      setStage({ kind: 'error', message: 'Microphone access was blocked. Allow the mic for this site, or upload the song instead.' })
    }
  }

  return (
    <section aria-label="Make a song like one you like" className="rounded-3xl border border-secondary/40 bg-secondary/5 p-4 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[11px] font-black uppercase tracking-[0.2em] text-secondary">🎧 Make one like a song</h2>
          <p className="mt-1 text-xs leading-5 text-foreground/65">
            Upload a song you like, or play it near your mic: the radio, your phone, a speaker. I'll listen for its tempo, key, energy and sound and write a brand-new song in that spirit{genreName ? `, as ${genreName}` : ''}. Nothing of it is copied, and nothing leaves this browser.
          </p>
        </div>
        <button type="button" onClick={() => { stopRecording(); onClose() }} aria-label="Close" className="-mt-1 rounded-full px-2 text-lg text-foreground/50 hover:text-foreground">×</button>
      </div>
      {stage.kind === 'error' && <p role="alert" className="mt-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-200">{stage.message}</p>}
      {stage.kind === 'recording' ? (
        <div className="mt-3 flex items-center gap-3">
          <span className="h-3 w-3 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
          <span className="font-mono text-xs text-foreground/75">Listening… {stage.seconds}s / {MAX_RECORD}s</span>
          <button type="button" onClick={stopRecording} className="rounded-full bg-secondary px-3 py-1.5 text-xs font-black text-background hover:brightness-110">■ Done, make it</button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="rounded-full bg-secondary px-4 py-2 text-xs font-black text-background hover:brightness-110 disabled:opacity-40">Upload a song</button>
          <button type="button" disabled={busy} onClick={() => void startRecording()} className="rounded-full border border-secondary px-4 py-2 text-xs font-black text-secondary hover:bg-secondary hover:text-background disabled:opacity-40">● Record it playing</button>
        </div>
      )}
      <input ref={fileInput} type="file" accept="audio/*,video/mp4" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) onAudio(file, `"${file.name.replace(/\.[a-z0-9]+$/i, '')}"`) }} />
    </section>
  )
}
