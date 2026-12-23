import type { GuideVoiceKind } from '../../audio/guideVoice'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { AudioEngine } from '../../beatmaker/engine/AudioEngine'
import type { MixPart, SynthPart } from '../../beatmaker/engine/types'
import { DRUM_VOICES, type DrumVoice } from '../../beatmaker/genres/types'
import { validSample } from '../../song/samples'
import { sampleBytes } from '../../services/freesound'
import type { SongConductor, SongTick } from '../../song/player'
import type { SongSpec } from '../../song/spec'

export interface Position {
  sectionIndex: number
  barInSection: number
  step: number
}

/** Plays a song through the shared audio engine. Tone.js loads on the first press of play. */
export function useSongPlayer(song: SongSpec | undefined) {
  const songRef = useRef(song)
  songRef.current = song
  const engineRef = useRef<AudioEngine<SongConductor> | undefined>(undefined)
  const enginePromise = useRef<Promise<AudioEngine<SongConductor>> | undefined>(undefined)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string>()
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState<Position>()
  const [loopSection, setLoopSectionState] = useState<number>()
  const loopRef = useRef<number | undefined>(undefined)
  /** Set while the song is being recorded start to finish (for "Send to Studio"). */
  const bounceRef = useRef<{ resolve: (blob: Blob) => void; reject: (reason: unknown) => void } | undefined>(undefined)
  const [bouncing, setBouncing] = useState(false)
  /** True while recorded instruments download before the first note. */
  const [loadingSounds, setLoadingSounds] = useState(false)

  /** Waits (up to a few seconds) for recorded instruments, so a song never starts on the synth stand-ins. */
  const soundsReady = useCallback(async (engine: AudioEngine<SongConductor>) => {
    setLoadingSounds(true)
    try {
      await Promise.race([engine.loaded(), new Promise((resolve) => window.setTimeout(resolve, 8000))])
    } finally {
      setLoadingSounds(false)
    }
  }, [])

  const ensureEngine = useCallback(async () => {
    if (engineRef.current) return engineRef.current
    if (!enginePromise.current) {
      enginePromise.current = (async () => {
        const [{ AudioEngine }, { SongConductor }] = await Promise.all([import('../../beatmaker/engine/AudioEngine'), import('../../song/player')])
        const current = songRef.current
        if (!current) throw new Error('No song to play yet.')
        const conductor = new SongConductor(() => songRef.current ?? current)
        conductor.loopSection = loopRef.current
        const engine = await AudioEngine.withTicker(conductor, current.sounds, current.kit, (tick: SongTick) => {
          setPosition({ sectionIndex: tick.sectionIndex, barInSection: tick.barInSection, step: tick.step })
          // The whole song played through: stop at the end instead of looping forever.
          if (tick.wrapped && conductor.loopSection === undefined) {
            engine.stop()
            setPlaying(false)
            setPosition(undefined)
            const bounce = bounceRef.current
            if (bounce) {
              bounceRef.current = undefined
              // Let reverb and delay tails ring out before the recording stops.
              window.setTimeout(() => { void engine.stopRecording().then(bounce.resolve, bounce.reject).finally(() => setBouncing(false)) }, 1500)
            }
          }
        })
        engineRef.current = engine
        setReady(true)
        return engine
      })().catch((reason: unknown) => {
        enginePromise.current = undefined
        setError(reason instanceof Error ? reason.message : 'Audio could not start in this browser.')
        throw reason
      })
    }
    return enginePromise.current
  }, [])

  useEffect(() => () => { engineRef.current?.dispose() }, [])

  // Keep the engine in step with the song as Fret edits it.
  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !song) return
    engine.setTempo(song.bpm, song.swing)
    engine.applyKit(song.kit)
    for (const part of ['bass', 'chords', 'lead'] as SynthPart[]) engine.applyPatch(part, song.sounds[part])
    for (const [part, level] of Object.entries(song.levels)) engine.setLevel(part as MixPart, level)
    engine.setMix(song.mix)
    // Only the sound: typing lyrics changes the song but must not rebuild the instruments.
  }, [song?.bpm, song?.swing, song?.kit, song?.sounds, song?.levels, song?.mix, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  // Real recorded drum hits: download and decode each one once, and swap them in.
  const loadedSamples = useRef(new Map<DrumVoice, string>())
  const [sampleError, setSampleError] = useState<string>()
  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !song) return
    const loaded = loadedSamples.current
    for (const voice of DRUM_VOICES) {
      const url = validSample(song.samples?.[voice])?.url
      if (loaded.get(voice) === url) continue
      if (!url) { engine.setDrumSample(voice, undefined); loaded.delete(voice); continue }
      loaded.set(voice, url)
      sampleBytes(url)
        .then((bytes) => engine.decode(bytes))
        .then((buffer) => { if (loaded.get(voice) === url) engine.setDrumSample(voice, buffer) })
        .catch(() => { loaded.delete(voice); setSampleError(`Couldn't load the ${voice} sample, so the synth one plays instead.`) })
    }
  }, [song?.samples, ready]) // eslint-disable-line react-hooks/exhaustive-deps

  /** `song` is the version to play when it was made this instant (Next, a new song) and React hasn't re-rendered yet. */
  const play = useCallback(async (sectionIndex = 0, song?: SongSpec) => {
    try {
      const engine = await ensureEngine()
      const current = song ?? songRef.current
      if (!current) return
      engine.applyKit(current.kit)
      for (const part of ['bass', 'chords', 'lead'] as SynthPart[]) engine.applyPatch(part, current.sounds[part])
      await soundsReady(engine)
      engine.setTempo(current.bpm, current.swing)
      if (engine.playing) engine.stop()
      engine.conductor.startAt(sectionIndex)
      engine.play()
      setPlaying(true)
    } catch {
      // ensureEngine already reported the error.
    }
  }, [ensureEngine, soundsReady])

  const stop = useCallback(() => {
    const pending = bounceRef.current
    bounceRef.current = undefined
    const engine = engineRef.current
    if (pending && engine?.isRecording) void engine.stopRecording().catch(() => undefined)
    engine?.stop()
    setPlaying(false)
    setPosition(undefined)
    setBouncing(false)
    pending?.reject(new Error('Stopped before the end of the song.'))
  }, [])

  const setLoopSection = useCallback((index: number | undefined) => {
    setLoopSectionState(index)
    loopRef.current = index
    if (engineRef.current) engineRef.current.conductor.loopSection = index
  }, [])

  /** Plays the whole song once in real time while recording it, and returns the audio. */
  const bounce = useCallback(async (): Promise<Blob> => {
    const engine = await ensureEngine()
    const current = songRef.current
    if (!current) throw new Error('No song to record yet.')
    if (bounceRef.current) throw new Error('Already recording the song.')
    engine.stop()
    loopRef.current = undefined
    setLoopSectionState(undefined)
    engine.conductor.loopSection = undefined
    await soundsReady(engine)
    engine.setTempo(current.bpm, current.swing)
    await engine.startRecording()
    setBouncing(true)
    const done = new Promise<Blob>((resolve, reject) => { bounceRef.current = { resolve, reject } })
    engine.conductor.startAt(0)
    engine.play()
    setPlaying(true)
    return done
  }, [ensureEngine, soundsReady])

  /** Starts the engine and waits for the song's instruments without playing, e.g. before a count-in. False if the engine failed. */
  const prepare = useCallback(async (song?: SongSpec) => {
    try {
      const engine = await ensureEngine()
      const current = song ?? songRef.current
      if (!current) return false
      engine.applyKit(current.kit)
      for (const part of ['bass', 'chords', 'lead'] as SynthPart[]) engine.applyPatch(part, current.sounds[part])
      await soundsReady(engine)
      return true
    } catch {
      return false
    }
  }, [ensureEngine, soundsReady])

  const audition = useCallback(async (voice: DrumVoice) => {
    try { (await ensureEngine()).hitDrum(voice, 0.9) } catch { /* reported */ }
  }, [ensureEngine])

  /** Loops one section with a sung guide melody on top ("Hear it" on the lyric lane). */
  const playGuide = useCallback(async (sectionIndex: number, notes: { beat: number; beats: number; midi: number | null }[], beats: number, voice?: GuideVoiceKind) => {
    setLoopSection(sectionIndex)
    await play(sectionIndex)
    const engine = engineRef.current
    const current = songRef.current
    if (engine && current) engine.setGuide(notes, current.bpm, beats, voice)
  }, [play, setLoopSection])

  /** Starts the song from a section and resolves with the audio-clock time its first beat lands. */
  const playFrom = useCallback(async (sectionIndex: number) => {
    await play(sectionIndex)
    return performance.now() + 50
  }, [play])

  return { ready, loadingSounds, error: error ?? sampleError, playing, position, loopSection, bouncing, play, prepare, stop, setLoopSection, audition, bounce, playGuide, playFrom }
}
