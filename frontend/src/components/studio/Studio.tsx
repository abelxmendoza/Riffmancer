import { studioPolish } from '../../studio/studioPolish'
import { VisualSelect } from '../ui/VisualSelect'
import { sunoIdsIn, wordsFromIds, type FoundWords } from '../../studio/findWords'
import { loadRehearsal } from '../../rehearse/store'
import { openDaws } from '../../lib/daws'
import { getCurrentGenre, setCurrentGenre } from '../../lib/currentGenre'
import { Menu } from '../ui/Menu'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { publishStudioStatus, registerStudioHandler, registerStudioView, type StudioAction, type StudioView } from '../../assistant/bus'
import { GENRES } from '../../beatmaker/genres'
import type { StudioEngine } from '../../studio/engine/StudioEngine'
import {
  activeTake, pasteClip, setClipMuted, sameSession, addHarmonyTrack, addInstrumentalTrack, addLeadTrack, armOnly, emptyLyrics, addTakes, addVocalTrack, mainVocals, applyMasterPreset, applyPreset, armedTrack, createProject, MAX_TRACKS, moveClip, newId, playableAudioId,
  audioIdsIn, clipAt, clipEnd, clipLength, projectDuration, setClipFades, splitClip, trimClip, removeClip, removeTake, removeTrack, ROLE_NAMES, setActiveTake, setGenre, setTakeTuned, setTrackTune, takesToTune, clipsKey, clipLength as lengthOf, updateChain, updateTrack, changeTake, type Clip, type Pass, type StudioProject, type Take, type Track, type VocalRole, finishFits, keepOriginal, soundOf, backToOriginal, canGoBack,
} from '../../studio/project'
import { loadUserPresets, saveUserPreset } from '../../studio/userPresets'
import { registerUpdateGuard } from '../../lib/appUpdates'
import { arrangementKey, editArrangement, type ArrangementEdit } from '../../studio/arrangement'
import { listSnapshots, loadAudio, loadProject, openSong, pruneAudio, saveAudio, saveProject, saveSources, takeInbox, type StoredAudio } from '../../studio/storage'
import { barBeat, clock, estimateLatencyMs, secondsPerBar } from '../../studio/timing'
import { UploadIcon } from '../Icons'
import { Panel, Slider, Toggle } from '../beatmaker/Slider'
import { SongBar } from './SongBar'
import { bandStems, matchLevel, mixedBand, stemFiles, stemName, swapInStems } from '../../studio/splitBand'
import { partOf } from '../../rehearse/parts'
import { FxPanel, MasterPanel } from './FxPanel'
import { Timeline } from './Timeline'
import type { ClipAction } from './ClipMenu'
import { SingAlong } from './SingAlong'
import { draftLyrics, editLyrics } from '../../studio/lyricEdit'
import { LevelMeter } from './Waveform'
import { decodeAudio } from '../../mix/run'
import { SongShelf } from '../library/SongShelf'
import { loadDraft } from '../../studio/songDraft'
import { openMixCheck, registerOpenSong, type OpenSong, type TrackSource } from '../../mix/tracks'
import { followGenre } from '../../theme/store'
import { EYEBROW, PAGE_TITLE, PlayButton } from '../ui/PlayButton'
import { registerAudioHandler, type AudioHandOff } from '../audio/addAudioBus'
import { allLines, analyzeLyrics, parseLyrics } from '../../lyrics/analyze'
import { registerLyricsHandler } from '../../lyrics/bus'
import { loadDict, syllables, type Dict } from '../../lyrics/words'
import { alignLinesToNotes } from '../../studio/singAlong'
import type { VoiceNote } from '../../studio/voiceNotes'
import { KaraokeStrip, LyricsPanel, lineTimes } from './LyricsPanel'
import { guideSong } from '../../lyrics/guide'
import { useGuideNotes } from './useGuideNotes'
import audioBufferToWav from 'audiobuffer-to-wav'
import { addBot } from '../../assistant/fretChat'
import { getGenre } from '../../beatmaker/genres'
import { analyzeVocalEffects } from '../../studio/analysis/vocalMatch'
import { mixStems, removeVocalsQuick } from '../../studio/analysis/vocalRemoval'
import { analyzeVoice, type VoiceTraits } from '../../studio/analysis/voice'
import { getVocalPreset } from '../../studio/presets'
import { linesToTime } from '../../practice/voiceTiming'
import { alignLinesToMyTakes, alignLyricsToVoice } from '../../practice/alignLyrics'
import { applyVocalTranscript, restoreVocalTranscript, type TranscriptLine } from '../../studio/vocalTranscript'
import { denoise } from '../../studio/denoise'
import { chorusRegions, applyChorus, type ChorusPreview, type ChorusRegion, type ChorusSource } from '../../studio/chorusClone'
import { balanceChoruses, chorusLevels, smoothChorusJoins } from '../../studio/chorusPolish'
import type { FxSuggestion } from '../../studio/analysis/autoFx'
import type { QualityReport } from '../../studio/analysis/sectionQuality'
import { matchSinger, voicePrint } from '../../studio/analysis/singerMatch'
import { likeSingerChain, singerWidth } from '../../studio/finish/singerSound'
import { cutClips, addPass, dropTake, dropTakeFromLine, placeLine, toggleLineShortlist, useLineShortlist, dropUnused, knownScore, lineWindows, moveTake, passesOf, pickLines, playingTake, scoreLine, takesOfLine } from '../../studio/bestLines'
import { describeFinish, type FinishAmount } from '../../studio/finish/finish'
import { runFinish } from '../../studio/finish/run'
import { findLine, lineIdeas, sameLines, setLineWords } from '../../studio/lineWords'
import { boostFor, chainFix, checkVocal, describeReport, fixesLeft, fixLabel, hearVoice, soundChange, tuneFor, type Heard, type VocalAsk, type VocalFix } from '../../studio/vocalCheck'
import { rehearse } from '../../rehearse/open'
import { findSources } from '../../studio/sources'
import { cleanTitle, signedName } from '../../studio/signature'
import { doneWithLocalSong, fetchLocalSong, onLocalSongAsked, takeAskedSong } from '../../studio/localSong'
import { createSingProject, easeCopiedChain, mixParts, sameParts, songSeconds, voiceTrack } from '../../studio/singMode'
import { readSunoFiles } from '../../studio/sunoImport'
import { readTimedLyrics } from '../../studio/lyrics'
import { notesFromVoice } from '../../studio/voiceNotes'
import { mapBeat } from '../../lyrics/guide'
import { SingSetup, type SingRequest } from './SingSetup'
import { SingStage } from './SingStage'
import { analyzeVocalTake, type VocalTakeReport } from '../../practice/vocalAnalyzer'
import { recipeToStudioChain } from '../../practice/vocalFx'
import { TakeCoachCard } from '../takes/TakeCoachCard'
import { pickPresets, presetFor } from '../../studio/presetPick'
import { serverAvailable, splitWithServer } from '../../studio/vocalSplit'
import { keyOfVoice, tuneAudio, tuneLabel, tuneSignature, type TuneAmount, type TuneSettings } from '../../studio/tune/tune'
import { trackPitch } from '../../studio/tune/pitch'

/** What Undo puts back after a recording or a choice of takes. */
const takesNow = (track: Track) => ({ trackId: track.id, clips: track.clips, passes: track.passes, picks: track.picks, lineShortlist: track.lineShortlist })

/** Tracks made by muting a song's vocals. */
const DERIVED = /\((no vocals|vocals reduced)\)$/
import type { LyricsGuideSettings } from '../../studio/project'
import { loudnessOf, shapeOf } from '../../rehearse/feel'
import { freshCopy, inKey, keyWords, songTakes } from '../../studio/songKey'
import { followStudio } from '../../studio/learnSong'
import { onSampleAsked, sampleAsked, sampleWords, takeSampleAsk } from '../../sample/sample'
import { likeSunoStems } from '../../studio/backToSuno'
import { BackToSuno } from './BackToSuno'
import { applyAutomationAsk } from '../../studio/automation'

/** Before the beat has been heard: E minor for the heavy genres, A minor otherwise, a low voice. */
const defaultGuide = (genre: string): LyricsGuideSettings => ({ root: ['post-punk', 'metal', 'punk'].includes(genre) ? 4 : 9, scale: 'minor', voice: 'low', notes: false })

type EngineModule = typeof import('../../studio/engine/StudioEngine')
type MixModule = typeof import('../../studio/engine/mixdown')

const AUDIO_TYPES = /^audio\/|\.(wav|mp3|m4a|aac|flac|ogg|oga|opus|aif|aiff|webm)$/i
const MAX_IMPORT_BYTES = 300 * 1024 * 1024

function micError(reason: unknown): string {
  const name = reason instanceof DOMException ? reason.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The microphone is blocked. Click the mic or lock icon in the address bar, allow the microphone, and try again.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No microphone found. Plug one in (or pick another input in Settings) and try again.'
  if (name === 'NotReadableError') return 'Another app is using the microphone. Close it and try again.'
  return reason instanceof Error ? reason.message : 'Recording failed.'
}

/**
 * The Studio: record vocals over an instrumental. Multitrack timeline, stacked takes, loop
 * recording, genre vocal chains, a master bus and WAV export, all in the browser.
 */
/** The song on Learn, when it is the one being sung. Sessions from before they were tied together go by name. */
async function sameSong(project: StudioProject) {
  const song = await loadRehearsal()
  const id = project.sing?.rehearsalId
  return song && (id ? song.id === id : song.title === project.name) ? song : undefined
}

type StudioPanel = 'lyrics' | 'voice' | 'master'
const STUDIO_PANELS: [StudioPanel, string][] = [['voice', '🎚️ Vocal sound'], ['lyrics', '✍️ Lyrics'], ['master', '🔊 Master']]

/** The Studio, started afresh for each song so nothing from the last one lingers. */
/**
 * Line starts for the words when the voice itself gave none (`found`, from its attacks and pauses):
 * the AI singer's notes place the lines instead. Words inside a line are left to the karaoke, which
 * spreads them over the singing by length; that followed real songs better than note counting.
 */
function lineUpWithSinger(text: string, notes: readonly VoiceNote[] | undefined, found: readonly number[] | undefined, dict?: Dict): number[] | undefined {
  if (!notes?.length || !text.trim()) return undefined
  const lines = allLines(parseLyrics(text)).map((line) => ({ text: line.text, words: line.text.split(/\s+/).filter(Boolean).map((word) => Math.max(1, syllables(word, dict))) }))
  return found?.length === lines.length ? [...found] : alignLinesToNotes(lines, notes)?.times
}

export function Studio() {
  const [song, setSong] = useState(0)
  return <StudioSession key={song} onReopen={() => setSong((count) => count + 1)} />
}

