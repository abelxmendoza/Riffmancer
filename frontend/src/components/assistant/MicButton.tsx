import { useCallback, useEffect, useRef, useState } from 'react'
import { dispatchStudio, getStudioStatus, START_RECORDING_EVENT } from '../../assistant/bus'
import { addBot, addUser } from '../../assistant/fretChat'
import { guessRecording, keepRecording } from '../../assistant/recordings'
import type { Route } from '../../lib/route'
import { analyzeSong } from '../../song/listen'
import { AUDIO_PURPOSES, deliverAudio, type AudioPurpose } from '../audio/addAudioBus'

/** Fret listens to a new recording and says what it thinks it is, with one-tap jobs for it. */
async function offerRecording(audio: Blob, seconds: number, route: Route) {
  let features: ReturnType<typeof analyzeSong> | undefined
  try {
    const context = new OfflineAudioContext(1, 1, 44100)
    const buffer = await context.decodeAudioData(await audio.arrayBuffer())
    features = analyzeSong({ sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, index) => buffer.getChannelData(index)) })
  } catch { /* undecodable in this browser: offer every job */ }
  // In the Riff Lab a take is for notes and tabs: no question.
  if (route === 'riff') { deliverAudio({ purpose: 'tabs', audio, label: 'your recording' }); return }
  const guess = guessRecording(features, route)
  const title = (purpose: AudioPurpose) => AUDIO_PURPOSES.find((item) => item.id === purpose)?.title ?? purpose
  const id = addBot(`🎙️ Got ${clock(seconds)}. It sounds like ${guess.what}. What should I do with it?`, {
    actions: [
      ...guess.purposes.map((purpose, index) => ({ kind: 'audio' as const, purpose, label: index === 0 ? `${title(purpose)} (my guess)` : title(purpose) })),
      { kind: 'audioMore' as const, label: 'Something else…' },
    ],
  })
  keepRecording(id, audio, 'your recording')
}

/** Longest recording from the chat bar: a whole song played into the mic. */
export const MAX_CHAT_RECORD = 180
const MIN_CHAT_RECORD = 2

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/**
 * The red record button in Fret's composer, the one place to record: tap to record your playing,
 * your voice or a song off the radio, tap again to stop. Fret then guesses what it is and offers
 * the jobs that fit (notes and tabs, make a song like it, use it as a sound…). In the Studio it
 * starts and stops the Studio's own take, which records in time with the beat.
 */
export function MicButton({ disabled, route = 'home' }: { disabled?: boolean; route?: Route }) {
  const [studioTake, setStudioTake] = useState(false)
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
  const startRef = useRef<() => void>(() => {})
  /** The job a page's Record button asked for ("make one like a song"), so Fret doesn't ask. */
  const job = useRef<AudioPurpose | undefined>(undefined)
  useEffect(() => {
    const onStart = (event: Event) => { if (active.current) return; job.current = (event as CustomEvent<string | undefined>).detail as AudioPurpose | undefined; startRef.current() }
    window.addEventListener(START_RECORDING_EVENT, onStart)
    return () => window.removeEventListener(START_RECORDING_EVENT, onStart)
  }, [])
  useEffect(() => {
    if (seconds === undefined) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { stop(true); addBot('Recording thrown away.') } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [seconds, stop])

  const start = async () => {
    // A tap on the button itself is a plain recording; a page's Record button sets the job first.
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
      addUser(`● Recorded ${clock(entry.seconds)}`)
      const blob = new Blob(chunks, { type: media.mimeType })
      const purpose = job.current
      job.current = undefined
      if (purpose) deliverAudio({ purpose, audio: blob, label: 'your recording' })
      else void offerRecording(blob, entry.seconds, route)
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

  startRef.current = () => void start()
  if (seconds !== undefined) {
    return (
      <button type="button" onClick={() => stop()} aria-label={`Stop recording (${clock(seconds)})`} title="Tap to stop. Esc throws it away."
        className="flex h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-red-600 px-3 text-xs font-black text-white transition hover:bg-red-500">
        <span className="h-2.5 w-2.5 rounded-sm bg-white" style={{ transform: `scale(${1 + level * 0.8})` }} aria-hidden />
        {clock(seconds)}
      </button>
    )
  }
  if (route === 'studio') {
    const toggle = () => {
      const on = !(studioTake || getStudioStatus().recording)
      dispatchStudio({ type: 'record', on })
      setStudioTake(on)
      addBot(on ? '● Recording a take in the Studio, in time with the beat. Tap the red button again to stop.' : '■ Take stopped. It\'s on the timeline.')
    }
    return (
      <button type="button" onClick={toggle} disabled={disabled} aria-label={studioTake ? 'Stop the Studio take' : 'Record a take in the Studio'} aria-pressed={studioTake} title="Record a take over the beat"
        className={`grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full transition disabled:opacity-40 ${studioTake ? 'bg-red-600' : 'hover:bg-red-500/15'}`}>
        <span aria-hidden className={studioTake ? 'h-3 w-3 rounded-sm bg-white' : 'h-3.5 w-3.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.7)]'} />
      </button>
    )
  }
  return (
    <button type="button" onClick={() => { job.current = undefined; void start() }} disabled={disabled} aria-label="Record" title="Record your playing, your voice, or a song off the radio (up to 3 minutes). Fret works out what it is."
      className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full transition hover:bg-red-500/15 disabled:opacity-40">
      <span aria-hidden className="h-3.5 w-3.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.7)]" />
    </button>
  )
}
