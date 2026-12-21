import { useCallback, useEffect, useRef, useState } from 'react'
import { addBot, addUser } from '../../assistant/fretChat'
import { openAddAudio } from '../audio/addAudioBus'

/** Longest recording from the chat bar: a whole song played into the mic. */
export const MAX_CHAT_RECORD = 180
const MIN_CHAT_RECORD = 2

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/**
 * The record button in Fret's composer: tap to record a sound, a riff or a song off the radio,
 * tap again to stop. The clip then goes to "what should I do with it?" (make a song like it, use
 * it as a sound, notes and tabs, sing over it…).
 */
export function MicButton({ disabled }: { disabled?: boolean }) {
  const [seconds, setSeconds] = useState<number>()
  const [level, setLevel] = useState(0)
  const active = useRef<{ media: MediaRecorder; stream: MediaStream; timer: number; frame: number; context?: AudioContext; cancelled: boolean; seconds: number } | undefined>(undefined)

  const stop = useCallback((cancel = false) => {
    const current = active.current
    if (!current) return
    active.current = undefined
    current.cancelled = cancel
    window.clearInterval(current.timer)
    cancelAnimationFrame(current.frame)
    void current.context?.close().catch(() => {})
    if (current.media.state !== 'inactive') current.media.stop()
    else current.stream.getTracks().forEach((track) => track.stop())
    setSeconds(undefined)
    setLevel(0)
  }, [])

  useEffect(() => () => stop(true), [stop])
  useEffect(() => {
    if (seconds === undefined) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { stop(true); addBot('Recording thrown away.') } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [seconds, stop])

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      addBot("🎙️ This browser can't record. Try Chrome, Edge, Firefox or Safari, or attach a file with 📎.")
      return
    }
    let stream: MediaStream
    try {
      // Voice cleanup would eat instruments and room sound, so it's off.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch {
      addBot('🎙️ The microphone is blocked. Allow the mic for this site in the address bar, then tap record again.')
      return
    }
    const media = new MediaRecorder(stream)
    const chunks: Blob[] = []
    const entry = { media, stream, timer: 0, frame: 0, context: undefined as AudioContext | undefined, cancelled: false, seconds: 0 }
    media.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
    media.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      if (entry.cancelled) return
      if (entry.seconds < MIN_CHAT_RECORD) { addBot(`🎙️ That was too short. Record at least ${MIN_CHAT_RECORD} seconds.`); return }
      addUser(`🎙️ Recorded ${clock(entry.seconds)}`)
      openAddAudio(undefined, { audio: new Blob(chunks, { type: media.mimeType }), label: 'your recording' })
    }
    // A small level meter so it's clear the mic hears something.
    try {
      const context = new AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 512
      context.createMediaStreamSource(stream).connect(analyser)
      const data = new Uint8Array(analyser.fftSize)
      const tick = () => {
        analyser.getByteTimeDomainData(data)
        let peak = 0
        for (const value of data) peak = Math.max(peak, Math.abs(value - 128) / 128)
        setLevel(peak)
        entry.frame = requestAnimationFrame(tick)
      }
      entry.context = context
      entry.frame = requestAnimationFrame(tick)
    } catch { /* the meter is optional */ }
    entry.timer = window.setInterval(() => {
      entry.seconds += 1
      setSeconds(entry.seconds)
      if (entry.seconds >= MAX_CHAT_RECORD) stop()
    }, 1000)
    active.current = entry
    media.start()
    setSeconds(0)
  }

  if (seconds !== undefined) {
    return (
      <button type="button" onClick={() => stop()} aria-label={`Stop recording (${clock(seconds)})`} title="Tap to stop. Esc throws it away."
        className="flex h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-3 text-xs font-black text-white transition hover:bg-red-500">
        <span className="h-2.5 w-2.5 rounded-sm bg-white" style={{ transform: `scale(${1 + level * 0.8})` }} aria-hidden />
        {clock(seconds)}
      </button>
    )
  }
  return (
    <button type="button" onClick={() => void start()} disabled={disabled} aria-label="Record a sound or song" title="Record a sound, your playing, or a song off the radio (up to 3 minutes)"
      className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full text-lg text-foreground/60 transition hover:bg-foreground/5 hover:text-foreground disabled:opacity-40">🎙️</button>
  )
}