function StudioSession({ onReopen }: { onReopen: () => void }) {
  const [project, setProject] = useState<StudioProject>(() => { loadUserPresets(); return createProject() })
  const projectRef = useRef(project)
  projectRef.current = project
  const [loaded, setLoaded] = useState(false)
  /** Sing mode shows only what a singer needs; the full timeline is the same session underneath. */
  const [view, setView] = useState<'sing' | 'full'>('full')
  const lyricsViewRef = useRef<{ times: number[]; lines: string[] }>({ times: [], lines: [] })
  const viewRef = useRef(view)
  viewRef.current = view
  const [settingUp, setSettingUp] = useState(false)
  const [undoTakes, setUndoTakes] = useState<(Pick<Track, 'clips' | 'passes' | 'picks' | 'lineShortlist'> & { trackId: string; /** Set when it was a choice of takes rather than a recording. */ picked?: boolean; automation?: Track['automation']; /** Set for one of Fret's edits: the sound to put back. */ sound?: Pick<Track, 'chain' | 'tune' | 'volume' | 'presetId' | 'sectionFx'>; /** Set when the step switched the finished vocal on or off. */ finish?: Track['finish'] })[]>([])
  /** The line being sung again, so only it is replaced. */
  const onlyLine = useRef<number | undefined>(undefined)
  /** A punch from a chosen spot: records from there even if a loop was left on. */
  const punching = useRef(false)
  /** True while that punch records, so the loop stays off when the song changes mid-take. */
  const punchLive = useRef(false)
  const recordingMix = useRef<{ trackId: string; noLoop: boolean } | undefined>(undefined)
  /** Playing or recording just one line: stop here. Armed once the song is seen before it. */
  const stopAt = useRef<{ at: number; armed: boolean } | undefined>(undefined)
  const heardAudio = useRef(new Map<string, Heard>())
  /** Opens the list of lines, or the words of one line, on the sing screen. */
  const [requestedSuggestion, setRequestedSuggestion] = useState<FxSuggestion>()
  const clearRequestedSuggestion = useCallback(() => setRequestedSuggestion(undefined), [])
  const [lineAsk, setLineAsk] = useState<{ id: number; line?: number; edit?: boolean; finish?: boolean; chorus?: boolean }>()
  /** The AI singer's fader before a comparison turned it up. */
  const guideWas = useRef<{ mute: boolean; volume: number } | undefined>(undefined)
  const [micOpen, setMicOpen] = useState(false)
  const [exportedMix, setExportedMix] = useState<unknown[]>()
  const [matching, setMatching] = useState(false)
  const [matchAudio, setMatchAudio] = useState<AudioHandOff>()
  const buffers = useRef(new Map<string, AudioBuffer>())
  const [bufferVersion, setBufferVersion] = useState(0)
  const engineModule = useRef<Promise<EngineModule> | undefined>(undefined)
  const engineRef = useRef<StudioEngine | undefined>(undefined)
  const enginePromise = useRef<Promise<StudioEngine> | undefined>(undefined)
  const [audioReady, setAudioReady] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState<string>()
  useEffect(() => registerUpdateGuard(async () => {
    if (!loaded || settingUp || busy || engineRef.current?.isRecording) {
      throw new Error('Finish loading, setup, recording or processing in Studio before updating.')
    }
    if (typeof indexedDB === 'undefined') throw new Error('Browser storage is unavailable. Export your work before updating.')
    await saveProject(projectRef.current)
  }), [loaded, settingUp, busy])
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [playhead, setPlayhead] = useState(0)
  const playheadRef = useRef(0)
  playheadRef.current = playhead
  const [selectedTrackId, setSelectedTrackId] = useState<string>()
  const [selectedClip, setSelectedClip] = useState<{ trackId: string; clipId: string }>()
  const selectedClipRef = useRef(selectedClip)
  selectedClipRef.current = selectedClip
  const selectedTrackRef = useRef(selectedTrackId)
  selectedTrackRef.current = selectedTrackId
  const [arrangementUndo, setArrangementUndo] = useState<{ projectId: string; after: string; before: { id: string; clips: Track['clips']; automation: Track['automation'] }[] }[]>([])
  const [coach, setCoach] = useState<{ takeId: string; report?: VocalTakeReport; applied?: string }>()
  const [zoom, setZoom] = useState(28)
  const [timelineFocus, setTimelineFocus] = useState<{ time: number; key: number }>()
  const [levels, setLevels] = useState({ master: -Infinity, mic: -Infinity })
  const [showSettings, setShowSettings] = useState(false)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState<string>()
  const deviceIdRef = useRef<string | undefined>(undefined)
  deviceIdRef.current = deviceId
  const [addRole, setAddRole] = useState<VocalRole>('double')
  const fileInput = useRef<HTMLInputElement>(null)
  const playheadLine = useRef<HTMLDivElement>(null)
  const clockRef = useRef<HTMLSpanElement>(null)
  // How loud you hear the song. A listening setting kept on this computer, not part of the mix.
  const [listenVolume, setListenVolume] = useState(() => { try { const saved = Number(globalThis.localStorage?.getItem('riffmancer-listen-volume') ?? 0); return Number.isFinite(saved) && saved <= 6 && saved >= -60 ? saved : 0 } catch { return 0 } })
  const listenRef = useRef(listenVolume)
  listenRef.current = listenVolume
  useEffect(() => { engineRef.current?.setListenVolume(listenVolume); try { localStorage.setItem('riffmancer-listen-volume', String(listenVolume)) } catch { /* private mode */ } }, [listenVolume])

  const loadEngineModule = useCallback(() => {
    engineModule.current ??= import('../../studio/engine/StudioEngine').catch((reason) => { engineModule.current = undefined; throw reason })
    return engineModule.current
  }, [])

  const addBuffer = useCallback((audioId: string, buffer: AudioBuffer) => {
    buffers.current.set(audioId, buffer)
    engineRef.current?.addBuffer(audioId, buffer)
    setBufferVersion((value) => value + 1)
  }, [])

  // Open the saved session and decode its audio.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const saved = await loadProject().catch(() => undefined)
      if (cancelled) return
      // An empty session follows the genre you're working in on the other pages.
      const shared = getCurrentGenre()
      const base = saved ?? projectRef.current
      const fresh = base.tracks.every((track) => !track.clips.length)
      if (shared && fresh && shared !== base.genre && GENRES.some((genre) => genre.id === shared)) setProject(setGenre(base, shared))
      else if (saved) setProject(saved)
      // A song being written waits on the sing side, so a refresh in the middle comes back to it.
      if (saved?.sing || (!saved?.tracks.some((track) => track.clips.length) && loadDraft('post-punk').lyrics.trim())) setView('sing')
      setLoaded(true)
      const current = saved ?? projectRef.current
      setSelectedTrackId(armedTrack(current)?.id ?? current.tracks[0]?.id)
      const ids = audioIdsIn(current)
      if (!ids.size) return
      const module = await loadEngineModule().catch(() => undefined)
      if (!module) { if (!cancelled) setError('The audio engine could not load. Save and reload using the recovery notice.'); return }
      const { decodeStored } = module
      // The song in the key it came in is only needed when the key changes again.
      const waiting = new Set(songTakes(current).flatMap(({ plain, takeId }) => (current.tracks.some((track) => track.clips.some((clip) => clip.takes.some((take) => take.id === takeId && take.original === plain))) ? [plain] : [])))
      for (const id of ids) {
        if (waiting.has(id)) continue
        try {
          const stored = await loadAudio(id)
          if (stored && !cancelled) addBuffer(id, await decodeStored(stored))
        } catch {
          if (!cancelled) setError('Some audio in this session could not be loaded from the browser\'s storage.')
        }
      }
    })()
    return () => { cancelled = true }
  }, [addBuffer, loadEngineModule])

  // Last-chance save when the tab is hidden or closed.
  useEffect(() => {
    if (!loaded) return
    const flush = () => { void saveProject(projectRef.current).catch(() => undefined) }
    window.addEventListener('pagehide', flush)
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', onVisibility)
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', onVisibility) }
  }, [loaded])

  // Autosave (local only).
  useEffect(() => {
    if (!loaded) return
    const timer = window.setTimeout(() => { void saveProject(project).catch(() => setError('Could not save the session in this browser. Is storage full or blocked?')) }, 400)
    return () => window.clearTimeout(timer)
  }, [project, loaded])

  useEffect(() => {
    const mix = recordingMix.current
    const source = mix?.noLoop || punchLive.current ? { ...project, loop: { ...project.loop, on: false } } : project
    engineRef.current?.sync(mix ? updateTrack(source, mix.trackId, { mute: true }) : source)
  }, [project])
  useEffect(() => { followGenre(project.genre) }, [project.genre])

  const ensureEngine = useCallback(async (): Promise<StudioEngine> => {
    if (engineRef.current) return engineRef.current
    enginePromise.current ??= (async () => {
      const { StudioEngine } = await loadEngineModule()
      const engine = await StudioEngine.create(projectRef.current)
      for (const [id, buffer] of buffers.current) engine.addBuffer(id, buffer)
      engine.setListenVolume(listenRef.current)
      engineRef.current = engine
      if (projectRef.current.latencyMs === 0) {
        const raw = engine.context.rawContext as unknown as { baseLatency?: number; outputLatency?: number }
        const latencyMs = estimateLatencyMs(raw.baseLatency, raw.outputLatency)
        setProject((current) => ({ ...current, latencyMs }))
      }
      setAudioReady(true)
      return engine
    })()
    try {
      return await enginePromise.current
    } catch (reason) {
      enginePromise.current = undefined
      throw reason
    }
  }, [loadEngineModule])

  useEffect(() => () => { engineRef.current?.dispose(); engineRef.current = undefined }, [])

  // Playhead animation and meters.
  useEffect(() => {
    let frame = 0
    let lastLevels = 0
    const loop = (time: number) => {
      const engine = engineRef.current
      const seconds = engine && (engine.playing || engine.isRecording) ? engine.position : playheadRef.current
      if (playheadLine.current) {
        playheadLine.current.style.transform = `translateX(${seconds * zoom}px)`
        // While playing, the timeline turns the page when the playhead runs off it, so it stays with the song bar.
        const box = engine?.playing ? playheadLine.current.closest<HTMLElement>('[aria-label="Timeline"]') : null
        if (box) {
          const header = parseFloat(playheadLine.current.style.left) || 0, x = seconds * zoom, view = box.clientWidth - header
          if (view > 80 && (x < box.scrollLeft || x > box.scrollLeft + view - 24)) box.scrollLeft = Math.max(0, x - 40)
        }
      }
      if (clockRef.current) clockRef.current.textContent = `${clock(seconds)} · bar ${barBeat(seconds, projectRef.current.bpm, projectRef.current.beatsPerBar)}`
      const until = stopAt.current
      if (until && engine && (engine.playing || engine.isRecording)) {
        if (seconds < until.at) until.armed = true
        else if (until.armed) { stopAt.current = undefined; if (engine.isRecording) void stopRecordingRef.current(); else void stopRef.current() }
      }
      if (engine && time - lastLevels > 60) { lastLevels = time; setLevels(engine.levels()) }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [zoom])

  const update = useCallback((change: (current: StudioProject) => StudioProject) => setProject((current) => change(current)), [])
  /** Before a fix changes your sound: one undo step for it, and your sound from before any fixes kept with the song. */
  const rememberFix = useCallback((track: Track) => {
    setUndoTakes((list) => [...list, { ...takesNow(track), sound: soundOf(track) }].slice(-20))
    projectRef.current = keepOriginal(projectRef.current, track.id)
    setProject(projectRef.current)
  }, [])

  const applyArrangement = useCallback((edit: ArrangementEdit): boolean => {
    if (engineRef.current?.isRecording) { setError('Stop recording before editing the arrangement.'); return false }
    const current = projectRef.current
    const result = editArrangement(current, edit)
    if (result.error) { setError(result.error); return false }
    if (result.project === current) return false
    const before = current.tracks.map(({ id, clips, automation }) => ({ id, clips, automation }))
    const next = { ...result.project, updatedAt: Date.now() }
    setArrangementUndo((list) => [...list.filter((item) => item.projectId === current.id), { projectId: current.id, before, after: arrangementKey(next) }].slice(-20))
    projectRef.current = next
    setProject(next)
    setSelectedClip(undefined)
    setError(undefined)
    setNotice(edit.type === 'deleteBars' || edit.type === 'deleteClips' ? 'Selection removed from the arrangement. Undo arrangement to restore it.' : 'Selection moved together.')
    return true
  }, [])
  const undoArrangement = useCallback(() => {
    const current = projectRef.current, last = arrangementUndo.at(-1)
    if (!last || last.projectId !== current.id || engineRef.current?.isRecording) return
    if (arrangementKey(current) !== last.after) { setError('The arrangement changed again. Undo would overwrite newer edits.'); return }
    const before = new Map(last.before.map((track) => [track.id, track]))
    const next = { ...current, updatedAt: Date.now(), tracks: current.tracks.map((track) => {
      const prior = before.get(track.id)
      return prior ? { ...track, clips: prior.clips, automation: prior.automation } : track
    }) }
    projectRef.current = next
    setProject(next)
    setArrangementUndo((list) => list.slice(0, -1))
    setSelectedClip(undefined)
    setError(undefined)
    setNotice('Restored the previous arrangement.')
  }, [arrangementUndo])

  // ---- Transport ----
  const play = useCallback(async () => {
    try {
      const engine = await ensureEngine()
      engine.play(playheadRef.current)
      setPlaying(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Audio could not start.')
    }
  }, [ensureEngine])

  const recordStart = useRef(0)
  const freshRestart = useRef(false)
  const restarting = useRef(false)
  const previewing = useRef(false)
  const restorePreview = useCallback(() => {
    if (!previewing.current) return
    previewing.current = false
    engineRef.current?.sync(projectRef.current)
  }, [])
  const stopRecordingRef = useRef<() => Promise<void>>(async () => {})
  const endCompareRef = useRef<() => void>(() => undefined)
  const keepPassRef = useRef<(trackId: string, pass: Pass) => Promise<void>>(async () => {})

  const stop = useCallback(async () => {
    const engine = engineRef.current
    if (!engine) return
    if (engine.isRecording) { await stopRecordingRef.current(); return }
    engine.stop()
    restorePreview()
    stopAt.current = undefined
    setPlaying(false)
  }, [restorePreview])
  const stopRef = useRef(stop)
  stopRef.current = stop

  const record = useCallback(async () => {
    setError(undefined)
    const current = projectRef.current
    const track = armedTrack(current)
    if (!track) { setError('Arm a vocal track first: press its red ● button.'); return }
    try {
      const engine = await ensureEngine()
      restorePreview()
      // A line punch starts at the chosen point even if a loop was left on.
      const punch = punching.current
      punching.current = false
      punchLive.current = punch
      const loop = onlyLine.current === undefined && !punch && current.loop.on && current.loop.end > current.loop.start
      recordStart.current = loop ? current.loop.start : playheadRef.current
      recordingMix.current = onlyLine.current !== undefined || freshRestart.current ? { trackId: track.id, noLoop: onlyLine.current !== undefined } : undefined
      const source = recordingMix.current?.noLoop || punch ? { ...current, loop: { ...current.loop, on: false } } : current
      const recordingProject = recordingMix.current ? updateTrack(source, track.id, { mute: true }) : source
      await engine.record(recordingProject, playheadRef.current, deviceIdRef.current)
      setRecording(true)
      setPlaying(true)
      setMicOpen(engine.micOpen)
      setSelectedTrackId(track.id)
      if (!devices.length) void navigator.mediaDevices?.enumerateDevices?.().then((list) => setDevices(list.filter((device) => device.kind === 'audioinput'))).catch(() => undefined)
    } catch (reason) {
      onlyLine.current = undefined
      punchLive.current = false
      freshRestart.current = false
      recordingMix.current = undefined
      stopAt.current = undefined
      setError(micError(reason))
    }
  }, [devices.length, ensureEngine, restorePreview])

  stopRecordingRef.current = async () => {
    const engine = engineRef.current
    if (!engine) return
    setRecording(false)
    setPlaying(false)
    setBusy('Saving take…')
    try {
      const result = await engine.stopRecording()
      recordingMix.current = undefined
      engine.sync(projectRef.current)
      if (!result) { setNotice('That take was too short to keep.'); return }
      const track = projectRef.current.tracks.find((candidate) => candidate.id === result.trackId)
      const existing = passesOf(track).length
      const takes: Take[] = []
      for (const [index, samples] of result.passes.entries()) {
        const audioId = newId('audio')
        const stored: StoredAudio = { kind: 'pcm', sampleRate: result.sampleRate, channels: [samples] }
        await saveAudio(audioId, stored).catch(() => setError('The take is playable but could not be saved in this browser (storage full?).'))
        const buffer = engine.context.createBuffer(1, samples.length, result.sampleRate)
        buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
        addBuffer(audioId, buffer)
        takes.push({ id: newId('take'), audioId, duration: samples.length / result.sampleRate, name: `Take ${existing + index + 1}`, createdAt: Date.now() })
      }
      // Saved right away (not debounced) so a take survives an immediate reload or closed tab.
      const singing = viewRef.current === 'sing'
      if (!singing) {
        const next = addTakes(projectRef.current, result.trackId, result.start, takes)
        projectRef.current = next
        setProject(next)
        void saveProject(next).catch(() => undefined)
      } else {
        const before = projectRef.current.tracks.find((candidate) => candidate.id === result.trackId)
        if (before) setUndoTakes((list) => [...list, takesNow(before)].slice(-20))
        // From here on you want to hear yourself, so the AI singer steps back after the first take.
        const guideId = projectRef.current.sing?.guideId
        if (guideId && !before?.clips.length) projectRef.current = updateTrack(projectRef.current, guideId, { mute: true })
        const { lines } = lyricsViewRef.current
        for (const take of takes) await keepPassRef.current(result.trackId, { start: result.start, take, only: onlyLine.current, words: { ...lines } })
        window.setTimeout(() => hearTakeRef.current(takes[takes.length - 1].id), 60)
      }
      setNotice(takes.length > 1 ? `Saved ${takes.length} takes from the loop. Click the clip to pick the best one.` : `Saved ${takes[0].name}.`)
    } finally {
      onlyLine.current = undefined
      punchLive.current = false
      freshRestart.current = false
      stopAt.current = undefined
      setBusy(undefined)
    }
  }

  const toggleRecord = useCallback(() => { if (engineRef.current?.isRecording) void stopRecordingRef.current(); else { onlyLine.current = undefined; stopAt.current = undefined; void record() } }, [record])
  const togglePlay = useCallback(() => { if (engineRef.current?.playing || engineRef.current?.isRecording) void stop(); else { stopAt.current = undefined; void play() } }, [play, stop])

  const seek = useCallback((seconds: number) => {
    stopAt.current = undefined
    restorePreview()
    setPlayhead(seconds)
    playheadRef.current = seconds
    const engine = engineRef.current
    if (engine?.playing && !engine.isRecording) engine.play(seconds)
  }, [restorePreview])

  /** Save the current pass and start a clean one from the exact same point. */
  const restartRecord = useCallback(async () => {
    if (!engineRef.current?.isRecording || restarting.current) return
    restarting.current = true
    const at = recordStart.current
    const line = onlyLine.current
    const until = stopAt.current?.at
    try {
      await stopRecordingRef.current()
      seek(at)
      onlyLine.current = line
      freshRestart.current = true
      if (until !== undefined) stopAt.current = { at: until, armed: false }
      await record()
    } finally {
      restarting.current = false
    }
  }, [record, seek])

  // ---- Import ----
  const importFiles = useCallback(async (files: File[] | { name: string; blob: Blob }[]): Promise<string[]> => {
    const addedIds: string[] = []
    setError(undefined)
    const { decodeStored } = await loadEngineModule()
    for (const file of files) {
      const name = 'blob' in file ? file.name : file.name
      const blob = 'blob' in file ? file.blob : file
      if (!AUDIO_TYPES.test(blob.type) && !AUDIO_TYPES.test(name)) { setError(`"${name}" isn't an audio file. Use WAV, MP3, M4A, FLAC or OGG.`); continue }
      if (blob.size > MAX_IMPORT_BYTES) { setError(`"${name}" is over 300 MB. Export a shorter or compressed version.`); continue }
      if (projectRef.current.tracks.length >= MAX_TRACKS) { setError(`The Studio holds up to ${MAX_TRACKS} tracks.`); break }
      setBusy(`Importing ${name}…`)
      try {
        const stored: StoredAudio = { kind: 'file', name, blob }
        const buffer = await decodeStored(stored)
        const audioId = newId('audio')
        await saveAudio(audioId, stored).catch(() => setError('Imported, but the browser could not store the file for next time.'))
        addBuffer(audioId, buffer)
        const label = name.replace(/\.[^.]+$/, '') || 'Instrumental'
        const current = projectRef.current
        const added = addInstrumentalTrack(current, label, audioId, buffer.duration)
        const next = current.name === 'Untitled session' && !projectDuration(current) ? { ...added, name: label } : added
        const newTrack = next.tracks.find((track) => !current.tracks.some((old) => old.id === track.id))
        if (newTrack) addedIds.push(newTrack.id)
        projectRef.current = next
        setProject(next)
        void saveProject(next).catch(() => undefined)
        setNotice(`Imported "${label}" (${clock(buffer.duration)}). Arm a vocal track and hit Record.`)
      } catch {
        setError(`Couldn't read "${name}". It may be damaged or in a format this browser can't play. Try WAV or MP3.`)
      } finally {
        setBusy(undefined)
      }
    }
    return addedIds
  }, [addBuffer, loadEngineModule])

  /** Swaps the Sing setup's one mixed band track for a track per stem, from the stems kept with the song. */
  const splitBand = useCallback(async (added?: File[], auto?: { ready: string }) => {
    const current = projectRef.current, band = mixedBand(current)
    if (!band || engineRef.current?.isRecording) return
    setError(undefined)
    // The stems come in the song's own key; a moved song would need them moved and their originals kept.
    if (current.sing?.key) { if (!auto) setError('Put the song back in its original key first (Settings → Key), then split the band.'); return }
    setBusy('Finding the stems from Suno…')
    try {
      if (added?.length) await saveSources(current.id, added)
      const sources = stemFiles(added?.length ? added : await findSources(current))
      const { openSources } = await import('../../studio/pack')
      const stems = bandStems(await openSources(sources))
      if (!stems.length) { setBusy(undefined); if (!auto) setSplitNeedsFiles(true); return }
      if (current.tracks.length + stems.length > MAX_TRACKS) { setBusy(undefined); if (!auto) setError(`That's ${stems.length} stems, and the Studio holds ${MAX_TRACKS} tracks. Delete a track or two first.`); return }
      const files: { name: string; blob: Blob }[] = []
      for (const stem of stems) files.push({ name: `${stemName(stem.name)}.wav`, blob: await stem.read() })
      const ids = await importFiles(files)
      if (ids.length !== stems.length) return
      // Setup may have turned the mixed band down to keep it from clipping; the stems match its level.
      const bandBuffer = buffers.current.get(activeTake(band.clips[0]).audioId)
      const stemBuffers = ids.map((id) => projectRef.current.tracks.find((track) => track.id === id)?.clips[0]).map((clip) => clip && buffers.current.get(activeTake(clip).audioId)).filter((buffer): buffer is AudioBuffer => Boolean(buffer))
      const trim = bandBuffer && stemBuffers.length === ids.length ? matchLevel(bandBuffer.getChannelData(0), stemBuffers.map((buffer) => buffer.getChannelData(0))) : 0
      const next = swapInStems(projectRef.current, band.id, ids, trim)
      projectRef.current = next
      setProject(next)
      void saveProject(next).catch(() => undefined)
      setSplitNeedsFiles(false)
      setNotice(auto ? `${auto.ready} Each instrument has its own track in Full Studio.` : `Split the band into ${ids.length} stems: ${ids.map((id) => next.tracks.find((track) => track.id === id)?.name).filter(Boolean).join(', ')}. Each has its own track now.`)
    } catch {
      if (!auto) setError('Couldn’t open the stems. Add the zip Suno gave you and try again.')
    } finally {
      setBusy(undefined)
    }
  }, [importFiles])
  const splitBandRef = useRef(splitBand)
  splitBandRef.current = splitBand

  // ---- Karaoke: mute a song's vocals ----
  const muteVocals = useCallback(async (trackId?: string): Promise<boolean> => {
    const current = projectRef.current
    const target = current.tracks.find((track) => track.id === trackId) ?? current.tracks.find((track) => track.kind === 'instrumental' && track.clips.length && !DERIVED.test(track.name))
    const clip = target?.clips[0]
    const take = clip && activeTake(clip)
    const buffer = take && buffers.current.get(take.audioId)
    if (!target || !clip || !take || !buffer) { setError('Import the song first, then mute its vocals.'); return false }
    setError(undefined)
    const { decodeStored } = await loadEngineModule()
    const label = target.name.replace(/\s*\((no vocals|vocals reduced)\)$/, '')
    const addTrackFrom = async (name: string, stored: StoredAudio, muted: boolean) => {
      const decoded = await decodeStored(stored)
      const audioId = newId('audio')
      await saveAudio(audioId, stored).catch(() => undefined)
      addBuffer(audioId, decoded)
      const before = projectRef.current
      let next = addInstrumentalTrack(before, name, audioId, decoded.duration)
      const added = next.tracks.find((track) => !before.tracks.some((old) => old.id === track.id))
      if (added) next = updateTrack(moveClip(next, added.id, added.clips[0].id, clip.start), added.id, { mute: muted, volume: muted ? -8 : -3 })
      projectRef.current = next
      setProject(next)
      return added
    }
    try {
      let method: string
      let copied: string | undefined
      if (await serverAvailable()) {
        const stored = await loadAudio(take.audioId)
        const file = stored?.kind === 'file' ? new File([stored.blob], stored.name, { type: stored.blob.type }) : new File([audioBufferToWav(buffer)], `${label}.wav`, { type: 'audio/wav' })
        const stems = await splitWithServer(file, setBusy)
        setBusy('Building your karaoke track…')
        const decoded = await Promise.all((['drums', 'bass', 'other', 'vocals'] as const).map(async (name) => decodeStored({ kind: 'file', name: `${name}.audio`, blob: new Blob([stems[name]]) })))
        const asInput = (audio: AudioBuffer) => ({ sampleRate: audio.sampleRate, channels: Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index)) })
        const mixed = mixStems(decoded.slice(0, 3).map(asInput))
        await addTrackFrom(`${label} (no vocals)`, { kind: 'pcm', sampleRate: mixed.sampleRate, channels: mixed.channels }, false)
        const vocals = asInput(decoded[3])
        await addTrackFrom(`${label} vocals (original)`, { kind: 'pcm', sampleRate: vocals.sampleRate, channels: vocals.channels.map((channel) => new Float32Array(channel)) }, true)
        try {
          const match = analyzeVocalEffects(vocals)
          const preset = saveUserPreset(`${label.slice(0, 24)} singer`, match.chain, `Copied from the original vocals (an estimate): ${match.description}.`)
          copied = preset.name
          projectRef.current = { ...projectRef.current, referencePresetId: preset.id }
          setProject(projectRef.current)
        } catch { /* too little voice to copy */ }
        method = 'with Demucs on your computer'
      } else {
        setBusy('Muting the vocals in the browser…')
        await new Promise((resolve) => setTimeout(resolve, 30))
        const quick = removeVocalsQuick({ sampleRate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index)) })
        if (!quick.works) { setError('This song is mixed in mono, so the quick in-browser trick can\'t pull the vocals out. Run the Riffmancer server on your computer to use Demucs.'); return false }
        await addTrackFrom(`${label} (vocals reduced)`, { kind: 'pcm', sampleRate: buffer.sampleRate, channels: quick.channels }, false)
        method = 'with the quick in-browser trick (some vocal and reverb can remain; run the Riffmancer server on your computer for a clean Demucs split)'
      }
      const next = { ...updateTrack(projectRef.current, target.id, { mute: true }), lyrics: { ...(projectRef.current.lyrics ?? emptyLyrics()), karaoke: true } }
      projectRef.current = next
      setProject(next)
      void saveProject(next).catch(() => undefined)
      const say = `🎙️ Muted the vocals on "${label}" ${method}. The original stays muted on its own track.${copied ? ` I also copied the singer's vocal sound into a preset, "${copied}"; say "pick my presets" to use it.` : ''} Lyrics show by the record button: paste yours in the Lyrics panel, arm a track and hit record.`
      setNotice(say.replace(/^🎙️ /, ''))
      addBot(say)
      return true
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not mute the vocals.')
      return false
    } finally {
      setBusy(undefined)
    }
  }, [addBuffer, loadEngineModule])

  // ---- Fret picks presets ----
  const pickPresetsNow = useCallback(() => {
    const current = projectRef.current
    const lead = current.tracks.find((track) => track.kind === 'vocal' && track.role === 'lead' && track.clips.length) ?? current.tracks.find((track) => track.kind === 'vocal' && track.clips.length)
    const lastClip = lead?.clips[lead.clips.length - 1]
    const buffer = lastClip && buffers.current.get(activeTake(lastClip).audioId)
    let voice: VoiceTraits | undefined
    if (buffer) { try { voice = analyzeVoice({ sampleRate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index)) }) } catch { voice = undefined } }
    const referencePresetId = current.referencePresetId && getVocalPreset(current.referencePresetId).id === current.referencePresetId ? current.referencePresetId : undefined
    const plan = pickPresets(current, { voice, referencePresetId })
    let next = current
    for (const pick of plan.picks) {
      next = applyPreset(next, pick.trackId, pick.presetId)
      if (Object.keys(pick.changes).length) next = updateChain(next, pick.trackId, pick.changes)
    }
    if (plan.addDouble) {
      next = addVocalTrack(next, 'double')
      const double = next.tracks[next.tracks.length - 1]
      if (double?.role === 'double') next = applyPreset(next, double.id, presetFor(next.genre, double).id)
    }
    if (plan.masterId) next = applyMasterPreset(next, plan.masterId)
    if (voice && voice.pitch) next = { ...next, lyrics: { ...(next.lyrics ?? emptyLyrics()), guide: { ...(next.lyrics?.guide ?? defaultGuide(next.genre)), voice: voice.range } } }
    projectRef.current = next
    setProject(next)
    const heard = voice ? (voice.pitch ? `I listened to your last take: your voice sits around ${voice.pitch} Hz (${voice.range === 'low' ? 'low' : voice.range === 'mid' ? 'middle' : 'high'} range).` : 'I listened to your last take (no clear pitch, so I treated it as screamed or spoken).') : 'Record a take first and ask again, and I will tune the chains to your voice too.'
    addBot(`✨ Picked presets for ${getGenre(next.genre).name}. ${heard}`, { list: plan.summary })
    setNotice(`Fret picked presets for every vocal track${voice ? ', tuned to your voice' : ''}. Every knob stays editable.`)
  }, [])


  // Bounces sent from the Beat Maker.
  useEffect(() => {
    if (!loaded) return
    void takeInbox().then((items) => { if (items.length) void importFiles(items) }).catch(() => undefined)
  }, [loaded, importFiles])

  // ---- Export ----
  const mixModule = useRef<Promise<MixModule> | undefined>(undefined)
  // A song set up before its files were kept: ask for them once.
  const [needStems, setNeedStems] = useState(false)
  const [splitNeedsFiles, setSplitNeedsFiles] = useState(false)
  // The steps for Suno Studio, with the name of the vocal that was just saved.
  const [backToSuno, setBackToSuno] = useState<{ file?: string }>()
  const exportAudio = useCallback(async (what: 'mix' | 'stems' | 'dawPack' | 'vocal' | 'dryVocal' | 'sunoPack' | 'songFile') => {
    setError(undefined)
    try {
      // Finish a take in progress first, so it's saved and included in the export.
      if (engineRef.current?.isRecording) await stopRecordingRef.current()
      await ensureEngine()
      const engine = engineRef.current!
      engine.stop()
      setPlaying(false)
      // Listening to the AI singer in Compare mutes you, which must never reach a file.
      if (viewRef.current === 'sing') endCompareRef.current()
      const mix = await (mixModule.current ??= import('../../studio/engine/mixdown'))
      if (what === 'songFile') {
        const { songFile } = await import('../../studio/pack'), current = projectRef.current
        const blob = await songFile(current, loadAudio, await findSources(current), setBusy)
        mix.download(blob, signedName(current.name, 'song-file'))
        setNotice(`Saved ${signedName(current.name, 'song-file')}. Open it from Library on any computer.`)
        return
      }
      if (what === 'sunoPack') {
        const { openSources, sunoPack } = await import('../../studio/pack'), current = projectRef.current
        setBusy('Finding the stems from Suno…')
        const sources = await findSources(current)
        if (!sources.length) { setNeedStems(true); return }
        const key = current.sing?.key, opened = await openSources(sources)
        const entries = key ? (await import('../../studio/keyAudio')).movedEntries(opened, key) : opened
        const blob = await sunoPack(cleanTitle(current.name), entries, async (like) => (await mix.exportVocal(current, engine.buffers, false, like)).blob, setBusy, !current.sing?.sample && !key)
        mix.download(blob, signedName(current.name, 'suno-pack'))
        setNeedStems(false)
        setNotice(key ? 'Saved the zip. Your vocal is in it, with the stems moved to your key.' : 'Saved the zip. Your vocal is in it, with Suno’s own stems.')
        return
      }
      setBusy(what === 'mix' ? 'Rendering the mix…' : what === 'vocal' || what === 'dryVocal' ? 'Rendering your vocal…' : what === 'dawPack' ? 'Building DAW export pack…' : 'Rendering stems…')
      // In sing mode the AI singer is only a guide, so it never ends up in the finished song.
      const guideId = viewRef.current === 'sing' ? projectRef.current.sing?.guideId : undefined
      const parts = mixParts(projectRef.current)
      const result = what === 'mix'
        ? await mix.exportMix(guideId ? updateTrack(projectRef.current, guideId, { mute: true }) : projectRef.current, engine.buffers)
        : what === 'vocal' || what === 'dryVocal'
          ? await mix.exportVocal(projectRef.current, engine.buffers, what === 'dryVocal', what === 'vocal' && viewRef.current === 'sing' ? likeSunoStems(songSeconds(projectRef.current)) : undefined)
        : what === 'dawPack'
          ? await (await import('../../export/engine/dawPackAudio')).exportStudioDawPack(projectRef.current, engine.buffers, (done, total) => setBusy(`Building DAW export pack… ${done}/${total}`))
          : await mix.exportStems(projectRef.current, engine.buffers, (done, total) => setBusy(`Rendering stems… ${done}/${total}`))
      mix.download(result.blob, result.name)
      if (viewRef.current === 'sing' && what === 'mix') setExportedMix(parts)
      if (viewRef.current === 'sing' && what === 'vocal' && !projectRef.current.sing?.sample && !projectRef.current.sing?.key) setBackToSuno({ file: result.name })
      setNotice(`Exported ${result.name}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Export failed.')
    } finally {
      setBusy(undefined)
    }
  }, [ensureEngine])

  // ---- Track editing ----
  const selectedTrack = project.tracks.find((track) => track.id === selectedTrackId) ?? project.tracks[0]
  const onTrack = useCallback((id: string, changes: Partial<Track>) => {
    // One armed vocal track at a time, so a take always lands on the track you armed last.
    update((current) => (changes.armed ? armOnly(updateTrack(current, id, changes), id) : updateTrack(current, id, changes)))
    // Monitoring needs live audio and the mic, so start both when it's switched on.
    if (changes.monitor) {
      void (async () => {
        try {
          const engine = await ensureEngine()
          await engine.openMic(deviceIdRef.current)
          engine.sync(projectRef.current)
        } catch (reason) {
          setError(micError(reason))
        }
      })()
    }
  }, [ensureEngine, update])
  const onRemoveTrack = useCallback((id: string) => {
    const track = projectRef.current.tracks.find((candidate) => candidate.id === id)
    if (track?.clips.length && !window.confirm(`Delete "${track.name}" and its recordings?`)) return
    const next = removeTrack(projectRef.current, id)
    setProject(next)
    // Its audio stays until the next clean-up, so Undo can bring the track back.
    void saveProject(next).catch(() => undefined)
  }, [])

  const addTrack = useCallback((role: VocalRole) => {
    setProject((current) => {
      const next = addVocalTrack(current, role)
      const added = next.tracks[next.tracks.length - 1]
      if (added && added !== current.tracks[current.tracks.length - 1]) setSelectedTrackId(added.id)
      return next
    })
  }, [])

  const applyToSelected = useCallback((presetId: string) => {
    setProject((current) => {
      const target = current.tracks.find((track) => track.id === selectedTrackId && track.kind === 'vocal') ?? armedTrack(current) ?? current.tracks.find((track) => track.kind === 'vocal')
      return target ? applyPreset(current, target.id, presetId) : current
    })
  }, [selectedTrackId])

  const newSession = useCallback(() => {
    engineRef.current?.stop()
    const before = projectRef.current
    const next = createProject(before.genre)
    setProject(next)
    setSelectedTrackId(next.tracks[0].id)
    setSelectedClip(undefined)
    setPlayhead(0)
    buffers.current.clear()
    void saveProject(before).then(() => saveProject(next)).then(() => pruneAudio(next)).catch(() => undefined)
    if (projectDuration(before) > 0) setNotice(`“${before.name}” is saved in your Library.`)
  }, [])

  // ---- Sing mode ----
  const setUpSong = useCallback(async (request: SingRequest) => {
    setError(undefined)
    setBusy('Opening your files…')
    try {
      const { decodeStored } = await loadEngineModule()
      const parts = await readSunoFiles(request.files, (blob) => decodeStored({ kind: 'file', name: 'audio', blob }), (step) => setBusy(`${step}…`))
      if (!parts.band || !parts.bandBlob) throw new Error('No music in those files. Add the stems zip, or the song as WAV or MP3.')
      const inputOf = (buffer: AudioBuffer) => ({ sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, index) => buffer.getChannelData(index)) })

      setBusy('Listening for the tempo and key…')
      await new Promise((resolve) => setTimeout(resolve, 30))
      const fallback = defaultGuide(request.genre)
      const known = request.sample
      const heard = known ? undefined : (() => { try { return mapBeat(inputOf(parts.band!), { beatsPerBar: 4, genreId: request.genre }) } catch { return undefined } })()
      const bpm = Math.max(50, Math.min(240, Math.round(known?.bpm ?? heard?.bpm ?? 120)))

      setBusy('Lining up the lyrics…')
      await new Promise((resolve) => setTimeout(resolve, 30))
      const words = request.text.trim() || parts.words || ''
      const timed = readTimedLyrics(words)
      const text = timed?.text ?? words
      const dict = await loadDict().catch(() => undefined)
      const found = !timed && text && parts.lead ? alignLyricsToVoice(linesToTime(text, dict), Array.from({ length: Math.min(2, parts.lead.buffer.numberOfChannels) }, (_, i) => parts.lead!.buffer.getChannelData(i)), parts.lead.buffer.sampleRate) : undefined

      setBusy('Reading the melody…')
      await new Promise((resolve) => setTimeout(resolve, 30))
      const notes = parts.lead ? notesFromVoice(parts.lead.buffer.getChannelData(0), parts.lead.buffer.sampleRate) : undefined
      // Words without their own times follow the AI singer's notes.
      const sung = !timed && !known ? lineUpWithSinger(text, notes, found, dict) : undefined

      setBusy('Saving the song in this browser…')
      // The song that's open goes to the Library first, with its takes.
      await saveProject(projectRef.current)
      engineRef.current?.stop()
      setPlaying(false)
      buffers.current.clear()
      const keep = async (buffer: AudioBuffer, blob: Blob, name: string) => {
        const audioId = newId('audio')
        await saveAudio(audioId, { kind: 'file', name, blob }).catch(() => setError('Ready to sing, but this browser could not save the song for next time (storage full?).'))
        addBuffer(audioId, buffer)
        return { audioId, duration: buffer.duration }
      }
      let next = createSingProject({
        name: request.title || parts.name,
        genre: request.genre,
        bpm,
        guide: known ? { ...fallback, root: known.root, scale: known.scale } : heard && heard.keyConfidence !== 'low' ? { ...fallback, root: heard.root, scale: heard.scale } : fallback,
        band: await keep(parts.band, parts.bandBlob, 'band.wav'),
        lead: parts.lead && await keep(parts.lead.buffer, parts.lead.blob, parts.lead.name),
        backing: parts.backing && await keep(parts.backing.buffer, parts.backing.blob, parts.backing.name),
        text,
        times: timed?.times ?? sung ?? found ?? [],
        timesEstimated: !timed || timed.times.some((time) => time === null),
        songId: parts.songId,
        sample: Boolean(known),
        words: known && sampleWords(known),
        notes: notes?.length ? notes : undefined,
      })
      const voice = voiceTrack(next)
      if (parts.lead && voice) {
        try {
          const match = analyzeVocalEffects(inputOf(parts.lead.buffer))
          const preset = saveUserPreset(`${(request.title || parts.name).slice(0, 24)} singer`, easeCopiedChain(match, request.genre), 'Copied from the AI singer (an estimate), with the grit and reverb kept sensible.')
          next = { ...applyPreset(next, voice.id, preset.id), referencePresetId: preset.id }
        } catch { /* too little voice to copy: the genre's own preset stays */ }
      }
      next = { ...next, latencyMs: projectRef.current.latencyMs }
      projectRef.current = next
      setProject(next)
      setUndoTakes([])
      setExportedMix(undefined)
      setSelectedTrackId(voice?.id)
      setSelectedClip(undefined)
      setPlayhead(0)
      setSettingUp(false)
      setView('sing')
      followStudio(true)
      const ready = parts.singerInBand ? 'Ready, but the AI singer is still in the music. Add the stems zip from Suno to take it out.' : text ? 'Ready to sing.' : 'Almost ready. Add the words below.'
      // Every instrument gets its own track, so a band can learn each part (the Band fader in Sing still moves them all).
      void saveProject(next).then(() => saveSources(next.id, request.files.filter((file) => /\.(zip|wav|mp3|m4a|aac|flac|ogg|opus|aiff?)$/i.test(file.name)))).then(() => pruneAudio(next))
        .then(() => { if (projectRef.current.id === next.id && !parts.singerInBand) return splitBandRef.current(undefined, { ready }) }).catch(() => undefined)
      // The same stems teach the band their parts on Learn.
      if (!parts.singerInBand) void rehearse(request.files, text, next.name, { bpm, root: next.lyrics?.guide?.root, scale: next.lyrics?.guide?.scale, times: (next.lyrics?.times ?? []).map((time) => time ?? NaN) })
        .then(async (song) => { if (known) await (await import('../../sample/open')).keepSampleParts(known); return song })
        .then((song) => { if (projectRef.current.id === next.id) update((current) => ({ ...current, sing: current.sing && { ...current.sing, rehearsalId: song.id } })) }).catch(() => undefined)
      setNotice(ready)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not set up that song.')
    } finally {
      setBusy(undefined)
    }
  }, [addBuffer, loadEngineModule])

  /** Words for a song that came without them, lined up with the AI singer when there is one. */
  const addWords = useCallback(async (words: FoundWords) => {
    const timed = readTimedLyrics(words.text)
    const text = timed?.text ?? words.text
    const guide = projectRef.current.tracks.find((track) => track.id === projectRef.current.sing?.guideId)
    const leadId = guide?.clips[0] && activeTake(guide.clips[0]).audioId
    const session = projectRef.current.id
    const dict = await loadDict().catch(() => undefined)
    // A reopened session reads its audio back after it shows; without it there is nothing to line up with.
    for (let waited = 0; leadId && !buffers.current.has(leadId) && waited < 60_000; waited += 200) await new Promise((resolve) => setTimeout(resolve, 200))
    await new Promise((resolve) => setTimeout(resolve, 30))
    if (projectRef.current.id !== session) return
    const lead = leadId ? buffers.current.get(leadId) : undefined
    const found = !timed && lead ? alignLyricsToVoice(linesToTime(text, dict), Array.from({ length: Math.min(2, lead.numberOfChannels) }, (_, i) => lead.getChannelData(i)), lead.sampleRate) : undefined
    const sung = !timed ? lineUpWithSinger(text, projectRef.current.sing?.notes, found, dict) : undefined
    const times = timed?.times ?? sung ?? found ?? []
    update((current) => ({ ...current, lyrics: { ...(current.lyrics ?? emptyLyrics()), text, times }, sing: current.sing && { ...current.sing, timesEstimated: !timed || timed.times.some((time) => time === null), words: undefined, was: undefined }, tracks: current.tracks.map((track) => (track.passes ? { ...track, picks: undefined, passes: track.passes.map(({ start, take }) => ({ start, take })) } : track)) }))
    setNotice(words.from === 'Suno' ? 'Got the lyrics from Suno. Ready to sing.' : 'Ready to sing.')
    const song = await sameSong(projectRef.current)
    if (song && !song.lines.length) void rehearse(song.files, text, song.title, { ...song, times: times.map((time) => time ?? NaN) }).catch(() => undefined)
  }, [update])

  // A song saved without its words: look for them once more, from the files it came with.
  const lookedForWords = useRef(false)
  const wordless = Boolean(loaded && project.sing && !project.lyrics?.text.trim())
  useEffect(() => {
    if (!wordless || lookedForWords.current) return
    lookedForWords.current = true
    void (async () => {
      const session = projectRef.current.id
      const files = (await sameSong(projectRef.current))?.files ?? []
      const ids = [...new Set([...(projectRef.current.sing?.songId ? [projectRef.current.sing.songId] : []), ...(await sunoIdsIn(files))])]
      const words = await wordsFromIds(ids).catch(() => undefined)
      if (words && projectRef.current.id === session && !projectRef.current.lyrics?.text.trim()) await addWords(words)
    })()
  }, [wordless, addWords])

  // A copy running on your own computer can have songs waiting. The first one sets itself up; once you
  // have a song, the others wait in My songs, so opening the app never swaps the song you're on.
  const lookedForSong = useRef(false)
  const openLocalSong = useCallback(() => {
    void (async () => {
      if (sampleAsked()) return
      const only = takeAskedSong()
      if (!only && [projectRef.current, ...await listSnapshots()].some((song) => song.sing)) return
      const song = await fetchLocalSong({ only })
      if (!song) return
      setView('sing')
      await setUpSong({ files: song.files, text: song.text, title: song.title || undefined, genre: GENRES.some((genre) => genre.id === song.genre) ? song.genre : projectRef.current.genre })
      doneWithLocalSong(song.key)
    })().catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not open the song folder.'))
  }, [setUpSong])
  useEffect(() => {
    if (!loaded) return
    if (!lookedForSong.current) { lookedForSong.current = true; openLocalSong() }
    return onLocalSongAsked(openLocalSong)
  }, [loaded, openLocalSong])

  // The ready-made song. If it's here already, takes and all, it's opened rather than set up again.
  const openSample = useCallback(() => {
    if (!takeSampleAsk()) return
    void (async () => {
      await stopRef.current()
      const here = [projectRef.current, ...await listSnapshots()].find((song) => song.sing?.sample)
      if (here && here.id === projectRef.current.id) { setView('sing'); setSettingUp(false); return }
      if (here) { await openSong(here.id); followStudio(true); onReopen(); return }
      setView('sing')
      setBusy('Getting the sample song…')
      const { sampleFiles, sampleSong } = await import('../../sample/sample')
      const [sample, files] = await Promise.all([sampleSong(), sampleFiles()])
      await setUpSong({ files, text: sample.lyrics, title: sample.title, genre: sample.genre, sample })
    })().catch((reason) => { setBusy(undefined); setError(reason instanceof Error ? reason.message : 'Could not open the sample song.') })
  }, [setUpSong, onReopen])
  useEffect(() => { if (!loaded) return; const off = onSampleAsked(openSample); openSample(); return off }, [loaded, openSample])

  // The band's outline, for the song's map.
  const bandAudio = project.sing && songTakes(project).find((take) => !take.voice)?.takeId
  const shape = useMemo(() => {
    const audioId = bandAudio && project.tracks.flatMap((track) => track.clips).map(activeTake).find((take) => take.id === bandAudio)?.audioId
    const buffer = audioId ? buffers.current.get(audioId) : undefined
    return buffer ? shapeOf(loudnessOf(buffer.getChannelData(0), buffer.sampleRate), 260) : []
  }, [bandAudio, project.sing?.key, bufferVersion]) // eslint-disable-line react-hooks/exhaustive-deps -- the recording only changes with these

  // ---- The key ----
  const moveKey = useCallback(async (semitones: number) => {
    const session = projectRef.current.id
    setError(undefined)
    setBusy(semitones ? 'Moving the song to the new key…' : 'Putting the song back in its key…')
    try {
      await stopRef.current()
      const { decodeStored } = await loadEngineModule()
      const decode = (blob: Blob) => decodeStored({ kind: 'file', name: 'audio', blob })
      const made = new Map<string, string>()
      const takes = songTakes(projectRef.current)
      const plainOf = async (id: string) => {
        const here = buffers.current.get(id)
        if (here) return here
        const stored = await loadAudio(id)
        if (!stored) throw new Error('This browser no longer has the song in its own key. Set it up again from its files.')
        return decodeStored(stored)
      }
      if (!semitones) for (const { plain } of takes) addBuffer(plain, await plainOf(plain))
      else {
        const { moveBand, moveBuffer, wavOf } = await import('../../studio/keyAudio')
        const files = await findSources(projectRef.current)
        for (const [index, { plain, voice, trackId }] of takes.entries()) {
          // A drums track of its own has no key: it stays as it is.
          const name = projectRef.current.tracks.find((track) => track.id === trackId)?.name ?? ''
          if (!voice && partOf(`${name}.wav`)?.kind === 'drums') { addBuffer(plain, await plainOf(plain)); made.set(plain, plain); continue }
          const step = (fraction: number) => { if (projectRef.current.id === session) setBusy(`Moving the song to the new key… ${Math.round(((index + fraction) / takes.length) * 100)}%`) }
          step(0)
          const buffer = await plainOf(plain)
          const moved = voice ? await moveBuffer(buffer, semitones, true, step) : await moveBand(buffer, semitones, files, decode, step)
          const audioId = newId('audio')
          await saveAudio(audioId, { kind: 'file', name: 'song.wav', blob: wavOf(moved) })
          if (projectRef.current.id !== session) return
          addBuffer(audioId, moved)
          made.set(plain, audioId)
        }
      }
      if (projectRef.current.id !== session) return
      const next = inKey(projectRef.current, semitones, made)
      projectRef.current = next
      setProject(next)
      // Undo would bring back takes sung in the other key.
      setUndoTakes([])
      setExportedMix(undefined)
      // Only what plays stays in memory.
      const used = new Set(next.tracks.flatMap((track) => track.clips.flatMap((clip) => clip.takes.map((take) => take.audioId))))
      for (const { plain } of takes) if (!used.has(plain)) buffers.current.delete(plain)
      void saveProject(next).then(() => pruneAudio(next)).catch(() => undefined)
      setNotice(semitones ? `The song is now ${keyWords(semitones)}. Press Play and sing along.` : 'The song is back in its original key.')
    } catch (reason) {
      setError(reason instanceof DOMException && reason.name === 'QuotaExceededError' ? 'There’s no room left in this browser to save the song in another key. Delete a song from your Library and try again.' : reason instanceof Error ? reason.message : 'Could not change the key.')
    } finally {
      setBusy(undefined)
    }
  }, [addBuffer, loadEngineModule])
  const copyForKey = useCallback(() => {
    void (async () => {
      await stopRef.current()
      const before = projectRef.current
      setBusy('Making a copy…')
      await saveProject(before)
      const copy = freshCopy(before, (await listSnapshots()).map((song) => song.name))
      await saveSources(copy.id, await findSources(before))
      await saveProject(copy)
      followStudio(true)
      onReopen()
    })().catch((reason) => { setBusy(undefined); setError(reason instanceof Error ? reason.message : 'Could not copy the song.') })
  }, [onReopen])

  // Redo brings back what Undo last took back. Anything new (a take, a pick, a fix) clears it.
  const [redoTakes, setRedoTakes] = useState<typeof undoTakes>([])
  const takeStep = useRef(false)
  useEffect(() => { if (takeStep.current) takeStep.current = false; else setRedoTakes([]) }, [undoTakes])
  const redoTake = useCallback(() => {
    const next = redoTakes.at(-1)
    const track = next && projectRef.current.tracks.find((candidate) => candidate.id === next.trackId)
    if (!next || !track || engineRef.current?.isRecording) return
    takeStep.current = true
    setUndoTakes((list) => [...list, { ...takesNow(track), picked: next.picked, ...('automation' in next ? { automation: track.automation } : {}), ...('finish' in next ? { finish: track.finish } : {}), ...(next.sound ? { sound: { chain: track.chain, tune: track.tune, volume: track.volume, presetId: track.presetId, sectionFx: track.sectionFx } } : {}) }].slice(-20))
    setRedoTakes((list) => list.slice(0, -1))
    update((current) => updateTrack(current, next.trackId, { clips: next.clips, passes: next.passes, picks: next.picks, ...('lineShortlist' in next ? { lineShortlist: next.lineShortlist } : {}), ...('automation' in next ? { automation: next.automation } : {}), ...('finish' in next ? { finish: next.finish } : {}), ...next.sound }))
    setNotice(next.sound || next.picked ? 'Put it back the way you had it.' : 'Brought your take back.')
  }, [redoTakes, update])
  /** Your takes as you sang them, with your sound from before any fixes. One undo step, like any fix. */
  const goBackToOriginal = useCallback((): boolean => {
    const track = voiceTrack(projectRef.current)
    if (!track || !canGoBack(track) || engineRef.current?.isRecording) return false
    setUndoTakes((list) => [...list, { ...takesNow(track), sound: soundOf(track), finish: track.finish }].slice(-20))
    projectRef.current = backToOriginal(projectRef.current, track.id)
    setProject(projectRef.current)
    void saveProject(projectRef.current).catch(() => undefined)
    setNotice('Back to your original: your takes as you sang them, with the sound you had before any fixes. The finished version is still under Compare.')
    return true
  }, [])
  const undoTake = useCallback(() => {
    const last = undoTakes.at(-1)
    if (!last) return
    const track = projectRef.current.tracks.find((candidate) => candidate.id === last.trackId)
    if (track) setRedoTakes((list) => [...list, { ...takesNow(track), picked: last.picked, ...('automation' in last ? { automation: track.automation } : {}), ...('finish' in last ? { finish: track.finish } : {}), ...(last.sound ? { sound: { chain: track.chain, tune: track.tune, volume: track.volume, presetId: track.presetId, sectionFx: track.sectionFx } } : {}) }].slice(-20))
    takeStep.current = true
    update((current) => updateTrack(current, last.trackId, { clips: last.clips, passes: last.passes, picks: last.picks, ...('lineShortlist' in last ? { lineShortlist: last.lineShortlist } : {}), ...('automation' in last ? { automation: last.automation } : {}), ...('finish' in last ? { finish: last.finish } : {}), ...last.sound }))
    setUndoTakes((list) => list.slice(0, -1))
    setNotice(last.sound || last.picked ? 'Put your voice back how it was.' : 'Took back your last recording.')
  }, [undoTakes, update])

  const getPitch = useCallback(() => engineRef.current?.micPitch(), [])
  const checkMic = useCallback(async () => {
    try {
      const engine = await ensureEngine()
      await engine.openMic(deviceIdRef.current)
      setMicOpen(engine.micOpen)
    } catch (reason) {
      setError(micError(reason))
    }
  }, [ensureEngine])

  // Fret's bar would sit on top of the record button, so it steps aside while you sing.

  // ---- Pitch correction ----
  const [tuning, setTuning] = useState(false)
  const tuningRef = useRef(false)
  /** Tunes every take that doesn't have a copy for its track's current settings yet (new takes too). */
  const tunePending = useCallback(async () => {
    if (tuningRef.current) return
    tuningRef.current = true
    setTuning(true)
    try {
      for (;;) {
        const current = projectRef.current
        const job = current.tracks.flatMap((track) => takesToTune(track).map((take) => ({ track, take }))).find(({ take }) => buffers.current.has(take.audioId))
        if (!job || !job.track.tune) break
        const settings = job.track.tune
        const buffer = buffers.current.get(job.take.audioId)!
        setBusy(`Tuning ${job.take.name} on ${job.track.name}…`)
        // Let the busy message paint before the work starts.
        await new Promise((resolve) => setTimeout(resolve, 30))
        const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, index) => buffer.getChannelData(index))
        const result = tuneAudio(channels, buffer.sampleRate, settings)
        const audioId = newId('audio')
        await saveAudio(audioId, { kind: 'pcm', sampleRate: buffer.sampleRate, channels: result.channels }).catch(() => undefined)
        const tuned = new AudioBuffer({ length: result.channels[0].length, numberOfChannels: result.channels.length, sampleRate: buffer.sampleRate })
        result.channels.forEach((channel, index) => tuned.copyToChannel(channel as Float32Array<ArrayBuffer>, index))
        addBuffer(audioId, tuned)
        // The settings may have changed while tuning: only keep it if they still match.
        const latest = projectRef.current.tracks.find((track) => track.id === job.track.id)
        if (latest?.tune && tuneSignature(latest.tune) === tuneSignature(settings)) {
          const next = setTakeTuned(projectRef.current, job.take.id, { audioId, signature: tuneSignature(settings) })
          projectRef.current = next
          setProject(next)
          setNotice(`Tuned ${job.take.name}: about ${result.centsBefore} cents off the notes before, ${result.centsAfter} after.`)
        }
      }
    } finally {
      tuningRef.current = false
      setTuning(false)
      setBusy(undefined)
    }
  }, [addBuffer])
  useEffect(() => {
    if (!loaded || tuningRef.current) return
    if (project.tracks.some((track) => takesToTune(track).some((take) => buffers.current.has(take.audioId)))) void tunePending()
  }, [project, bufferVersion, loaded, tunePending])

  /** Picks the key (the song's, else the singer's) and turns tuning on, changes it, or turns it off. */
  const setTune = useCallback((trackId: string | undefined, amount: TuneAmount | undefined): string => {
    const current = projectRef.current
    const track = current.tracks.find((candidate) => candidate.id === trackId && candidate.kind === 'vocal') ?? current.tracks.find((candidate) => candidate.kind === 'vocal' && candidate.clips.length) ?? current.tracks.find((candidate) => candidate.kind === 'vocal')
    if (!track) return 'Add a vocal track first.'
    if (!amount) {
      update((project) => setTrackTune(project, track.id, undefined))
      return `Pitch correction is off on ${track.name}. Your original takes play again.`
    }
    let settings: TuneSettings = { amount, root: track.tune?.root, scale: track.tune?.scale }
    if (settings.root === undefined) {
      const guide = current.lyrics?.guide
      if (guide) settings = { amount, root: guide.root, scale: guide.scale }
      else {
        const take = track.clips.map((clip) => activeTake(clip)).find((candidate) => buffers.current.has(candidate.audioId))
        const buffer = take && buffers.current.get(take.audioId)
        const key = buffer ? keyOfVoice(trackPitch(buffer.getChannelData(0), buffer.sampleRate)) : undefined
        if (key) settings = { amount, ...key }
      }
    }
    update((project) => setTrackTune(project, track.id, settings))
    setSelectedTrackId(track.id)
    return `${tuneLabel(settings)} on ${track.name}.${track.clips.length ? '' : ' Record a take and it gets tuned as soon as you stop.'} Your original takes are kept.`
  }, [update])

  // ---- Editing clips (split for comping, trims, fades) ----
  /** The clip to edit: the selected one, else the one under the playhead (selected track first). */
  /** Where the playhead is, live while playing. */
  const playheadNow = () => { const engine = engineRef.current; return engine && (engine.playing || engine.isRecording) ? engine.position : playheadRef.current }
  const editTarget = useCallback(() => {
    const current = projectRef.current
    const at = playheadNow()
    if (selectedClip) {
      const track = current.tracks.find((candidate) => candidate.id === selectedClip.trackId)
      const clip = track?.clips.find((candidate) => candidate.id === selectedClip.clipId)
      if (track && clip) return { track, clip }
    }
    const ordered = [...current.tracks.filter((track) => track.id === selectedTrackId), ...current.tracks.filter((track) => track.kind === 'vocal'), ...current.tracks]
    for (const track of ordered) { const clip = clipAt(track, at); if (clip) return { track, clip } }
    const vocal = current.tracks.find((track) => track.kind === 'vocal' && track.clips.length)
    return vocal ? { track: vocal, clip: vocal.clips[vocal.clips.length - 1] } : undefined
  }, [selectedClip, selectedTrackId])

  // ---- Copy and paste clips (right-click menu, Cmd/Ctrl+C and V) ----
  const [copied, setCopied] = useState<{ clip: Clip; label: string }>()
  const copyClip = useCallback((trackId: string, clipId: string) => {
    const track = projectRef.current.tracks.find((candidate) => candidate.id === trackId)
    const clip = track?.clips.find((candidate) => candidate.id === clipId)
    if (!track || !clip) return
    const label = `${activeTake(clip).name} (${clock(clipLength(clip))})`
    setCopied({ clip: structuredClone(clip), label })
    setNotice(`Copied ${label} from ${track.name}. Right-click any track and pick Paste here.`)
  }, [])
  const pasteAt = useCallback((trackId: string, at: number) => {
    if (!copied || engineRef.current?.isRecording) return
    const result = pasteClip(projectRef.current, trackId, copied.clip, at)
    if (!result.clipId) return
    projectRef.current = result.project
    setProject(result.project)
    setSelectedTrackId(trackId)
    setSelectedClip({ trackId, clipId: result.clipId })
    setNotice(`Pasted ${copied.label} on ${result.project.tracks.find((track) => track.id === trackId)?.name ?? 'the track'} at ${clock(at)}.`)
  }, [copied])

  /** The right-click menu on a clip in the Full Studio. */
  const onClipAction = (trackId: string, clipId: string, action: ClipAction) => {
    const clip = projectRef.current.tracks.find((track) => track.id === trackId)?.clips.find((candidate) => candidate.id === clipId)
    // A take is being recorded: playing, splitting or deleting now would break it.
    if (!clip || engineRef.current?.isRecording) return
    switch (action.type) {
      case 'useTake': update((current) => setActiveTake(current, trackId, clipId, action.takeId)); break
      case 'play': seek(action.at); void play(); break
      case 'split': update((current) => splitClip(current, trackId, clipId, action.at)); break
      case 'fadeIn': update((current) => setClipFades(current, trackId, clipId, { fadeIn: Math.min(1, clipLength(clip) / 2) })); break
      case 'fadeOut': update((current) => setClipFades(current, trackId, clipId, { fadeOut: Math.min(1, clipLength(clip) / 2) })); break
      case 'noFades': update((current) => setClipFades(current, trackId, clipId, { fadeIn: 0, fadeOut: 0 })); break
      case 'deleteTake': update((current) => removeTake(current, trackId, clipId, action.takeId)); break
      case 'copy': copyClip(trackId, clipId); break
      case 'mute': case 'unmute': update((current) => setClipMuted(current, trackId, clipId, action.type === 'mute')); break
      case 'paste': pasteAt(trackId, action.at); break
      case 'deleteClip': update((current) => removeClip(current, trackId, clipId)); setSelectedClip(undefined); break
      case 'redo': {
        // Arm this clip's track (only it), then punch in.
        const current = projectRef.current
        const next = { ...current, tracks: current.tracks.map((track) => (track.kind === 'vocal' ? { ...track, armed: track.id === trackId } : track)) }
        projectRef.current = next
        setProject(next)
        recordRange(action.from, action.to)
        break
      }
    }
  }

  const editClip = useCallback((action: Extract<StudioAction, { type: 'edit' }>): string => {
    const target = editTarget()
    if (!target) return 'Record or import something first, then I can edit it.'
    const { track, clip } = target
    const at = playheadNow()
    const inside = at > clip.start + 0.05 && at < clipEnd(clip) - 0.05
    switch (action.op) {
      case 'split': {
        if (!inside) return `Move the playhead inside the ${track.name} clip (${clock(clip.start)} to ${clock(clipEnd(clip))}), then split.`
        update((current) => splitClip(current, track.id, clip.id, at))
        return `Split ${track.name} at ${clock(at)}. Click each part and pick its ★ take to comp the best bits together.`
      }
      case 'trimStart':
      case 'trimEnd': {
        if (!inside) return `Move the playhead inside the ${track.name} clip first, then trim.`
        update((current) => trimClip(current, track.id, clip.id, action.op === 'trimStart' ? { start: at } : { end: at }))
        return action.op === 'trimStart' ? `Trimmed ${track.name} to start at ${clock(at)}.` : `Trimmed ${track.name} to end at ${clock(at)}.`
      }
      case 'fadeIn':
      case 'fadeOut': {
        const seconds = Math.min(clipLength(clip), action.seconds ?? 1)
        update((current) => setClipFades(current, track.id, clip.id, action.op === 'fadeIn' ? { fadeIn: seconds } : { fadeOut: seconds }))
        return `${action.op === 'fadeIn' ? 'Faded in' : 'Faded out'} ${track.name} over ${seconds.toFixed(1)} s.`
      }
    }
  }, [editTarget, update])

  // ---- Fret ----
  // ---- Fret's ears: sing mode ----
  const [handed, setHanded] = useState<File[]>()
  /** What was heard in a stored recording. Listening is slow, so each one is heard once. */
  const hearAudio = useCallback((audioId: string): Heard | undefined => {
    const known = heardAudio.current.get(audioId)
    const buffer = known ? undefined : buffers.current.get(audioId)
    if (known || !buffer) return known
    const heard = hearVoice(buffer.getChannelData(0), buffer.sampleRate)
    heardAudio.current.set(audioId, heard)
    return heard
  }, [])
  /** The song as lines with their own stretch of time. */
  const songLines = useCallback(() => {
    const { times, lines } = lyricsViewRef.current
    const current = projectRef.current
    return { windows: lineWindows(times, current.sing?.notes, projectDuration(current)), lines, was: current.sing?.was }
  }, [])
  /** Scores every take of every line that hasn't been yet, and keeps the scores. */
  const scoreTakes = useCallback(async (trackId: string) => {
    const session = projectRef.current.id
    const song = songLines()
    const notes = projectRef.current.sing?.notes
    const passes = passesOf(projectRef.current.tracks.find((track) => track.id === trackId))
    const scored = new Map<string, Pass['scores']>()
    for (const pass of passes) {
      const missing = song.windows.flatMap((window, line) => (takesOfLine([pass], line, window).length && !knownScore(pass, line, window) ? [line] : []))
      if (!missing.length) continue
      if (!heardAudio.current.has(pass.take.audioId)) { setBusy('Comparing your takes…'); await new Promise((resolve) => setTimeout(resolve, 30)) }
      const heard = hearAudio(pass.take.audioId)
      if (heard) scored.set(pass.take.id, { ...pass.scores, ...Object.fromEntries(missing.map((line) => [line, scoreLine(heard, pass, song.windows[line], notes)])) })
    }
    if (!scored.size || projectRef.current.id !== session) return
    const track = projectRef.current.tracks.find((other) => other.id === trackId)
    const next = updateTrack(projectRef.current, trackId, { passes: passesOf(track).map((pass) => (scored.has(pass.take.id) ? { ...pass, scores: scored.get(pass.take.id) } : pass)) })
    projectRef.current = next
    setProject(next)
  }, [hearAudio, songLines])
  /** Changes a vocal track right away, so the next step of the same job sees it. */
  const changeTrack = useCallback((trackId: string, change: (track: Track) => Track) => {
    const track = projectRef.current.tracks.find((other) => other.id === trackId)
    if (!track) return
    const { clips, passes, picks, lineShortlist } = change(track)
    const next = updateTrack(projectRef.current, trackId, { clips, passes, picks, lineShortlist })
    projectRef.current = next
    setProject(next)
  }, [])
  /** Keeps a new recording, which then plays on the lines it covers. The earlier takes are kept. */
  const keepPass = useCallback(async (trackId: string, pass: Pass) => {
    changeTrack(trackId, (track) => {
      return { ...track, passes: [...passesOf(track), pass] }
    })
    // Saved before the listening starts, so the recording survives a closed tab.
    void saveProject(projectRef.current).catch(() => undefined)
    await scoreTakes(trackId)
    changeTrack(trackId, (track) => addPass(track, passesOf(track).find((other) => other.take.id === pass.take.id) ?? pass, songLines()))
    void saveProject(projectRef.current).catch(() => undefined)
  }, [changeTrack, scoreTakes, songLines])
  keepPassRef.current = keepPass

  /** Measures a take (the newest one when none is named) against the song. */
  const listenTo = useCallback((takeId?: string) => {
    const current = projectRef.current
    const track = voiceTrack(current)
    const passes = passesOf(track)
    const pass = passes.find((candidate) => candidate.take.id === takeId) ?? passes.at(-1)
    const buffer = pass && buffers.current.get(pass.take.audioId)
    if (!track || !pass || !buffer) return undefined
    const measured = checkVocal({ samples: buffer.getChannelData(0), sampleRate: buffer.sampleRate, start: pass.start, notes: current.sing?.notes, lineTimes: lyricsViewRef.current.times, heard: hearAudio(pass.take.audioId) })
    return { track, pass, report: { ...measured, fixes: fixesLeft(measured, track, Boolean(pass.take.original)) } }
  }, [hearAudio])
  const hearTake = useCallback((takeId?: string, asked = false) => {
    const heard = listenTo(takeId)
    if (!heard) { if (asked) addBot('Nothing recorded yet. Press Record, sing a line, and I’ll tell you how it sounded.', { peek: true }); return }
    const { report, pass, track } = heard
    const { text, list } = describeReport(report, lyricsViewRef.current.lines)
    // With more than one take of a line, say which one plays.
    const song = songLines()
    const passes = passesOf(track)
    const shared = report.silent ? [] : song.windows.flatMap((window, line) => (takesOfLine([pass], line, window).length && takesOfLine(passes, line, window).length > 1 ? [line] : []))
    const used = shared.filter((line) => playingTake(track.clips, song.windows[line]) === pass.take.id).length
    if (shared.length && used === shared.length) list.push(`This take replaced the earlier ${shared.length === 1 ? `one of “${song.lines[shared[0]]}”` : 'ones'}. They’re kept: say “pick the best lines” to let me choose by ear.`)
    else if (shared.length) list.push(`This take plays on ${used} of ${shared.length} lines you’ve sung before, earlier ones on the rest.`)
    addBot(`👂 ${text}`, {
      peek: true,
      list,
      actions: report.silent ? undefined : [
        ...(report.fixes.length > 1 ? [{ kind: 'vocal' as const, label: 'Clean it all up', ask: { kind: 'fix' as const, fix: 'all' as const } }] : []),
        ...report.fixes.map((fix) => ({ kind: 'vocal' as const, label: fixLabel(fix), ask: { kind: 'fix' as const, fix } })),
        ...(projectRef.current.sing?.guideId && !heard.track.chain?.match ? [{ kind: 'vocal' as const, label: 'Match the original singer', ask: { kind: 'match' as const } }] : []),
        ...(shared.length ? [{ kind: 'vocal' as const, label: 'Choose lines myself', ask: { kind: 'lines' as const } }] : []),
        ...(report.weakLine !== undefined ? [{ kind: 'vocal' as const, label: 'Redo the weakest line', ask: { kind: 'redo' as const, line: report.weakLine } }] : []),
      ],
    })
  }, [listenTo, songLines])
  const hearTakeRef = useRef(hearTake)
  hearTakeRef.current = hearTake
  /** A copy of the take with the background noise taken out. The recording itself stays as `original`. */
  const cleanTake = useCallback(async (take: Take): Promise<boolean> => {
    const buffer = buffers.current.get(take.audioId)
    if (!buffer) return false
    setBusy('Taking the noise out…')
    try {
      await new Promise((resolve) => setTimeout(resolve, 30))
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => denoise(buffer.getChannelData(index), buffer.sampleRate))
      const audioId = newId('audio')
      await saveAudio(audioId, { kind: 'pcm', sampleRate: buffer.sampleRate, channels }).catch(() => setError('The cleaned take plays, but this browser could not save it (storage full?).'))
      const clean = new AudioBuffer({ length: buffer.length, numberOfChannels: channels.length, sampleRate: buffer.sampleRate })
      channels.forEach((channel, index) => clean.copyToChannel(channel, index))
      addBuffer(audioId, clean)
projectRef.current = changeTake(projectRef.current, take.id, (other) => ({ ...other, audioId, original: other.original ?? other.audioId, tuned: undefined }))
      setProject(projectRef.current)
      return true
    } finally {
      setBusy(undefined)
    }
  }, [addBuffer])

  /** Works your effects toward the original singer's on the same lines. Returns how far apart they were and are. */
  const matchOriginal = useCallback(async (track: Track) => {
    const current = projectRef.current
    const guide = current.tracks.find((other) => other.id === current.sing?.guideId)?.clips[0]
    const theirs = guide && buffers.current.get(activeTake(guide).audioId)
    // The longest recording in use, whole: the lines picked from it can each be too short to judge.
    const playing = new Set(track.clips.map((clip) => activeTake(clip).id))
    const pass = passesOf(track).filter((other) => playing.has(other.take.id)).sort((a, b) => b.take.duration - a.take.duration)[0]
    const mine = pass && buffers.current.get(pass.take.audioId)
    if (!guide || !theirs || !pass || !mine || !track.chain) return undefined
    const first = Math.max(0, pass.start)
    const last = pass.start + pass.take.duration
    // The ten seconds of the take with the most singing in the original.
    const length = Math.min(10, last - first)
    const sungIn = (from: number) => (current.sing?.notes ?? []).reduce((sum, [start, end]) => sum + Math.max(0, Math.min(end, from + length) - Math.max(start, from)), 0)
    let from = first
    for (let at = first; at + length <= last + 0.01; at += 1) if (sungIn(at) > sungIn(from)) from = at
    if (length < 3 || sungIn(from) < 1.5) return undefined
    const mono = (buffer: AudioBuffer | { getChannelData: (channel: number) => Float32Array; numberOfChannels: number; sampleRate: number }, at: number) => {
      const start = Math.max(0, Math.round(at * buffer.sampleRate))
      const out = new Float32Array(Math.round(length * buffer.sampleRate))
      for (let c = 0; c < buffer.numberOfChannels; c++) { const channel = buffer.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += (channel[start + i] ?? 0) / buffer.numberOfChannels }
      return out
    }
    setBusy('Matching the original singer…')
    try {
      await new Promise((resolve) => setTimeout(resolve, 30))
      const { renderThrough } = await (mixModule.current ??= import('../../studio/engine/mixdown'))
      const voice = mono(mine, from - pass.start)
      const target = voicePrint(mono(theirs, from - guide.start + guide.offset), theirs.sampleRate)
      return await matchSinger(target, track.chain, mine.sampleRate, async (chain) => (await renderThrough(chain, voice, mine.sampleRate, current.bpm)).samples)
    } finally {
      setBusy(undefined)
    }
  }, [])

  const songNow = useCallback(() => {
    const engine = engineRef.current
    return engine?.playing ? engine.position : playheadRef.current
  }, [])
  /** Records just this line: a run-up, then it stops by itself. */
  const redoLine = useCallback((line: number, start?: number) => {
    const window = songLines().windows[line]
    if (!window || engineRef.current?.isRecording) return
    const at = start !== undefined && Number.isFinite(start) ? Math.max(0, Math.min(start, window.to - 0.01)) : Math.max(0, window.from - 1.5)
    seek(at)
    onlyLine.current = line
    stopAt.current = { at: window.to + 0.6, armed: false }
    void record()
  }, [record, seek, songLines])
  /** Punch in at `from` and, given `to`, punch out there by stopping on its own. What's after stays. */
  const recordRange = useCallback((from: number, to?: number) => {
    if (engineRef.current?.isRecording) return
    seek(Math.max(0, from))
    onlyLine.current = undefined
    punching.current = true
    stopAt.current = to !== undefined && to > from ? { at: to + 0.3, armed: false } : undefined
    void record()
  }, [record, seek])
  const playLine = useCallback((line: number) => {
    const window = songLines().windows[line]
    if (!window) return
    seek(Math.max(0, window.start))
    stopAt.current = { at: window.to + 0.4, armed: false }
    void play()
  }, [play, seek, songLines])
  /** Loops one line with a run-up, so it can be sung over and over. Recording meanwhile keeps a take per pass. */
  const [practicing, setPracticing] = useState<number>()
  const practiceLine = useCallback((line: number | undefined) => {
    const window = line === undefined ? undefined : songLines().windows[line]
    if (engineRef.current?.isRecording) return
    if (!window) {
      setPracticing(undefined)
      update((current) => ({ ...current, loop: { ...current.loop, on: false } }))
      if (engineRef.current?.playing) void stop()
      return
    }
    const start = Math.max(0, window.from - 1.5)
    setPracticing(line)
    update((current) => ({ ...current, loop: { on: true, start, end: window.to + 0.5 } }))
    stopAt.current = undefined
    seek(start)
    setNotice('Looping this line. Press record to keep a take on every pass.')
    if (!engineRef.current?.playing) setTimeout(() => void play(), 50)
  }, [play, seek, songLines, stop, update])
  /** Audition a take over the backing without changing the saved comp. */
  const previewTake = useCallback(async (line: number, takeId: string) => {
    if (engineRef.current?.isRecording) return
    const current = projectRef.current
    const track = voiceTrack(current)
    const window = songLines().windows[line]
    const pass = track && passesOf(track).find((item) => item.take.id === takeId)
    if (!track || !window || !pass) return
    try {
      const engine = await ensureEngine()
      if (engine.isRecording || projectRef.current.id !== current.id) return
      const at = Math.max(0, window.from - 0.6)
      seek(at)
      const audition = { ...current, loop: { ...current.loop, on: false } }
      const preview = updateTrack(audition, track.id, {
        clips: placeLine(track.clips, window, pass),
        finish: track.finish ? { ...track.finish, on: false } : undefined,
      })
      engine.sync(preview)
      previewing.current = true
      stopAt.current = { at: window.to + 0.35, armed: false }
      engine.play(at)
      setPlaying(true)
    } catch (reason) {
      restorePreview()
      setError(reason instanceof Error ? reason.message : 'Could not preview this take.')
    }
  }, [ensureEngine, restorePreview, seek, songLines])
  const polishMyChoruses = useCallback(async () => {
    const current = projectRef.current, track = voiceTrack(current)
    if (!track?.clips.length || engineRef.current?.isRecording) return
    const song = songLines()
    const regions = chorusRegions(current.lyrics?.text ?? '', lyricsViewRef.current.times, projectDuration(current), current.sing?.notes)
    if (!regions.length) { setError('Label your chorus or hook in Full Lyrics first.'); return }
    await stopRef.current()
    try {
      setBusy('Finding your best chorus takes…')
      await scoreTakes(track.id)
      if (projectRef.current.id !== current.id) return
      const latest = projectRef.current.tracks.find(t => t.id === track.id)
      if (!latest) return
      const lines = regions.flatMap(r => r.lines.map(l => l.index))
      const comp = pickLines(latest, song, lines)
      const clips = smoothChorusJoins(comp.clips, regions)
      const levels = chorusLevels(clips, regions, clip => {
        const take = activeTake(clip)
        const buffer = buffers.current.get(playableAudioId(latest, take)) ?? buffers.current.get(take.audioId)
        return buffer ? { samples: buffer.getChannelData(0), rate: buffer.sampleRate } : undefined
      }, latest.automation)
      const balance = balanceChoruses(latest.automation, levels)
      setUndoTakes(list => [...list, { ...takesNow(track), automation: track.automation, picked: true }].slice(-20))
      projectRef.current = updateTrack(projectRef.current, track.id, { clips, passes: comp.passes, picks: comp.picks, automation: balance.points })
      setProject(projectRef.current)
      setNotice('Built your choruses from your takes, with short crossfades and level matching. Listen back or undo.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not build your choruses.')
    } finally { setBusy(undefined) }
  }, [scoreTakes, songLines])

  const canTrimChorus = useCallback((clip: import('../../studio/project').Clip, from: number, to: number) => {
    const track = voiceTrack(projectRef.current)
    if (!track || to <= from) return false
    const take = activeTake(clip)
    const buffer = buffers.current.get(playableAudioId(track, take)) ?? buffers.current.get(take.audioId)
    if (!buffer) return false
    const first = Math.max(0, Math.floor((clip.offset + from - clip.start) * buffer.sampleRate))
    const last = Math.min(buffer.length, Math.ceil((clip.offset + to - clip.start) * buffer.sampleRate))
    if (last <= first) return false
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel)
      let power = 0, peak = 0
      for (let i = first; i < last; i++) { power += data[i] * data[i]; peak = Math.max(peak, Math.abs(data[i])) }
      if (peak > 0.02 || Math.sqrt(power / (last - first)) > 0.0032) return false
    }
    return true
  }, [])

  const auditionChorus = useCallback(async (region: ChorusRegion, source: ChorusSource) => {
    if (engineRef.current?.isRecording) return
    await stopRef.current()
    const current = projectRef.current, track = voiceTrack(current)
    if (!track) return
    try {
      const engine = await ensureEngine()
      if (engine.isRecording || projectRef.current.id !== current.id) return
      const at = Math.max(0, region.start - 0.5)
      seek(at)
      const clips = [...cutClips(track.clips, region.start, region.end), ...source.clips.map(clip => {
        const start = Math.max(region.start, clip.start), end = Math.min(region.end, clipEnd(clip))
        return { ...clip, id: newId('clip'), start, offset: clip.offset + start - clip.start, length: end - start }
      }).filter(clip => clip.length > 0.01)]
      engine.sync(updateTrack({ ...current, loop: { ...current.loop, on: false } }, track.id, {
        clips, finish: track.finish ? { ...track.finish, on: false } : undefined,
      }))
      previewing.current = true
      stopAt.current = { at: region.end + 0.3, armed: false }
      engine.play(at); setPlaying(true)
    } catch (error) {
      restorePreview()
      setError(error instanceof Error ? error.message : 'Could not preview the chorus.')
    }
  }, [ensureEngine, restorePreview, seek])

  const cloneChorus = useCallback((preview: ChorusPreview, regions: ChorusRegion[], ids: number[], replace: boolean) => {
    if (engineRef.current?.isRecording) return
    const current = projectRef.current, track = voiceTrack(current)
    if (!track) return
    void stopRef.current()
    const next = applyChorus(track, preview, regions, ids, replace)
    if (next.clips.length === track.clips.length && next.clips.every((clip, i) => clip === track.clips[i])) return
    setUndoTakes(list => [...list, { ...takesNow(track), picked: true }].slice(-20))
    projectRef.current = updateTrack(current, track.id, { clips: next.clips, passes: next.passes, picks: next.picks })
    setProject(projectRef.current)
  }, [])

  const shortlistTake = useCallback((line: number, takeId: string) => {
    const current = projectRef.current
    const track = voiceTrack(current)
    if (!track) return
    const next = toggleLineShortlist(track, line, takeId)
    update((project) => updateTrack(project, track.id, { lineShortlist: next.lineShortlist }))
  }, [update])
  const buildShortlist = useCallback(() => {
    const track = voiceTrack(projectRef.current)
    if (!track) return
    setUndoTakes((list) => [...list, { ...takesNow(track), picked: true }].slice(-20))
    changeTrack(track.id, (current) => useLineShortlist(current, songLines()))
    setNotice('Built a comp from your shortlisted takes. All other recordings are still saved.')
  }, [changeTrack, songLines])
  /** Plays one take on a line from now on, and lets you hear it. */
  const chooseTake = useCallback((line: number, takeId: string) => {
    const track = voiceTrack(projectRef.current)
    if (!track) return
    if (playingTake(track.clips, songLines().windows[line]) !== takeId || track.picks?.[line] !== takeId) {
      setUndoTakes((list) => [...list, { ...takesNow(track), picked: true }].slice(-20))
      changeTrack(track.id, (current) => pickLines({ ...current, picks: { ...current.picks, [line]: takeId } }, songLines(), [line]))
      engineRef.current?.sync(projectRef.current)
    }
    playLine(line)
  }, [changeTrack, playLine, songLines])
  /** Back to Fret's choice on every line. */
  const pickBest = useCallback(async () => {
    const track = voiceTrack(projectRef.current)
    if (!track) return
    setUndoTakes((list) => [...list, { ...takesNow(track), picked: true }].slice(-20))
    try {
      await scoreTakes(track.id)
      changeTrack(track.id, (current) => pickLines({ ...current, picks: undefined }, songLines()))
    } finally {
      setBusy(undefined)
    }
  }, [changeTrack, scoreTakes, songLines])
  const dropTakes = useCallback(() => {
    const track = voiceTrack(projectRef.current)
    if (!track) return
    setUndoTakes((list) => [...list, { ...takesNow(track), picked: true }].slice(-20))
    changeTrack(track.id, dropUnused)
    setNotice('Deleted the takes no line uses. Undo brings them back until you start another song.')
  }, [changeTrack])
  /** Deletes a take from one line, or the whole take. Undo brings it back. */
  const deleteTake = useCallback((line: number, takeId: string, everywhere: boolean) => {
    const track = voiceTrack(projectRef.current)
    if (!track) return
    const number = passesOf(track).findIndex((pass) => pass.take.id === takeId) + 1
    setUndoTakes((list) => [...list, { ...takesNow(track), picked: true }].slice(-20))
    changeTrack(track.id, (current) => (everywhere ? dropTake(current, takeId, songLines()) : dropTakeFromLine(current, line, takeId, songLines())))
    engineRef.current?.sync(projectRef.current)
    setNotice(everywhere ? `Deleted take ${number}. Undo brings it back.` : `Deleted take ${number} from this line. Undo brings it back.`)
  }, [changeTrack, songLines])
  /** New words for a line, and for the other places it's sung when `everywhere`. Returns how many lines changed. */
  const changeWords = useCallback((line: number, words: string, everywhere: boolean): number => {
    const { lines, times } = lyricsViewRef.current
    const which = [line, ...(everywhere ? sameLines(lines, line) : [])]
    const next = setLineWords(projectRef.current, which, words, lines, times)
    if (!next) return 0
    projectRef.current = next
    setProject(next)
    return which.length
  }, [])

  /** Makes one finished recording from the picked lines. The takes stay as they are. */
  const finishMyVocal = useCallback(async (amount: FinishAmount): Promise<string[] | string> => {
    const session = projectRef.current.id
    const track = voiceTrack(projectRef.current)
    if (!track?.clips.length) return 'Record something first, then I can finish it.'
    if (engineRef.current?.isRecording) return 'Stop recording first.'
    await stopRef.current()
    const mono = (buffer: AudioBuffer) => {
      if (buffer.numberOfChannels === 1) return buffer.getChannelData(0).slice()
      const out = new Float32Array(buffer.length)
      for (let c = 0; c < buffer.numberOfChannels; c++) { const channel = buffer.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += channel[i] / buffer.numberOfChannels }
      return out
    }
    setBusy('Finishing your vocal…')
    try {
      const said: string[] = []
      // Like the AI singer: the polish a tone match can't copy goes on first, so the match hears it.
      if (amount === 'singer' && track.chain) {
        const guide = projectRef.current.tracks.find((other) => other.id === projectRef.current.sing?.guideId)?.clips[0]
        const theirs = guide && buffers.current.get(activeTake(guide).audioId)
        const width = theirs ? singerWidth(Array.from({ length: Math.min(2, theirs.numberOfChannels) }, (_, i) => theirs.getChannelData(i)), theirs.sampleRate) : 0
        const chain = likeSingerChain(track.chain, width)
        if (chain.deess !== track.chain.deess || chain.doubler !== track.chain.doubler) {
          rememberFix(track)
          projectRef.current = updateChain(projectRef.current, track.id, chain)
          setProject(projectRef.current)
          said.push(`Polish: softer S sounds, and a double under you${width > 0.2 ? ', as wide as the AI singer’s stacked voices' : ''}.`)
        }
      }
      // The original singer's sound first, unless you've matched it already.
      const polished = voiceTrack(projectRef.current) ?? track
      if (projectRef.current.sing?.guideId && !polished.chain?.match) {
        const match = await matchOriginal(polished).catch(() => undefined)
        if (!match && amount === 'singer') said.push('Guide effects could not be measured. I kept the current vocal chain; use a longer take of the same lines as the guide to retry.')
        if (match && match.after <= match.before - 0.3) {
          // One undo puts back the sound you had before the finish, polish and match together.
          if (polished === track) rememberFix(track)
          projectRef.current = updateTrack(updateChain(projectRef.current, track.id, match.chain), track.id, { volume: 0 })
          setProject(projectRef.current)
          said.push(`Sound: matched to the original singer (${match.before.toFixed(1)} dB apart before, ${match.after.toFixed(1)} now).`)
        }
      }
      const current = projectRef.current
      const guideClip = current.tracks.find((other) => other.id === current.sing?.guideId)?.clips[0]
      const theirs = guideClip && buffers.current.get(activeTake(guideClip).audioId)
      const song = songLines()
      const loaded = new Map<string, Float32Array>()
      let sampleRate = 0
      const heard = track.clips.filter((clip) => !clip.muted)
      if (!heard.length) return 'Every clip on your vocal is muted. Unmute one, then I can finish it.'
      const pieces = heard.flatMap((clip) => {
        const take = activeTake(clip)
        const buffer = buffers.current.get(take.audioId)
        if (!buffer) return []
        sampleRate = buffer.sampleRate
        const samples = loaded.get(take.id) ?? mono(buffer)
        loaded.set(take.id, samples)
        return [{ takeId: take.id, samples, start: clip.start, offset: clip.offset, length: lengthOf(clip), fadeIn: clip.fadeIn, fadeOut: clip.fadeOut }]
      })
      if (!pieces.length || pieces.length < heard.length) return 'Some of your takes haven’t loaded yet, and I need all of them. Give it a moment, or reload the page, then try again.'
      const key = clipsKey(track.clips)
      const duration = projectDuration(current)
      const { samples, report } = await runFinish({
        pieces, sampleRate, duration, amount,
        // The guide has to start with the song for its moments to line up.
        ...(theirs && guideClip.start === 0 && !guideClip.offset ? { guide: mono(theirs), guideRate: theirs.sampleRate } : {}),
        notes: current.sing?.notes, windows: song.windows.map((window) => ({ ...window, end: Math.min(window.end, duration) })),
      }, setBusy)
      if (projectRef.current.id !== session) return ''
      const buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate })
      buffer.copyToChannel(samples, 0)
      const audioId = newId('audio')
      await saveAudio(audioId, { kind: 'pcm', sampleRate, channels: [samples] }).catch(() => setError('Your finished vocal plays, but this browser could not save it (storage full?).'))
      addBuffer(audioId, buffer)
      const list = [...describeFinish(report, song.lines), ...said]
      projectRef.current = updateTrack(projectRef.current, track.id, { mute: false, finish: { audioId, duration: buffer.duration, amount, on: true, key, said: list } })
      setProject(projectRef.current)
      void saveProject(projectRef.current).catch(() => undefined)
      return list
    } catch (reason) {
      return `I couldn’t finish it: ${reason instanceof Error ? reason.message : 'something went wrong.'} Your takes are fine.`
    } finally {
      setBusy(undefined)
    }
  }, [addBuffer, matchOriginal, songLines, rememberFix])
  /** Hear your takes, the finished vocal, or the original singer, from the same spot. */
  const compare = useCallback((which: 'before' | 'finished' | 'ai') => {
    const track = voiceTrack(projectRef.current)
    const guideId = projectRef.current.sing?.guideId
    if (!track) return
    const guide = projectRef.current.tracks.find((other) => other.id === guideId)
    if (which === 'ai' && guide && !track.mute) guideWas.current = { mute: guide.mute, volume: guide.volume }
    let next = updateTrack(projectRef.current, track.id, { mute: which === 'ai', ...(track.finish && which !== 'ai' ? { finish: { ...track.finish, on: which === 'finished' } } : {}) })
    if (guide && (which === 'ai' || track.mute)) next = updateTrack(next, guide.id, which === 'ai' ? { mute: false, volume: 0 } : guideWas.current ?? { mute: true })
    projectRef.current = next
    setProject(next)
  }, [])
  endCompareRef.current = () => {
    const track = voiceTrack(projectRef.current)
    if (track?.mute && track.clips.length) compare(track.finish?.on ? 'finished' : 'before')
  }

  const analyzeSectionSound = useCallback(async () => {
    const session = projectRef.current
    const track = voiceTrack(session)
    const guide = session.tracks.find(t => t.id === session.sing?.guideId)?.clips[0]
    const buffer = guide && buffers.current.get(activeTake(guide).audioId)
    if (!track?.chain || !guide || !buffer || guide.start !== 0 || guide.offset || engineRef.current?.isRecording) return false
    setBusy('Reading the guide by section…')
    try {
      const [{ sectionRanges }, { runSections }] = await Promise.all([
        import('../../studio/analysis/sectionFx'), import('../../studio/analysis/runSections'),
      ])
      const ranges = sectionRanges(session.lyrics?.text ?? '', session.lyrics?.times ?? [], buffer.duration, session.bpm, session.beatsPerBar)
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c))
      setBusy(`Reading ${ranges.length} sections…`)
      const plan = await runSections({ sampleRate: buffer.sampleRate, channels }, ranges, done => {
        setBusy(`Reading sections ${done} of ${ranges.length}…`)
      })
      if (projectRef.current.id !== session.id) return false
      rememberFix(track)
      projectRef.current = updateTrack(projectRef.current, track.id, { sectionFx: plan })
      setProject(projectRef.current)
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not analyze the guide.')
      return false
    } finally { setBusy(undefined) }
  }, [])

  const checkSectionSound = useCallback(async (): Promise<QualityReport> => {
    const session = projectRef.current
    const track = voiceTrack(session)
    const guideClip = session.tracks.find(t => t.id === session.sing?.guideId)?.clips[0]
    const guideBuffer = guideClip && buffers.current.get(activeTake(guideClip).audioId)
    if (!track?.chain || !guideClip || !guideBuffer || engineRef.current?.isRecording) throw new Error('Add a guide and record a take first.')
    await stopRef.current()
    setBusy('Comparing vocal sounds locally…')
    try {
      const [quality, { sectionRanges, sectionAt }, mix] = await Promise.all([
        import('../../studio/analysis/sectionQuality'), import('../../studio/analysis/sectionFx'),
        (mixModule.current ??= import('../../studio/engine/mixdown')),
      ])
      const source = (buffer: AudioBuffer, start: number, offset: number, length: number) => ({
        sampleRate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), start, offset, length,
      })
      const guide = source(guideBuffer, guideClip.start, guideClip.offset, clipLength(guideClip))
      const takes = track.clips.flatMap(clip => {
        const take = activeTake(clip)
        const buffer = buffers.current.get(playableAudioId(track, take)) ?? buffers.current.get(take.audioId)
        return buffer ? [source(buffer, clip.start, clip.offset, clipLength(clip))] : []
      })
      const ranges = track.sectionFx?.length ? track.sectionFx : sectionRanges(session.lyrics?.text ?? '', session.lyrics?.times ?? [], guideClip.start + guide.length, session.bpm, session.beatsPerBar)
      const windows = quality.qualityWindows(guide, takes, ranges)
      if (!windows.length) throw new Error('No overlapping voiced passages were found. Pick takes that line up with the guide.')
      const results: QualityReport['results'] = []
      const rate = 24000
      for (const window of windows) {
        setBusy(`Comparing passage ${results.length + 1} of ${windows.length}…`)
        const dry = quality.readTakes(window.takes, window.start, window.end, rate)
        const base = (await mix.renderThrough(track.chain, dry, rate, session.bpm)).samples
        const section = sectionAt(track.sectionFx, (window.start + window.end) / 2)
        const after = section ? (await mix.renderThrough({ ...track.chain, ...section.changes, drive: track.chain.drive || (section.changes.driveMix ? 0.35 : 0) }, dry, rate, session.bpm)).samples : base
        results.push(quality.compareWindow(window, guide, track.sectionFx?.length ? base : dry, after, rate))
      }
      return { mode: track.sectionFx?.length ? 'section' : 'global', results }
    } finally { setBusy(undefined) }
  }, [])

  const suggestSound = useCallback(async (): Promise<FxSuggestion> => {
    const session = projectRef.current
    const track = voiceTrack(session)
    const guideClip = session.tracks.find(t => t.id === session.sing?.guideId)?.clips[0]
    const guideBuffer = guideClip && buffers.current.get(activeTake(guideClip).audioId)
    if (!track?.chain || !guideClip || !guideBuffer || engineRef.current?.isRecording) throw new Error('Add a guide and record a take first.')
    await stopRef.current()
    setBusy('Testing vocal effects locally…')
    try {
      const [auto, quality, { sectionRanges }, mix] = await Promise.all([
        import('../../studio/analysis/autoFx'), import('../../studio/analysis/sectionQuality'), import('../../studio/analysis/sectionFx'),
        (mixModule.current ??= import('../../studio/engine/mixdown')),
      ])
      const source = (buffer: AudioBuffer, start: number, offset: number, length: number) => ({
        sampleRate: buffer.sampleRate, channels: Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i)), start, offset, length,
      })
      const guide = source(guideBuffer, guideClip.start, guideClip.offset, clipLength(guideClip))
      const takes = track.clips.flatMap(clip => {
        const take = activeTake(clip)
        const buffer = buffers.current.get(playableAudioId(track, take)) ?? buffers.current.get(take.audioId)
        return buffer ? [source(buffer, clip.start, clip.offset, clipLength(clip))] : []
      })
      const plan = track.sectionFx?.length ? track.sectionFx : sectionRanges(session.lyrics?.text ?? '', session.lyrics?.times ?? [], guide.start + guide.length, session.bpm, session.beatsPerBar).map(s => ({ ...s, changes: {}, notes: [] }))
      const windows = quality.qualityWindows(guide, takes, plan)
      if (!windows.length) throw new Error('No overlapping voiced passages were found. Pick takes that line up with the guide.')
      const result = await auto.suggestSectionFx(windows, guide, track.chain, plan, async (chain, dry, rate) =>
        (await mix.renderThrough(chain, dry, rate, session.bpm)).samples, (done, total) => setBusy(`Testing effects ${done} of ${total}…`))
      if (projectRef.current.id !== session.id) throw new Error('The session changed. Run the comparison again.')
      return result
    } finally { setBusy(undefined) }
  }, [])

  const handleVocal = useCallback(async (ask: VocalAsk) => {
    const say = (text: string, undo = false) => addBot(text, { peek: true, actions: undo ? [{ kind: 'vocal', label: 'Put it back', ask: { kind: 'undo' } }] : undefined })
    if (ask.kind === 'listen') { hearTake(undefined, true); return }
    if (ask.kind === 'original') {
      await stopRef.current()
      if (!goBackToOriginal()) { say('You’re already hearing your takes as you sang them, with your own sound.'); return }
      say('Done. You’re hearing your takes as you sang them, with the sound you had before any fixes. The finished version is still there under Finish → Compare if you want it back.', true)
      return
    }
    if (ask.kind === 'undo') {
      if (!undoTakes.length) { say('There’s nothing to undo.'); return }
      undoTake()
      say('Done, that’s back how it was.')
      return
    }
    const { lines, times } = lyricsViewRef.current
    const here = () => { const now = songNow() + 0.3; return Math.max(0, times.filter((time) => time <= now).length - 1) }
    if (ask.kind === 'lines') { setLineAsk({ id: Date.now() }); return }
    if (ask.kind === 'redo') { redoLine(ask.line !== undefined && lines[ask.line] ? ask.line : here()); return }
    if (ask.kind === 'words') {
      if (!lines.length) { say('There are no words here yet. Add them on the sing screen first.'); return }
      const found = ask.find ? findLine(lines, ask.find) : ask.line
      if ((ask.find && found === undefined) || (ask.line !== undefined && !lines[ask.line])) { say('I can’t find that line in this song. Open your lines and tap the one you mean.'); setLineAsk({ id: Date.now() }); return }
      const line = found ?? here()
      if (ask.to) {
        const change = changeWords(line, ask.to, true)
        say(change ? `“${lines[line]}” is now “${ask.to}”${change > 1 ? `, everywhere it’s sung (${change} times)` : ''}. The AI singer still sings the old words, so sing this one yourself.` : 'I can’t use that as a sung line. Try it without brackets, and not as a section name like “chorus”.')
        return
      }
      const seed = ask.seed ?? 0
      const { ideas, live, rhymes } = await lineIdeas(lines[line], { lyrics: projectRef.current.lyrics?.text ?? '', genre: projectRef.current.genre, bpm: projectRef.current.bpm, dict: await loadDict().catch(() => undefined), seed })
      setLineAsk({ id: Date.now(), line, edit: true })
      const rhyming = rhymes.length ? ` Rhymes for the last word: ${rhymes.slice(0, 6).join(', ')}.` : ''
      addBot(ideas.length ? `Other ways to sing “${lines[line]}”:${live ? '' : ' These are quick word swaps.'} Or type your own on the sing screen.${rhyming}` : `I’ve got nothing good for “${lines[line]}” without live AI. Type your own on the sing screen, or copy the prompt there into any AI chat.${rhyming}`, {
        peek: true,
        actions: [...ideas.map(({ text }) => ({ kind: 'vocal' as const, label: text, ask: { kind: 'words' as const, line, to: text } })), ...(ideas.length ? [{ kind: 'vocal' as const, label: 'More ideas', ask: { kind: 'words' as const, line, seed: seed + 1 } }] : [])],
      })
      return
    }
    const track = voiceTrack(projectRef.current)
    if (!track?.chain) { say('I need a vocal track first.'); return }
    if (ask.kind === 'produce') {
      if (engineRef.current?.isRecording) { say('Stop recording first, then I can finish your takes.'); return }
      if (!track.clips.length) { say('Record a take first, then I can clean and finish it.'); return }
      const guideId = projectRef.current.sing?.guideId
      if (!guideId || !projectRef.current.tracks.find(item => item.id === guideId)?.clips.length) {
        say('I need the isolated AI singer as a guide to match its effects. Add it in Sing Along first.'); return
      }
      try {
        if (passesOf(track).length > 1 && !Object.keys(track.picks ?? {}).length) await pickBest()
        const result = await finishMyVocal('singer')
        if (typeof result === 'string') { if (result) say(result); return }
        setLineAsk({ id: Date.now(), finish: true })
        addBot('Your finished vocal is ready. Your original takes are still saved. Compare the finished sound with the guide and your dry take.', {
          peek: true, list: result,
          actions: [{ kind: 'vocal', label: 'Lighter finish', ask: { kind: 'finish', amount: 'light' } }],
        })
      } catch (reason) {
        say(`I couldn’t finish the vocal. Your takes are safe. ${reason instanceof Error ? reason.message : ''}`)
      }
      return
    }
    if (ask.kind === 'polish-choruses') {
      setLineAsk({ id: Date.now(), chorus: true })
      await polishMyChoruses()
      return
    }
    if (ask.kind === 'clone-chorus') { setLineAsk({ id: Date.now(), chorus: true }); say('Choose a source version and destination choruses in Clone chorus.'); return }
    if (ask.kind === 'suggest-fx') {
      try {
        const result = await suggestSound()
        setRequestedSuggestion(result)
        setLineAsk({ id: Date.now(), finish: true })
        say(`I tested ${result.passages.length} passages. Review the suggested changes in Finish before applying them.`)
      } catch (error) { say(error instanceof Error ? error.message : 'I couldn’t test the vocal effects.') }
      return
    }
    if (ask.kind === 'sections') {
      if (await analyzeSectionSound()) {
        setLineAsk({ id: Date.now(), finish: true })
        say('Section FX are matched to the guide. Review each estimate under Finish and adjust the effects by ear.', true)
      } else say('I need an aligned AI vocal guide to match effects by section.')
      return
    }
    if (ask.kind === 'finish') {
      const result = await finishMyVocal(ask.amount ?? track.finish?.amount ?? 'medium')
      if (typeof result === 'string') { if (result) say(result); return }
      setLineAsk({ id: Date.now(), finish: true })
      addBot('Your vocal’s finished. Compare it with how you sang it, and with the AI singer. These numbers are estimates, so go by ear.', { peek: true, list: result, actions: [...(ask.amount === 'singer' ? [{ kind: 'vocal' as const, label: 'More natural', ask: { kind: 'finish' as const, amount: 'medium' as const } }] : [{ kind: 'vocal' as const, label: 'Like the AI singer', ask: { kind: 'finish' as const, amount: 'singer' as const } }, { kind: 'vocal' as const, label: 'Lighter', ask: { kind: 'finish' as const, amount: 'light' as const } }]), { kind: 'vocal' as const, label: '↩ Back to my original', ask: { kind: 'original' as const } }] })
      return
    }
    if (ask.kind === 'best') {
      const passes = passesOf(track)
      if (passes.length < 2) { say(passes.length ? 'You’ve only got one take so far. Sing it again and I’ll pick the best of each line.' : 'Nothing recorded yet. Sing it a couple of times and I’ll pick the best of each line.'); return }
      await pickBest()
      const now = voiceTrack(projectRef.current)
      const song = songLines()
      const counts = new Map<string, number>()
      for (const window of song.windows) { const take = playingTake(now?.clips ?? [], window); if (take) counts.set(take, (counts.get(take) ?? 0) + 1) }
      addBot(`Done. ${counts.size ? 'Every line' : 'Each line'} now plays its best take, by my ears (an estimate, so trust yours).`, { peek: true, actions: [{ kind: 'vocal', label: 'Choose lines myself', ask: { kind: 'lines' } }, { kind: 'vocal', label: 'Put it back', ask: { kind: 'undo' } }] })
      return
    }
    const remember = () => rememberFix(track)
    if (ask.kind === 'sound') {
      remember()
      if (ask.what === 'level') update((current) => updateTrack(current, track.id, { volume: Math.max(-36, Math.min(12, track.volume + (ask.up ? 3 : -3))) }))
      else update((current) => updateChain(current, track.id, soundChange(track.chain!, ask)))
      const names = { reverb: 'reverb', echo: 'echo', grit: 'grit', width: 'width', bright: 'brightness', level: '' }
      say(ask.what === 'level' ? `Turned you ${ask.up ? 'up' : 'down'} a bit.` : ask.off ? `Took the ${names[ask.what]} off.` : `${ask.up ? 'More' : 'Less'} ${names[ask.what]}. Have a listen, and ask again for another step.`, true)
      return
    }
    if (ask.kind === 'match') {
      if (!track.clips.length) { say('Record a line first, then I can match it to the original singer.'); return }
      const match = await matchOriginal(track).catch(() => undefined)
      if (!match) { say('I need at least a few seconds of you singing the same lines as the original to match it.'); return }
      // Only the loudness was off: the fader's own share counts, since it goes back to the middle.
      const louder = match.level - track.volume
      const closer = match.after <= match.before - 0.3
      if (!closer && Math.abs(louder) < 1) { say('You’re already as close to the original singer’s sound as I can get you.'); return }
      remember()
      // The level is matched too, so the fader goes back to the middle.
      update((current) => updateTrack(updateChain(current, track.id, match.chain), track.id, { volume: 0 }))
      say(!closer ? `Your sound already matched the original singer’s, so I only turned you ${louder > 0 ? 'up' : 'down'} ${Math.abs(louder).toFixed(1)} dB.` : `Matched. Your sound was ${match.before.toFixed(1)} dB away from the original singer’s, and it’s ${match.after.toFixed(1)} dB now. It’s still your voice: I matched the tone, punch, reverb and level.`, true)
      return
    }
    const heard = listenTo()
    if (!heard || heard.report.silent) { hearTake(undefined, true); return }
    const { pass, report } = heard
    const wanted: VocalFix[] = ask.fix === 'all' ? report.fixes : [ask.fix]
    if (!wanted.length) { say('I checked it again and there’s nothing I’d clean up.'); return }
    if (ask.fix === 'timing' && !report.late) { say(report.late === undefined ? 'I can’t tell how far off the timing is on this take, so I left it alone. You can move it by hand in the Full Studio.' : 'Your timing is already right on the melody.'); return }
    const did: string[] = []
    // Before the fix is built, so the sound kept for "Back to my original" goes into it.
    remember()
    let next = projectRef.current
    for (const fix of wanted) {
      if (fix === 'timing' && report.late) {
        const { clips, passes } = moveTake(next.tracks.find((other) => other.id === track.id)!, pass.take.id, -report.late)
        next = updateTrack(next, track.id, { clips, passes })
        did.push(`moved it ${Math.round(Math.abs(report.late) * 1000)} ms ${report.late > 0 ? 'earlier' : 'later'}`)
      } else if (fix === 'quiet') {
        const boost = boostFor(report, track.volume)
        next = updateTrack(next, track.id, { volume: Math.min(12, track.volume + boost) })
        did.push(`turned you up ${boost} dB`)
      } else if (fix === 'harsh') {
        const chain = next.tracks.find((other) => other.id === track.id)!.chain!
        next = updateChain(next, track.id, chainFix(chain, fix))
        did.push('softened the S sounds')
      } else if (fix === 'tune') did.push(`tuned it ${tuneFor(report) === 'subtle' ? 'lightly' : 'to the key'}`)
    }
    projectRef.current = next
    update(() => next)
    if (wanted.includes('noise') && await cleanTake(pass.take)) did.push('took out the background noise')
    if (wanted.includes('tune')) setTune(track.id, tuneFor(report))
    // A fixed take can now be the best one of a line.
    if (wanted.includes('timing') || wanted.includes('noise')) {
      await scoreTakes(track.id)
      changeTrack(track.id, (current) => pickLines(current, songLines()))
      setBusy(undefined)
    }
    say(`Done: ${did.join(', ')}. Your original recording is safe.`, true)
  }, [analyzeSectionSound, suggestSound, polishMyChoruses, changeTrack, changeWords, cleanTake, finishMyVocal, hearTake, listenTo, matchOriginal, redoLine, songNow, scoreTakes, setTune, songLines, undoTake, undoTakes.length, update, pickBest, goBackToOriginal, rememberFix])
  /** A vocal recorded somewhere else, lined up with the song when it's about as long, else at the playhead. */
  const addMyVocal = useCallback(async (audio: Blob, name: string) => {
    const track = voiceTrack(projectRef.current)
    if (!track) return
    setBusy('Adding your vocal…')
    try {
      const { decodeStored } = await loadEngineModule()
      const stored: StoredAudio = { kind: 'file', name, blob: audio }
      const buffer = await decodeStored(stored)
      const audioId = newId('audio')
      await saveAudio(audioId, stored).catch(() => setError('Your vocal plays, but this browser could not save it for next time (storage full?).'))
      addBuffer(audioId, buffer)
      const start = buffer.duration > projectDuration(projectRef.current) * 0.8 ? 0 : playheadRef.current
      setUndoTakes((list) => [...list, takesNow(track)].slice(-20))
      const take: Take = { id: newId('take'), audioId, duration: buffer.duration, name: name.slice(0, 40), createdAt: Date.now() }
      const guideId = projectRef.current.sing?.guideId
      if (guideId && !track.clips.length) projectRef.current = updateTrack(projectRef.current, guideId, { mute: true })
      // You chose this file, so all of it plays. What you'd sung stays in your takes.
      changeTrack(track.id, (current) => addPass({ ...current, picks: undefined }, { start, take, words: { ...lyricsViewRef.current.lines } }, { windows: [], lines: [] }))
      await scoreTakes(track.id)
      window.setTimeout(() => hearTakeRef.current(take.id), 60)
    } catch {
      addBot(`I couldn't open "${name}". Try a WAV, MP3 or M4A.`, { peek: true })
    } finally {
      setBusy(undefined)
    }
  }, [addBuffer, changeTrack, loadEngineModule, scoreTakes])

  const handleAction = useCallback((action: StudioAction) => {
    switch (action.type) {
      case 'vocal': void handleVocal(action.ask); break
      case 'myVocal': void addMyVocal(action.audio, action.name); break
      case 'sing': setView('sing'); break
      case 'newSong': void stopRef.current(); setView('sing'); setHanded(undefined); setSettingUp(true); break
      case 'singFiles': setHanded(action.files); setView('sing'); setSettingUp(true); break
      case 'play': void play(); break
      case 'playLine': playLine(action.line); break
      case 'stop': void stop(); break
      case 'record': if (action.on) void record(); else void stopRecordingRef.current(); break
      case 'genre': update((current) => setGenre(current, action.id)); break
      case 'preset': applyToSelected(action.id); break
      case 'addTrack': addTrack(action.role); break
      case 'export': void exportAudio(action.what); break
      case 'metronome': update((current) => ({ ...current, metronome: action.on })); break
      case 'countIn': update((current) => ({ ...current, countInBars: action.bars })); break
      case 'loop': update((current) => ({ ...current, loop: { ...current.loop, on: action.on, end: current.loop.end > current.loop.start ? current.loop.end : current.loop.start + secondsPerBar(current.bpm) * 4 } })); break
      case 'tempo': update((current) => ({ ...current, bpm: Math.max(50, Math.min(240, action.bpm ?? current.bpm + (action.delta ?? 0))) })); break
      case 'import': fileInput.current?.click(); break
      case 'lyrics': update((current) => { const result = editLyrics(current.lyrics?.text ?? '', action.op); setNotice(result.summary); return { ...current, lyrics: { ...(current.lyrics ?? emptyLyrics()), text: result.lyrics } } }); break
      case 'draftLyrics': update((current) => ({ ...current, lyrics: { ...(current.lyrics ?? emptyLyrics()), text: draftLyrics(action.topic, current.genre) } })); setNotice('Drafted a starter lyric scaffold — make it yours in the lyrics panel below.'); break
      case 'customPreset': applyToSelected(saveUserPreset(action.name, action.chain, action.description).id); break
      case 'matchReference': {
        const current = projectRef.current
        const vocal = current.tracks.find((track) => track.id === selectedTrackId && track.kind === 'vocal') ?? current.tracks.find((track) => track.kind === 'vocal')
        if (vocal) setSelectedTrackId(vocal.id)
        setMatching(true)
        setPanel('voice')
        break
      }
      case 'muteVocals': void muteVocals(); break
      case 'pickPresets': pickPresetsNow(); break
      case 'tune': setNotice(setTune(selectedTrackId, action.amount)); break
      case 'edit': setNotice(editClip(action)); break
      case 'automate': {
        const result = applyAutomationAsk(projectRef.current, action.ask)
        if (result.project !== projectRef.current) update(() => result.project)
        setNotice(result.said)
        break
      }
      case 'addLyrics': update((current) => {
        const before = current.lyrics ?? emptyLyrics()
        return { ...current, lyrics: { ...before, text: before.text.trim() ? `${before.text.trim()}\n\n${action.text}` : action.text } }
      }); setNotice(`Added the words from ${action.source} to the Lyrics panel.`); break
      case 'setLyrics': update((current) => ({ ...current, lyrics: { ...(current.lyrics ?? emptyLyrics()), text: action.text } })); break
      case 'savePreset': {
        const current = projectRef.current
        const target = current.tracks.find((track) => track.id === selectedTrackId && track.kind === 'vocal') ?? current.tracks.find((track) => track.kind === 'vocal')
        if (target?.chain) update((project) => updateTrack(project, target.id, { presetId: saveUserPreset(action.name, target.chain!, 'Saved from the Studio.').id }))
        break
      }
    }
  }, [addMyVocal, addTrack, applyToSelected, exportAudio, handleVocal, muteVocals, pickPresetsNow, play, playLine, record, selectedTrackId, setTune, editClip, stop, update])

  // Fret's actions wait until the saved session has loaded, so they aren't overwritten by it.
  useEffect(() => (loaded ? registerStudioHandler(handleAction) : undefined), [handleAction, loaded])
  // A song brought in with Add audio to copy its vocal sound: open the copier on a vocal track with it.
  const handleRef = useRef(handleAction)
  handleRef.current = handleAction
  useEffect(() => (loaded ? registerAudioHandler('karaoke', (handOff) => {
    const type = handOff.audio.type || 'audio/wav'
    const name = handOff.fileName ?? `${handOff.label || 'song'}.${type.includes('mpeg') ? 'mp3' : type.includes('webm') ? 'webm' : 'wav'}`
    void importFiles([{ name, blob: handOff.audio }]).then((ids) => { if (ids[0]) void muteVocals(ids[0]) })
  }) : undefined), [loaded, importFiles, muteVocals])
  useEffect(() => (loaded ? registerAudioHandler('backing', (handOff) => {
    const type = handOff.audio.type || 'audio/wav'
    const name = handOff.fileName ?? `${handOff.label.replace(/"/g, '') || 'instrumental'}.${type.includes('mpeg') ? 'mp3' : type.includes('webm') ? 'webm' : 'wav'}`
    void importFiles([{ name, blob: handOff.audio }])
  }) : undefined), [loaded, importFiles])
  useEffect(() => (loaded ? registerAudioHandler('vocal', (handOff) => { setMatchAudio(handOff); handleRef.current({ type: 'matchReference' }) }) : undefined), [loaded])

  // ---- Lyrics and karaoke ----
  const lyrics = useMemo(() => project.lyrics ?? emptyLyrics(), [project.lyrics])
  const [lyricsRequest, setLyricsRequest] = useState<{ text: string; id: number }>()
  const [panel, setPanel] = useState<StudioPanel>('voice')
  const showLyrics = useCallback(() => {
    setPanel('lyrics')
    requestAnimationFrame(() => document.getElementById('lyrics')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [])
  const [lyricsDict, setLyricsDict] = useState<Dict>()
  useEffect(() => { void loadDict().then(setLyricsDict).catch(() => undefined) }, [])
  useEffect(() => (loaded ? registerLyricsHandler((text) => {
    setLyricsRequest((last) => ({ text, id: (last?.id ?? 0) + 1 }))
    showLyrics()
  }) : undefined), [loaded, showLyrics])
  const getPosition = useCallback(() => {
    const engine = engineRef.current
    return engine && (engine.playing || engine.isRecording) ? engine.position : playheadRef.current
  }, [])
  const guide = useMemo(() => project.lyrics?.guide ?? defaultGuide(project.genre), [project.lyrics?.guide, project.genre])
  const lyricsView = useMemo(() => {
    const report = analyzeLyrics(lyrics.text, { bpm: project.bpm, beatsPerBar: project.beatsPerBar, genreId: project.genre, dict: lyricsDict })
    const times = lineTimes(lyrics, report, project.bpm, project.beatsPerBar)
    const guides = guideSong(report, times, { genreId: project.genre, root: guide.root, scale: guide.scale, voice: guide.voice, beatsPerBar: project.beatsPerBar, dict: lyricsDict, map: guide.map ? { ...guide.map, bpm: project.bpm } : undefined })
    return { report, times, guides, lines: report.lines.map((line) => line.text) }
  }, [lyrics, guide, project.bpm, project.beatsPerBar, project.genre, lyricsDict])
  const transcribeCurrentVoice = useCallback(async (status: (message: string) => void, signal: AbortSignal) => {
    const current = projectRef.current
    if (engineRef.current?.isRecording) throw new Error('Stop recording before transcribing.')
    const track = current.tracks.find(item => item.id === current.sing?.guideId)
    const clip = track?.clips[0]
    const buffer = clip && buffers.current.get(activeTake(clip).audioId)
    if (!clip || !buffer || track?.clips.length !== 1) throw new Error('A loaded, continuous AI singer stem is needed.')
    const { transcribeVoice } = await import('../../studio/transcribeVoice')
    const lines = await transcribeVoice(buffer, clip.offset, clipLength(clip), clip.start, status, signal)
    if (projectRef.current.id !== current.id) throw new Error('The song changed during transcription.')
    return lines
  }, [])
  const previewGuide = useCallback(async (time: number) => {
    if (engineRef.current?.isRecording) return
    try {
      await stopRef.current()
      const current = projectRef.current
      const guideId = current.sing?.guideId
      if (!guideId) return
      const engine = await ensureEngine()
      if (engine.isRecording || projectRef.current.id !== current.id) return
      let preview = current
      for (const track of current.tracks) {
        if (track.kind === 'vocal') preview = updateTrack(preview, track.id, { mute: true })
      }
      preview = updateTrack(preview, guideId, { mute: false, solo: false })
      engine.sync(preview)
      previewing.current = true
      playheadRef.current = time
      setPlayhead(time)
      engine.play(time)
      setPlaying(true)
    } catch (reason) {
      restorePreview()
      setError(reason instanceof Error ? reason.message : 'Could not preview the AI vocal.')
    }
  }, [ensureEngine, restorePreview])
  const applyTranscript = useCallback((lines: TranscriptLine[]) => {
    if (engineRef.current?.isRecording) return
    const current = projectRef.current
    const next = applyVocalTranscript(current, lines, projectDuration(current))
    projectRef.current = next
    setProject(next)
    void saveProject(next).catch(() => setError('Could not save the corrected guide.'))
  }, [])
  const restoreTranscript = useCallback(() => {
    if (engineRef.current?.isRecording) return
    const next = restoreVocalTranscript(projectRef.current)
    projectRef.current = next
    setProject(next)
    void saveProject(next).catch(() => setError('Could not save the restored guide.'))
  }, [])
  const alignCurrentVoice = useCallback(async (status: (message: string) => void, signal: AbortSignal) => {
    if (engineRef.current?.isRecording) throw new Error('Stop recording before aligning lyrics.')
    const current = projectRef.current
    const guideTrack = current.tracks.find(track => track.id === current.sing?.guideId)
    const clip = guideTrack?.clips[0]
    const buffer = clip && buffers.current.get(activeTake(clip).audioId)
    if (!clip || !buffer || guideTrack?.clips.length !== 1) {
      throw new Error('A loaded, continuous AI singer stem is needed to align the lyrics.')
    }
    const { transcribeVoiceWords } = await import('../../studio/transcribeVoice')
    const { inspectAlignment } = await import('../../studio/alignWords')
    const length = Math.min(clipLength(clip), buffer.duration - clip.offset)
    const { chunks, onsets, acousticWarning } = await transcribeVoiceWords(buffer, clip.offset, length, status, signal)
    if (signal.aborted || projectRef.current.id !== current.id ||
      projectRef.current.lyrics?.text !== current.lyrics?.text || engineRef.current?.isRecording)
      throw new Error('The song changed during alignment. Try again when ready.')
    const report = inspectAlignment(current.lyrics?.text ?? '', chunks, clip.start, length, onsets)
    if (!report.ok) throw new Error(report.reason)
    return { ...report.alignment, warning: acousticWarning }
  }, [])
  /** Line starts from your own recorded takes, for the lines you've sung. */
  const alignMyVoice = useCallback(async (): Promise<number[] | undefined> => {
    if (engineRef.current?.isRecording) { setError('Stop recording before lining up the words.'); return undefined }
    const current = projectRef.current
    // Every main vocal track counts: lines sung on a second lead still show where they go.
    const takes = (mainVocals(current).length ? mainVocals(current) : [voiceTrack(current)]).flatMap((track) => passesOf(track)).flatMap((pass) => {
      const buffer = buffers.current.get(pass.take.audioId)
      return buffer ? [{ start: pass.start, channel: buffer.getChannelData(0), rate: buffer.sampleRate, only: pass.only }] : []
    })
    if (!takes.some((take) => take.only === undefined)) { setError('Sing along with the song first, then line the words up with your singing.'); return undefined }
    const view = lyricsViewRef.current
    const result = alignLinesToMyTakes(linesToTime(current.lyrics?.text ?? '', lyricsDict), view.times, takes)
    if (!result || result.times.length !== view.lines.length) { setError('Your takes did not have enough clear singing to line up the words. Try Tap along.'); return undefined }
    update((now) => (now.sing?.words && !now.sing.sample ? { ...now, sing: { ...now.sing, words: undefined } } : now))
    setError(undefined)
    return result.times
  }, [lyricsDict])
  /** Which main vocal track the next take goes on. */
  const singOn = useCallback((trackId: string) => {
    if (engineRef.current?.isRecording) return
    update((current) => armOnly(current, trackId))
    setSelectedTrackId(trackId)
  }, [update])
  const addLead = useCallback(() => {
    if (engineRef.current?.isRecording) return
    const before = projectRef.current
    const next = addLeadTrack(before)
    if (next === before) { setError('No room for another track. Delete one you don’t use first.'); return }
    update(() => next)
    setSelectedTrackId(next.tracks[next.tracks.length - 1].id)
  }, [update])
  const addHarmony = useCallback(() => {
    if (engineRef.current?.isRecording) return
    const before = projectRef.current
    const next = addHarmonyTrack(before)
    if (next === before) { setError('No room for another track. Delete one you don’t use first.'); return }
    update(() => next)
    setSelectedTrackId(next.tracks[next.tracks.length - 1].id)
    setNotice('Harmony track added. The pitch lane now shows the harmony notes.')
  }, [update])
  /** Full Studio, zoomed in on where the song is now, with your take there selected, ready to split. */
  const openFullHere = useCallback(() => {
    if (engineRef.current?.isRecording) return
    const time = getPosition()
    const voice = voiceTrack(projectRef.current)
    const clip = voice?.clips.find((item) => time >= item.start && time < clipEnd(item))
    if (voice) setSelectedTrackId(voice.id)
    setSelectedClip(voice && clip ? { trackId: voice.id, clipId: clip.id } : undefined)
    setZoom((now) => Math.max(now, 80))
    setTimelineFocus({ time, key: Date.now() })
    setView('full')
  }, [getPosition])
  lyricsViewRef.current = lyricsView
  const tappedLines = lyricsView.lines.filter((_, index) => typeof lyrics.times[index] === 'number').length
  const lyricsTiming = project.sing?.timesEstimated || !tappedLines ? 'estimated' : tappedLines === lyricsView.lines.length ? 'tapped' : 'partly'
  const karaoke = lyrics.karaoke && lyricsView.lines.length ? lyricsView : undefined
  useGuideNotes(guide.notes, lyricsView.guides, lyricsView.times, project.bpm, getPosition, playing)
  // The first instrumental clip's audio, and where its first sample sits in the song.
  const getInstrumental = useCallback(() => {
    for (const track of projectRef.current.tracks) {
      if (track.kind !== 'instrumental') continue
      for (const clip of track.clips) {
        const take = activeTake(clip)
        const buffer = take && buffers.current.get(take.audioId)
        if (buffer) return { sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, index) => buffer.getChannelData(index)), start: clip.start - clip.offset }
      }
    }
    return undefined
  }, [])
  const playFrom = useCallback((seconds: number) => { seek(seconds); void play() }, [seek, play])
  useEffect(() => {
    publishStudioStatus({ ready: audioReady, playing, recording, genre: project.genre, bpm: project.bpm, tracks: project.tracks.length, armedTrack: armedTrack(project)?.name, singing: view === 'sing' && Boolean(project.sing) && !settingUp, hasTake: Boolean(project.sing && voiceTrack(project)?.clips.length) })
  }, [audioReady, playing, recording, project, view, settingUp])

  // What an AI assistant on this page can read. Always the latest render.
  const viewForAgents = useRef<() => StudioView>(null!)
  viewForAgents.current = () => {
    const track = project.sing ? voiceTrack(project) : undefined
    const { lines, times } = lyricsViewRef.current
    return {
      loaded, song: project.sing ? project.name : undefined, settingUp: !project.sing || settingUp,
      lines: project.sing ? lines.map((words, index) => ({ words, ...(times[index] !== undefined && { at: Math.round(times[index] * 10) / 10 }) })) : [],
      takes: track ? passesOf(track).length : 0,
      finish: track?.finish ? (finishFits(track) ? track.finish.amount : 'out of date') : undefined,
      playing, recording, busy, error, notice,
      projectId: project.id, mode: view === 'sing' ? 'sing' : 'full',
      position: Math.round((engineRef.current?.playing ? engineRef.current.position : playheadRef.current) * 10) / 10,
      duration: Math.round(songLength * 10) / 10,
      tracks: project.tracks.map((item) => ({ name: item.name, kind: item.kind, ...(item.group && { group: item.group }), ...(item.mute && { muted: true }) })),
    }
  }
  useEffect(() => registerStudioView(() => viewForAgents.current()), [])

  // What the mix check listens to: the files as they'd land in another app, and your voice as it exports.
  const openSongRef = useRef<() => OpenSong | undefined>(() => undefined)
  openSongRef.current = () => {
    const sing = project.sing
    if (!loaded || !sing) return undefined
    const file = (track: Track | undefined, name: string, kind: TrackSource['kind']): TrackSource[] => {
      const audioId = track?.clips[0] && activeTake(track.clips[0]).audioId
      return audioId ? [{ name, kind, read: async () => { const buffer = buffers.current.get(audioId); if (!buffer) throw new Error('missing'); return buffer } }] : []
    }
    const voice = voiceTrack(project)
    return {
      name: project.name,
      sung: Boolean(voice?.clips.length),
      tracks: () => [
        ...(voice?.clips.length ? [{ name: 'My vocal', kind: 'mine' as const, read: async () => {
          if (engineRef.current?.isRecording) throw new Error('Stop recording first, then check the mix.')
          endCompareRef.current()
          await ensureEngine()
          const mix = await (mixModule.current ??= import('../../studio/engine/mixdown'))
          return decodeAudio((await mix.exportVocal(projectRef.current, engineRef.current!.buffers, false)).blob)
        } }] : []),
        ...file(project.tracks.find((track) => track.id === sing.guideId), 'Lead Vocals', 'lead'),
        ...file(project.tracks.find((track) => track.id === sing.backingId), 'Backing Vocals', 'backing'),
        // The band may be one mixed track or a track per stem: the check hears all of it.
        ...project.tracks.filter((track) => track.kind !== 'vocal' && track.id !== sing.guideId && track.id !== sing.backingId).flatMap((track, index, band) => file(track, band.length === 1 ? 'Band' : track.name, 'band')),
      ],
    }
  }
  useEffect(() => registerOpenSong(() => openSongRef.current()), [])

  // ---- Undo / redo for the whole session: every change to tracks, clips, takes and sound. ----
  const history = useRef<{ past: StudioProject[]; future: StudioProject[]; last?: StudioProject; quiet: boolean; at: number }>({ past: [], future: [], quiet: false, at: 0 })
  const [historySize, setHistorySize] = useState({ past: 0, future: 0 })
  useEffect(() => {
    const h = history.current
    const last = h.last
    h.last = project
    if (h.quiet) { h.quiet = false; return }
    if (!last || last.id !== project.id) { h.past = []; h.future = []; setHistorySize({ past: 0, future: 0 }); return }
    if (sameSession(last, project)) return
    // Quick changes in a row (a slider drag, typing a name) undo together.
    const now = Date.now()
    if (now - h.at > 700 || !h.past.length) h.past = [...h.past, last].slice(-60)
    h.at = now
    h.future = []
    setHistorySize({ past: h.past.length, future: 0 })
  }, [project])
  const stepHistory = useCallback((back: boolean) => {
    const h = history.current
    if (engineRef.current?.isRecording) return
    const from = back ? h.past : h.future
    const target = from.at(-1)
    if (!target) return
    const current = projectRef.current
    if (back) { h.past = h.past.slice(0, -1); h.future = [...h.future, current] } else { h.future = h.future.slice(0, -1); h.past = [...h.past, current] }
    h.quiet = true
    h.at = 0
    projectRef.current = target
    setProject(target)
    setHistorySize({ past: h.past.length, future: h.future.length })
    setNotice(back ? 'Undone.' : 'Redone.')
  }, [])
  const undoAll = useCallback(() => stepHistory(true), [stepHistory])
  const redoAll = useCallback(() => stepHistory(false), [stepHistory])
  const undoBar = (
    <div role="group" aria-label="Undo" className="flex gap-1.5">
      <button type="button" onClick={undoAll} disabled={!historySize.past || recording} title="Undo (Cmd/Ctrl+Z)" className="btn-outline btn-sm disabled:opacity-40" data-testid="undo">↶ Undo</button>
      <button type="button" onClick={redoAll} disabled={!historySize.future || recording} title="Redo (Shift+Cmd/Ctrl+Z)" className="btn-outline btn-sm disabled:opacity-40" data-testid="redo">↷ Redo</button>
    </div>
  )

  // Keyboard: Space plays/stops, R records.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      // A dialog over the page has the keyboard: R must never start a recording behind it.
      if (document.querySelector('dialog[open]')) return
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if ((event.metaKey || event.ctrlKey) && (event.key === 'z' || event.key === 'Z')) { event.preventDefault(); stepHistory(!event.shiftKey); return }
      if ((event.metaKey || event.ctrlKey) && (event.key === 'y' || event.key === 'Y')) { event.preventDefault(); stepHistory(false); return }
      if ((event.metaKey || event.ctrlKey) && (event.key === 'c' || event.key === 'C') && !window.getSelection()?.toString()) {
        const pick = selectedClipRef.current
        if (pick) { event.preventDefault(); copyClip(pick.trackId, pick.clipId) }
        return
      }
      if ((event.metaKey || event.ctrlKey) && (event.key === 'v' || event.key === 'V')) {
        const trackId = selectedTrackRef.current ?? selectedClipRef.current?.trackId
        if (trackId) { event.preventDefault(); pasteAt(trackId, playheadNow()) }
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.code === 'Space') { event.preventDefault(); togglePlay() }
      else if (event.key === 'r' || event.key === 'R') { event.preventDefault(); toggleRecord() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [copyClip, pasteAt, stepHistory, togglePlay, toggleRecord])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(undefined), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const length = useMemo(() => Math.max(60, projectDuration(project) + 20, project.loop.on ? project.loop.end + 8 : 0), [project])
  const songLength = useMemo(() => projectDuration(project), [project])
  // The song bar's parts come from the lyrics, like in Sing.
  const songParts = useMemo(() => {
    const lines = lyricsView.report.lines, times = lyricsView.times
    const starts = lines.flatMap((line, index) => (times[index] !== undefined && (index === 0 || line.section !== lines[index - 1].section) ? [{ name: line.section.split(/\s[–-]\s/)[0], index }] : []))
    const parts = starts.map((start, index) => ({ name: start.name, time: times[start.index], end: Math.min(songLength, times[starts[index + 1]?.index] ?? songLength) })).filter((part) => part.name && part.time < songLength)
    if (parts.length && parts[0].time > 4) parts.unshift({ name: 'Intro', time: 0, end: parts[0].time })
    return parts
  }, [lyricsView, songLength])
  // Without the Sing band, the bar's outline comes from the first instrumental.
  const barShape = useMemo(() => {
    if (shape.length) return shape
    const take = project.tracks.filter((track) => track.kind === 'instrumental').flatMap((track) => track.clips).sort((a, b) => a.start - b.start).map(activeTake)[0]
    const buffer = take && buffers.current.get(take.audioId)
    return buffer ? shapeOf(loudnessOf(buffer.getChannelData(0), buffer.sampleRate), 260) : []
  }, [shape, project.tracks, bufferVersion]) // eslint-disable-line react-hooks/exhaustive-deps -- buffers change with bufferVersion
  /** Seek from the song bar, and bring the timeline to the same spot. */
  const seekFromBar = useCallback((seconds: number) => {
    seek(seconds)
    const line = playheadLine.current, box = line?.closest<HTMLElement>('[aria-label="Timeline"]')
    if (line && box) { const view = box.clientWidth - (parseFloat(line.style.left) || 0); box.scrollLeft = Math.max(0, seconds * zoom - view / 3) }
  }, [seek, zoom])
  const clipInfo = useMemo(() => {
    if (!selectedClip) return undefined
    const track = project.tracks.find((candidate) => candidate.id === selectedClip.trackId)
    const clip = track?.clips.find((candidate) => candidate.id === selectedClip.clipId)
    return track && clip ? { track, clip } : undefined
  }, [project, selectedClip])
  const armed = armedTrack(project)
  const bar = secondsPerBar(project.bpm, project.beatsPerBar)
  void bufferVersion

  const messages = (
    <>
      {needStems && (
        <div role="alert" className="flex flex-wrap items-center gap-4 rounded-2xl bg-primary/10 px-5 py-4">
          <p className="min-w-0 flex-1 basis-72 leading-7 text-foreground">This song was set up before Riffmancer kept Suno’s own files. Add its stems zip once, and they can be saved with your vocal.</p>
          <label className="btn-primary cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2">Add the stems<input type="file" multiple accept=".zip,audio/*" className="sr-only" data-testid="add-stems" onChange={(event) => { const files = [...(event.target.files ?? [])]; if (files.length) { setNeedStems(false); void saveSources(projectRef.current.id, files).then(() => exportAudio('sunoPack')) } }} /></label>
          <button type="button" onClick={() => setNeedStems(false)} className="min-h-11 text-sm font-bold text-foreground/70 hover:text-foreground">Not now</button>
        </div>
      )}
      {backToSuno && view === 'sing' && project.sing && !settingUp && <BackToSuno file={backToSuno.file} seconds={songSeconds(project)} reference={() => { const bands = project.tracks.filter((track) => track.kind === 'instrumental' && track.id !== project.sing?.guideId && track.id !== project.sing?.backingId), band = (bands.find((track) => /^drums?$/i.test(track.name)) ?? bands[0])?.clips[0]; return band ? engineRef.current?.buffers.get(activeTake(band).audioId)?.get() : undefined }} onClosed={() => setBackToSuno(undefined)} />}
      {error && <div role="alert" className="alert-error flex items-start justify-between gap-3"><span>{error}</span><button type="button" onClick={() => setError(undefined)} aria-label="Dismiss" className="text-red-200/70 hover:text-red-100">✕</button></div>}
      {(busy || notice) && <div role="status" className={view === 'sing' && project.sing && !settingUp ? 'pointer-events-none fixed inset-x-4 top-3 z-[60] mx-auto w-fit rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-background shadow-2xl' : 'rounded-2xl border border-primary/20 bg-primary/10 px-5 py-3 text-sm text-primary'}>{busy ?? notice}</div>}
    </>
  )
  // Stays at the top of the screen while you scroll, so Sing and Full Studio are always one click apart.
  const viewSwitch = (
    <div className="sticky z-50 -mx-2 flex flex-wrap items-center gap-3 rounded-2xl bg-background/85 px-2 py-1.5 backdrop-blur" style={{ top: 'calc(var(--nav-h, 64px) + 6px)' }} data-testid="view-switch">
    <div role="group" aria-label="Studio view" className="flex w-fit gap-1.5 rounded-2xl border border-foreground/15 bg-foreground/[0.06] p-1.5">
      {([['sing', '🎤', 'Sing', 'Words, record, takes by line'], ['full', '🎚️', 'Full Studio', 'Every track, clip and take']] as const).map(([id, icon, label, hint]) => (
        <button key={id} type="button" aria-pressed={view === id} aria-label={label} disabled={recording} onClick={() => setView(id)} title={hint}
          className={`flex items-center gap-2 rounded-xl px-4 py-2 text-left transition-colors disabled:opacity-50 ${view === id ? 'bg-foreground text-background' : id === 'full' ? 'text-primary ring-1 ring-primary/50 hover:bg-primary/15' : 'text-foreground/70 hover:text-foreground'}`}>
          <span aria-hidden className="text-lg">{icon}</span>
          <span><span className="block text-sm font-black sm:text-base">{label}</span><span className={`hidden text-[11px] font-semibold sm:block ${view === id ? 'text-background/70' : 'opacity-70'}`}>{hint}</span></span>
        </button>
      ))}
    </div>
    {undoBar}
    </div>
  )

  if (view === 'sing') {
    return (
      <div className="space-y-4 pb-24">
        {(!project.sing || settingUp) && <div className="mx-auto max-w-4xl">{viewSwitch}</div>}
        {messages}
        {!project.sing || settingUp ? (
          <>
            <SingSetup genre={project.genre} busy={busy} failed={error} handed={handed} onStart={(request) => void setUpSong(request)}
              shelf={<SongShelf disabled={Boolean(busy)} onOpened={() => { stopRef.current(); onReopen() }} />}
              onStop={project.sing && <button type="button" onClick={() => setSettingUp(false)} className="mt-4 text-sm font-bold text-primary underline underline-offset-4">Back to {project.name}</button>} />
          </>
        ) : (
          <SingStage
            switcher={viewSwitch}
            project={project}
            lines={lyricsView.report.lines}
            times={lyricsView.times}
            playing={playing}
            recording={recording}
            busy={busy}
            micLevel={levels.mic}
            micOpen={micOpen}
            canUndo={undoTakes.length > 0}
            undoIsFix={Boolean(undoTakes.at(-1)?.sound)}
            canRedo={redoTakes.length > 0}
            redoIsFix={Boolean(redoTakes.at(-1)?.sound || redoTakes.at(-1)?.picked)}
            onRedo={redoTake}
            exported={sameParts(exportedMix, mixParts(project))}
            onBackToSuno={() => setBackToSuno({})}
            getPosition={getPosition}
            getPitch={getPitch}
            onTogglePlay={togglePlay}
            onToggleRecord={toggleRecord}
            onRestartRecord={() => void restartRecord()}
            onSeek={seek}
            onPlayFrom={playFrom}
            onWords={addWords}
            onTimes={(times, estimated, words) => update((current) => ({ ...current, lyrics: { ...(current.lyrics ?? emptyLyrics()), times }, sing: current.sing && { ...current.sing, ...(estimated === undefined ? {} : { timesEstimated: estimated }), ...(words === undefined ? {} : { words: words ?? undefined }) } }))}
            onAlign={alignCurrentVoice}
            onAlignMine={alignMyVoice}
            onFullStudio={openFullHere}
            onSingOn={singOn}
            onAddLead={addLead}
            onAddHarmony={addHarmony}
            onPreviewGuide={(time) => void previewGuide(time)}
            onTranscribe={transcribeCurrentVoice}
            onApplyTranscript={applyTranscript}
            onRestoreTranscript={restoreTranscript}
            onTrack={onTrack}
            onChain={(id, changes) => update((current) => updateChain(current, id, changes))}
            onLatency={(latencyMs) => update((current) => ({ ...current, latencyMs }))}
            onMicCheck={() => void checkMic()}
            onUndo={undoTake}
            undoIsPick={Boolean(undoTakes.at(-1)?.picked)}
            lineAsk={lineAsk}
            onLines={() => { const track = voiceTrack(projectRef.current); if (track) void scoreTakes(track.id).finally(() => setBusy(undefined)) }}
            onChooseTake={chooseTake}
            onPreviewTake={(line, id) => void previewTake(line, id)}
            onShortlist={shortlistTake}
            onDeleteTake={deleteTake}
            onUseShortlist={buildShortlist}
            onBest={() => void pickBest()}
            onDropTakes={dropTakes}
            onRedoLine={redoLine}
            onRecordRange={recordRange}
            onPlayLine={playLine}
            onPracticeLine={practiceLine}
            practicing={project.loop.on ? practicing : undefined}
            onLineWords={changeWords}
            onPolishChoruses={() => void polishMyChoruses()}
            canTrimChorus={canTrimChorus}
            onCloneChorus={cloneChorus}
            onAuditionChorus={(region, source) => void auditionChorus(region, source)}
            onFinish={(amount) => void handleVocal({ kind: 'finish', amount })}
            onAnalyzeSections={() => void analyzeSectionSound()}
            onCheckSound={checkSectionSound}
            onSuggestSound={suggestSound}
            requestedSuggestion={requestedSuggestion}
            onSuggestionSeen={clearRequestedSuggestion}
            onSections={(sectionFx) => {
              const track = voiceTrack(projectRef.current)
              if (!track || busy || engineRef.current?.isRecording) return
              rememberFix(track)
              projectRef.current = updateTrack(projectRef.current, track.id, { sectionFx })
              setProject(projectRef.current)
            }}
            onSound={(changes) => {
              const track = voiceTrack(projectRef.current)
              if (!track?.chain || engineRef.current?.isRecording || busy) return
              rememberFix(track)
              projectRef.current = updateChain(projectRef.current, track.id, changes)
              setProject(projectRef.current)
            }}
            onPolish={() => {
              const track = voiceTrack(projectRef.current)
              if (!track?.chain || !track.clips.length || engineRef.current?.isRecording || busy) return
              rememberFix(track)
              projectRef.current = updateChain(projectRef.current, track.id, studioPolish(track.chain))
              setProject(projectRef.current)
              void handleVocal({ kind: 'finish', amount: 'tight' })
            }}
            onCompare={compare}
            onOriginal={() => { void stop(); goBackToOriginal() }}
            onExport={(what) => void exportAudio(what)}
            onOtherSong={() => { void stop(); setSettingUp(true) }}
            onKey={(semitones) => void moveKey(semitones)}
            onFreshCopy={copyForKey}
            shape={shape}
          />
        )}
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {viewSwitch}
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className={EYEBROW}>Studio · vocal booth</p>
          <div className="group relative mt-1 flex max-w-xl items-center">
            <input value={project.name} onChange={(event) => setProject((current) => ({ ...current, name: event.target.value }))} aria-label="Session name" title="Click to rename this session" className={`w-full rounded-xl border border-transparent bg-transparent px-2 py-0.5 -mx-2 ${PAGE_TITLE} transition hover:border-foreground/15 hover:bg-surface/40 focus:border-primary/60 focus:bg-surface/70 focus:outline-none`} />
            <span aria-hidden="true" className="pointer-events-none ml-1 text-base text-foreground/30 transition group-hover:text-primary">✎</span>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/55">Import your instrumental, arm a track, put on headphones, and record. Takes stack, effects stay editable, everything saves in this browser.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">
            Genre
            <VisualSelect art="vocal" value={project.genre} onChange={(event) => { setCurrentGenre(event.target.value); update((current) => setGenre(current, event.target.value)) }} aria-label="Session genre" className="ml-2 rounded-full border border-foreground/15 bg-background px-3 py-1.5 text-sm font-semibold normal-case tracking-normal text-foreground">
              {GENRES.map((genre) => <option key={genre.id} value={genre.id}>{genre.name}</option>)}
            </VisualSelect>
          </label>
          <button type="button" onClick={() => fileInput.current?.click()} className="btn-primary flex items-center gap-2"><UploadIcon width={16} height={16} />Import instrumental</button>
          <input ref={fileInput} type="file" accept="audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aif,.aiff" multiple hidden onChange={(event) => { const files = Array.from(event.target.files ?? []); event.target.value = ''; if (files.length) void importFiles(files) }} />
          <button type="button" onClick={newSession} className="rounded-full border border-foreground/15 px-4 py-2 text-xs font-bold uppercase tracking-wider text-foreground/60 hover:border-foreground/40 hover:text-foreground">New session</button>
        </div>
      </section>

      {/* Transport */}
      <section className="z-30 flex sm:sticky sm:top-[68px] flex-wrap items-center gap-3 rounded-3xl border border-foreground/10 bg-surface/95 p-3 backdrop-blur sm:p-4">
        <PlayButton playing={playing} onClick={togglePlay} label="Play" />
        <button type="button" onClick={toggleRecord} aria-label={recording ? 'Stop recording' : 'Record'} aria-pressed={recording} disabled={!armed && !recording} title={armed ? `Record onto ${armed.name} (R)` : 'Arm a vocal track first'} className={`grid h-12 w-12 place-items-center rounded-full border-2 transition disabled:opacity-40 ${recording ? 'animate-pulse border-red-400 bg-red-500 text-white' : 'border-red-500 text-red-400 hover:bg-red-500/15'}`}>
          <span className={`block ${recording ? 'h-4 w-4 rounded-sm bg-white' : 'h-5 w-5 rounded-full bg-red-500'}`} />
        </button>
        {recording && <button type="button" onClick={() => void restartRecord()} disabled={Boolean(busy)} className="rounded-full border border-red-500/50 px-3 py-2 text-xs font-bold text-red-300">Restart take</button>}
        <button type="button" onClick={() => seek(0)} aria-label="Back to start" className="rounded-full border border-foreground/15 px-3 py-2 text-xs font-bold text-foreground/60 hover:text-foreground">⏮</button>
        <span ref={clockRef} className="min-w-44 font-mono text-sm text-foreground/80" aria-live="off">0:00.0 · bar 1.1</span>
        <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-foreground/55">BPM
          <input type="number" min={50} max={240} value={project.bpm} onChange={(event) => { const bpm = Number(event.target.value); if (bpm >= 50 && bpm <= 240) update((current) => ({ ...current, bpm })) }} aria-label="Tempo" className="w-16 rounded-lg border border-foreground/15 bg-background px-2 py-1 font-mono text-sm text-foreground" />
        </label>
        <Toggle on={project.metronome} label="Click" onClick={() => update((current) => ({ ...current, metronome: !current.metronome }))} title="Metronome" />
        <label className="text-[11px] font-bold uppercase tracking-wider text-foreground/55">Count-in
          <VisualSelect art="vocal" value={project.countInBars} onChange={(event) => update((current) => ({ ...current, countInBars: Number(event.target.value) }))} aria-label="Count-in" className="ml-2 rounded-full border border-foreground/15 bg-background px-2 py-1 text-xs normal-case text-foreground">
            <option value={0}>Off</option><option value={1}>1 bar</option><option value={2}>2 bars</option>
          </VisualSelect>
        </label>
        <Toggle on={project.loop.on} label="Loop" onClick={() => handleAction({ type: 'loop', on: !project.loop.on })} title="Loop a region; recording in a loop makes one take per pass" />
        {project.loop.on && (
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-foreground/55">Bars
            <input type="number" min={1} value={Math.round(project.loop.start / bar) + 1} onChange={(event) => { const start = Math.max(0, (Number(event.target.value) - 1) * bar); update((current) => ({ ...current, loop: { ...current.loop, start, end: Math.max(start + bar, current.loop.end) } })) }} aria-label="Loop start bar" className="w-12 rounded-lg border border-foreground/15 bg-background px-1.5 py-1 font-mono text-xs text-foreground" />
            to
            <input type="number" min={2} value={Math.round(project.loop.end / bar) + 1} onChange={(event) => { const end = Math.max(bar, (Number(event.target.value) - 1) * bar); update((current) => ({ ...current, loop: { ...current.loop, end: Math.max(current.loop.start + bar, end) } })) }} aria-label="Loop end bar" className="w-12 rounded-lg border border-foreground/15 bg-background px-1.5 py-1 font-mono text-xs text-foreground" />
          </span>
        )}
        <div className="ml-auto flex items-center gap-4">
          <LevelMeter db={levels.mic} label="Mic" />
          <LevelMeter db={levels.master} label="Out" />
          <button type="button" onClick={() => setShowSettings((value) => !value)} aria-expanded={showSettings} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/60 hover:text-foreground">Settings</button>
        </div>
        {showSettings && (
          <div className="grid w-full gap-4 border-t border-foreground/10 pt-3 sm:grid-cols-3">
            <Slider label="Latency fix" value={project.latencyMs} min={0} max={400} step={1} display={`${project.latencyMs} ms`} onChange={(latencyMs) => update((current) => ({ ...current, latencyMs }))} hint="Shifts new takes earlier to make up for audio delay. Raise it if takes land late." />
            <label className="block text-[11px] font-bold uppercase tracking-wider text-foreground/55">Microphone
              <VisualSelect art="vocal" value={deviceId ?? ''} onFocus={() => { void navigator.mediaDevices?.enumerateDevices?.().then((list) => setDevices(list.filter((device) => device.kind === 'audioinput'))).catch(() => undefined) }} onChange={async (event) => { const id = event.target.value || undefined; setDeviceId(id); const engine = engineRef.current; if (engine) { engine.closeMic(); try { await engine.openMic(id) } catch (reason) { setError(micError(reason)) } } }} className="mt-1 w-full rounded-xl border border-foreground/15 bg-background px-3 py-2 text-sm normal-case tracking-normal text-foreground">
                <option value="">Default input</option>
                {devices.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || `Input ${index + 1}`}</option>)}
              </VisualSelect>
            </label>
            <Slider label="Zoom" value={zoom} min={6} max={120} step={1} display={`${zoom} px/s`} onChange={setZoom} />
            <p className="text-xs leading-5 text-foreground/45 sm:col-span-3">Wear wired headphones: speakers bleed into the mic and Bluetooth adds a lot of delay. Monitoring (🎧) lets you hear your voice with effects; turn it off if the delay bothers you. Space plays and stops, R records.</p>
          </div>
        )}
        <SongBar getPosition={getPosition} duration={songLength} sections={songParts} shape={barShape} loop={project.loop.on ? { start: project.loop.start, end: project.loop.end } : undefined} onSeek={seekFromBar} disabled={recording} volume={listenVolume} onVolume={setListenVolume} />
        {karaoke && <KaraokeStrip lines={karaoke.lines} times={karaoke.times} getPosition={getPosition} guides={karaoke.guides} />}
      </section>

      {messages}
      {!audioReady && project.tracks.every((track) => !track.clips.length) && (
        <section className="grid gap-4 rounded-3xl border border-dashed border-foreground/15 bg-foreground/[0.015] p-6 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-center">
          <img src="/riffmancer-emblem.webp" width={120} height={120} alt="" className="emblem mx-auto hidden w-28 rounded-2xl sm:block" />
          <ol className="space-y-1.5 text-sm text-foreground/70">
            <li><strong className="text-foreground">1. Import</strong> your instrumental (a song Fret generated in Create, stems split in Player — or, optionally, an MP3/WAV from elsewhere like Suno). Only import songs you have the rights to use.</li>
            <li><strong className="text-foreground">2. Pick your genre</strong> above. Every vocal track gets that genre's chain.</li>
            <li><strong className="text-foreground">3. Record:</strong> headphones on, hit ● (or R). You get a count-in, then sing. Record again at the same spot to stack takes.</li>
            <li><strong className="text-foreground">4. Export</strong> the mix, stems, or a DAW export pack (mix + stems + lyrics + README) for Ableton, FL Studio, Audacity, GarageBand, Reaper and every other DAW.</li>
          </ol>
        </section>
      )}

      <SingAlong
        onEditLyrics={showLyrics}
        lyrics={project.lyrics?.text ?? ''}
        genre={project.genre}
        durationSeconds={length}
        times={lyricsView.times}
        timing={lyricsTiming}
        getSeconds={() => (engineRef.current && (engineRef.current.playing || engineRef.current.isRecording) ? engineRef.current.position : playheadRef.current)}
      />
      {project.tracks.some((track) => track.kind === 'instrumental' && track.clips.length) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-secondary/30 bg-secondary/5 px-4 py-2 text-xs">
          <span className="font-black uppercase tracking-wider text-secondary">🎙️ Karaoke</span>
          {!project.tracks.some((track) => DERIVED.test(track.name)) && <button type="button" onClick={() => void muteVocals()} disabled={Boolean(busy)} className="rounded-full bg-secondary px-3 py-1.5 font-black text-background disabled:opacity-40">Mute the song's vocals</button>}
          <button type="button" onClick={pickPresetsNow} className="btn-outline btn-sm">✨ Fret, pick my presets</button>
          <span className="text-foreground/50">{project.tracks.some((track) => DERIVED.test(track.name)) ? 'Vocals muted. Lyrics follow along by the record button; record a take, then let Fret pick presets for your voice.' : 'Uploaded a full song? Mute its vocals and sing over it with your lyrics on screen.'}</span>
        </div>
      )}
      <Timeline
        project={project}
        buffers={buffers.current}
        pixelsPerSecond={zoom}
        length={length}
        selectedTrackId={selectedTrack?.id}
        selectedClipId={selectedClip?.clipId}
        playheadRef={playheadLine}
        onSeek={seek}
        onSelectTrack={(id) => { setSelectedTrackId(id); setSelectedClip(undefined); if (!engineRef.current?.isRecording && projectRef.current.tracks.find((track) => track.id === id)?.kind === 'vocal') update((current) => armOnly(current, id)) }}
        onSelectClip={(trackId, clipId) => { setSelectedTrackId(trackId); setSelectedClip({ trackId, clipId }) }}
        songDuration={projectDuration(project)}
        onArrangementEdit={applyArrangement}
        onUndoArrangement={undoArrangement}
        canUndoArrangement={arrangementUndo.at(-1)?.projectId === project.id}
        onTrimClip={(trackId, clipId, edges) => update((current) => trimClip(current, trackId, clipId, edges))}
        onTrack={onTrack}
        onRemoveTrack={onRemoveTrack}
        onClipAction={recording ? undefined : onClipAction}
        copiedClip={copied?.label}
        onPasteClip={recording ? undefined : pasteAt}
        focus={timelineFocus}
      />
      <div className="flex flex-wrap items-center gap-2">
        <VisualSelect art="vocal" value={addRole} onChange={(event) => setAddRole(event.target.value as VocalRole)} aria-label="New track type" className="rounded-full border border-foreground/15 bg-background px-3 py-2 text-xs font-bold text-foreground">
          {(Object.keys(ROLE_NAMES) as VocalRole[]).map((role) => <option key={role} value={role}>{ROLE_NAMES[role]}</option>)}
        </VisualSelect>
        <button type="button" onClick={() => addTrack(addRole)} disabled={project.tracks.length >= MAX_TRACKS} className="btn-outline">+ Add vocal track</button>
        {project.sing && mixedBand(project) && (splitNeedsFiles
          ? <label className="btn-outline cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2" title="The stems from Suno weren't kept with this song. Add the zip once.">Add the stems zip to split the band<input type="file" multiple accept=".zip,audio/*" className="sr-only" onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ''; if (files.length) void splitBand(files) }} /></label>
          : <button type="button" onClick={() => void splitBand()} disabled={recording || Boolean(busy)} className="btn-outline" title="Swap the one Band track for a track per instrument (drums, bass, guitar…), from Suno's stems. It sounds the same; you can edit each one.">Split the band into stems</button>)}
        <span className="text-xs text-foreground/40">Select clips or whole bars above. Click a clip to choose its take.</span>
        <span className="ml-auto flex gap-2">
          <Menu label="Export" items={[
            { label: 'Mix (WAV)', hint: 'One stereo file of the whole song', onClick: () => void exportAudio('mix'), disabled: Boolean(busy) },
            { label: 'Stems (zip)', hint: 'A WAV per track, lined up at bar 1', onClick: () => void exportAudio('stems'), disabled: Boolean(busy) },
            { label: 'Pack for any DAW', hint: 'Mix, stems, lyrics and a README for Ableton, FL Studio, GarageBand, Reaper, BandLab and more', onClick: () => void exportAudio('dawPack'), disabled: Boolean(busy) },
            { label: 'Check my mix', hint: 'Finds what to fix, and writes the message for Suno Studio', onClick: openMixCheck, disabled: Boolean(busy) || recording },
            { label: 'Open it in a DAW', hint: 'Free and paid ones, and how to bring your files in', onClick: openDaws },
          ]} />
        </span>
      </div>

      <div role="tablist" aria-label="Studio panels" className="flex flex-wrap gap-2 border-b border-foreground/10 pb-3">
        {STUDIO_PANELS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={panel === id} onClick={() => setPanel(id)}
            className={`rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider transition ${panel === id ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/65 hover:text-foreground'}`}>
            {label}
          </button>
        ))}
      </div>

      {panel === 'lyrics' && <div id="lyrics" className="scroll-mt-40">
        <LyricsPanel
          lyrics={lyrics}
          dict={lyricsDict}
          report={lyricsView.report}
          times={lyricsView.times}
          guides={lyricsView.guides}
          guide={guide}
          getInstrumental={getInstrumental}
          onTempo={(bpm) => update((current) => ({ ...current, bpm }))}
          bpm={project.bpm}
          beatsPerBar={project.beatsPerBar}
          genreId={project.genre}
          onChange={(next) => update((current) => ({ ...current, lyrics: next }))}
          getPosition={getPosition}
          playing={playing}
          onPlayFrom={playFrom}
          request={lyricsRequest}
        />
      </div>}

      {clipInfo && (
        <Panel title={`Takes · ${clipInfo.track.name} at bar ${barBeat(clipInfo.clip.start, project.bpm, project.beatsPerBar)}`} actions={<button type="button" onClick={() => { update((current) => removeClip(current, clipInfo.track.id, clipInfo.clip.id)); setSelectedClip(undefined) }} className="rounded-full border border-red-500/40 px-3 py-1.5 text-xs font-bold text-red-300 hover:bg-red-500/15">Delete clip</button>}>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {clipInfo.clip.takes.map((take) => {
              const active = activeTake(clipInfo.clip).id === take.id
              return (
                <li key={take.id} className={`flex items-center gap-3 rounded-2xl border px-3 py-2 ${active ? 'border-primary bg-primary/10' : 'border-foreground/10'}`}>
                  <button type="button" aria-pressed={active} onClick={() => update((current) => setActiveTake(current, clipInfo.track.id, clipInfo.clip.id, take.id))} className="flex-1 text-left">
                    <span className="block text-sm font-bold text-foreground">{active ? '★ ' : ''}{take.name}</span>
                    <span className="block font-mono text-[11px] text-foreground/45">{clock(take.duration)}</span>
                  </button>
                  <button type="button" onClick={() => { seek(clipInfo.clip.start); void play() }} className="rounded-full border border-foreground/15 px-2.5 py-1 text-[11px] font-bold text-foreground/60 hover:text-foreground" aria-label={`Play from ${take.name}`} disabled={!active}>▶</button>
                  <button type="button" onClick={() => update((current) => removeTake(current, clipInfo.track.id, clipInfo.clip.id, take.id))} className="rounded-full px-2 py-1 text-xs text-foreground/40 hover:bg-red-500/20 hover:text-red-200" aria-label={`Delete ${take.name}`}>✕</button>
                </li>
              )
            })}
          </ul>
          {clipInfo.track.chain && (() => {
            const take = activeTake(clipInfo.clip)
            const buffer = buffers.current.get(take.audioId)
            const open = coach?.takeId === take.id
            return (
              <div className="mt-3 space-y-2">
                {!open && buffer && (
                  <button type="button" onClick={() => {
                    setCoach({ takeId: take.id })
                    window.setTimeout(() => setCoach({ takeId: take.id, report: analyzeVocalTake(buffer.getChannelData(0), buffer.sampleRate, { genreId: project.genre }) }), 30)
                  }} className="rounded-full border border-secondary/50 px-3 py-1.5 text-xs font-bold text-secondary hover:bg-secondary hover:text-background">How did I do? (★ {take.name})</button>
                )}
                {open && !coach.report && <p role="status" className="text-xs text-foreground/55">Listening to {take.name}…</p>}
                {open && coach.report && (
                  <TakeCoachCard
                    report={coach.report}
                    takeName={take.name}
                    appliedId={coach.applied}
                    onClose={() => setCoach(undefined)}
                    onApply={(recipe) => {
                      update((current) => updateChain(current, clipInfo.track.id, recipeToStudioChain(recipe)))
                      setCoach({ ...coach, applied: recipe.id })
                      setNotice(`${recipe.label} is on ${clipInfo.track.name}. Fine-tune it under Voice.`)
                    }}
                  />
                )}
              </div>
            )
          })()}
          <p className="mt-3 text-xs text-foreground/45">The ★ take plays. Record again starting at this clip's position to add more takes, or turn on Loop to record several in a row. To comp, split the clip and pick a different ★ take for each part.</p>
          <div className="mt-4 grid gap-3 rounded-2xl border border-foreground/10 bg-background/40 p-3 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]" data-testid="clip-edit">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setNotice(editClip({ type: 'edit', op: 'split' }))} className="rounded-full border border-primary/50 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/10" title="Cut the clip in two at the playhead">✂ Split at playhead</button>
              <button type="button" onClick={() => setNotice(editClip({ type: 'edit', op: 'trimStart' }))} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/70 hover:text-foreground" title="Cut off everything before the playhead">Start here</button>
              <button type="button" onClick={() => setNotice(editClip({ type: 'edit', op: 'trimEnd' }))} className="rounded-full border border-foreground/15 px-3 py-1.5 text-xs font-bold text-foreground/70 hover:text-foreground" title="Cut off everything after the playhead">End here</button>
              <span className="w-full font-mono text-[11px] text-foreground/45">Plays {clock(clipLength(clipInfo.clip))} · drag the clip's edges to trim</span>
            </div>
            <Slider label="Fade in" value={clipInfo.clip.fadeIn ?? 0} min={0} max={Math.min(4, clipLength(clipInfo.clip))} step={0.01} display={`${(clipInfo.clip.fadeIn ?? 0).toFixed(2)} s`} onChange={(fadeIn) => update((current) => setClipFades(current, clipInfo.track.id, clipInfo.clip.id, { fadeIn }))} />
            <Slider label="Fade out" value={clipInfo.clip.fadeOut ?? 0} min={0} max={Math.min(4, clipLength(clipInfo.clip))} step={0.01} display={`${(clipInfo.clip.fadeOut ?? 0).toFixed(2)} s`} onChange={(fadeOut) => update((current) => setClipFades(current, clipInfo.track.id, clipInfo.clip.id, { fadeOut }))} />
          </div>
        </Panel>
      )}

      {panel === 'voice' && selectedTrack && (
        <FxPanel
          track={selectedTrack}
          genre={project.genre}
          onPreset={(id) => update((current) => applyPreset(current, selectedTrack.id, id))}
          onChange={(changes) => update((current) => updateChain(current, selectedTrack.id, changes))}
          onTune={(amount) => setNotice(setTune(selectedTrack.id, amount))}
          tuning={tuning}
          matching={matching}
          matchAudio={matchAudio}
          onMatching={(open) => { setMatching(open); if (!open) setMatchAudio(undefined) }}
          onMatchSave={(name, match) => {
            const preset = saveUserPreset(name, match.chain, `Copied from a song (an estimate): ${match.description}.`)
            update((current) => applyPreset(current, selectedTrack.id, preset.id))
            setNotice(`Saved "${preset.name}" under Your presets and put it on ${selectedTrack.name}. It's an estimate, so trust your ears and tweak.`)
          }}
        />
      )}
      {panel === 'master' && <MasterPanel
        project={project}
        onPreset={(id) => update((current) => applyMasterPreset(current, id))}
        onChange={(changes) => update((current) => ({ ...current, masterPresetId: 'custom', master: { ...current.master, ...changes } }))}
        onVolume={(masterVolume) => update((current) => ({ ...current, masterVolume }))}
      />}
      <p className="pb-4 text-center text-xs text-foreground/35">Coming next: automation, an arrangement view, and key/BPM detection.</p>
    </div>
  )
}
