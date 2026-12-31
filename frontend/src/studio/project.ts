import { defaultPresetFor, getMasterPreset, getVocalPreset, MASTER_PRESETS, type MasterChain, type VocalChain, type VocalPreset } from './presets'

/**
 * The Studio's project model. Plain data and pure functions so it can be saved, tested, and
 * driven by Fret. Audio lives elsewhere, referenced by `audioId`.
 */

import type { BeatMap, KeyScale, Voice } from '../lyrics/guide'
import { tuneSignature, type TuneSettings } from './tune/tune'
import type { SectionFx } from './analysis/sectionFx'
import type { AutoPoint } from './automation'
import type { KnownWords, VoiceNote } from './voiceNotes'
import type { LyricBackup } from './vocalTranscript'

export interface Take {
  id: string
  /** Key of the audio in local storage. Original audio is never changed after it's stored. */
  audioId: string
  /** The recording as it came from the mic, once `audioId` is a copy with the noise taken out. */
  original?: string
  duration: number
  name: string
  createdAt: number
  /** A pitch-corrected copy, made for the track's tune settings with this signature. */
  tuned?: { audioId: string; signature: string }
}

export interface Clip {
  id: string
  /** Start position on the timeline in seconds. */
  start: number
  /** Seconds skipped at the start of the take. */
  offset: number
  takes: Take[]
  activeTakeId: string
  /** Seconds the clip plays (trimmed end). Missing: to the end of the take. */
  length?: number
  /** Fade in and out, in seconds. */
  fadeIn?: number
  fadeOut?: number
  /** Muted: stays on the track but makes no sound, in playback or exports. */
  muted?: boolean
}

/** How one take did on one line. Pitch and timing are compared with the original singer's melody, which is an estimate. */
export interface LineScore {
  /** What it was measured against, so moving a line makes it stale. */
  key: string
  /** 0-100. */
  points: number
  /** Share of the line that was sung at all, 0-1. */
  sung: number
  inTune?: number
  /** Seconds behind the melody (negative: ahead). */
  late?: number
  noisy?: boolean
  clipped?: boolean
}

/** One recording over the song, kept even when another take of its lines is the one that plays. */
export interface Pass {
  /** Where the take's first sample sits in the song; below zero when it was moved earlier than the start. */
  start: number
  take: Take
  /** Recorded to redo just this line. */
  only?: number
  /** The words that were on screen, per line, so takes of old words can be told apart. */
  words?: Record<number, string>
  scores?: Record<number, LineScore>
  /** Lines this take was deleted from: it no longer shows or plays there. */
  dropped?: number[]
}

export type TrackKind = 'instrumental' | 'vocal'
export type VocalRole = VocalPreset['role']

export interface Track {
  id: string
  name: string
  kind: TrackKind
  role: VocalRole
  /** Fader in dB. */
  volume: number
  /** -1 (left) to 1 (right). */
  pan: number
  mute: boolean
  solo: boolean
  armed: boolean
  /** Hear yourself through the effects while armed. */
  monitor: boolean
  presetId: string
  /** Effects chain. Instrumental tracks have none (they play as imported). */
  chain: VocalChain | null
  /** Optional guide-derived section effects. */
  sectionFx?: SectionFx[]
  clips: Clip[]
  /** Pitch correction. Off when missing. */
  tune?: TuneSettings
  /** Volume automation (dB on top of the fader), sorted by time. */
  automation?: AutoPoint[]
  /** Shown together under one folding row in Full Studio, such as a song's band stems. */
  group?: string
  /** On a harmony track: which harmony the pitch lane shows. */
  harmony?: import('./harmony').HarmonyKind
  /** Every take sung over the song. `clips` holds the lines picked from them. */
  passes?: Pass[]
  /** One finished recording made from the picked lines (studio/finish). It plays while `on` and while the lines it was made from haven't changed. */
  finish?: { audioId: string; duration: number; amount: 'light' | 'medium' | 'tight' | 'singer'; on: boolean; key: string; said: string[] }
  /** Your sound from before the first Finish or Fret fix, kept with the song so one button can bring it back after a reload. */
  original?: OriginalSound
  /** Lines where you chose the take yourself (line → take id); the rest are picked for you. */
  picks?: Record<number, string>
  /** User-shortlisted take IDs per lyric line. All recordings remain available. */
  lineShortlist?: Record<number, string[]>
  /** Part of your main vocals. Lead tracks are unless switched off; any other vocal track can be switched on. */
  main?: boolean
}

export interface LoopRegion {
  on: boolean
  start: number
  end: number
}

/** The song's words, for the lyrics helper and karaoke. */
export interface StudioLyrics {
  text: string
  /** Tapped start time (seconds) per sung line; null where not tapped. */
  times: (number | null)[]
  /** Auto timing starts on this bar (1-based). */
  startBar: number
  /** Show the karaoke strip by the transport. */
  karaoke: boolean
  /** Singing guide: key, the singer's range, guide notes on/off, and what was heard in the beat. */
  guide?: LyricsGuideSettings
}

export interface LyricsGuideSettings {
  root: number
  scale: KeyScale
  voice: Voice
  /** Play the suggested melody softly while the song plays. */
  notes: boolean
  map?: BeatMap
}

export const emptyLyrics = (): StudioLyrics => ({ text: '', times: [], startBar: 1, karaoke: false })

export interface StudioProject {
  id: string
  name: string
  genre: string
  bpm: number
  beatsPerBar: number
  tracks: Track[]
  masterPresetId: string
  master: MasterChain
  masterVolume: number
  loop: LoopRegion
  countInBars: number
  metronome: boolean
  /** Recording latency compensation in milliseconds. */
  latencyMs: number
  /**
   * The song's words. `text` is plain text and may carry [Section] headers (the
   * sing-along view estimates placement from them); times/karaoke/guide are the
   * lyrics panel's. Older projects saved this as a plain string — migrateProject
   * wraps that into { ...emptyLyrics(), text }.
   */
  lyrics?: StudioLyrics
  /** Preset copied from the original singer when a song's vocals were split off. */
  referencePresetId?: string
  /** Set when this session is for singing over a finished song (sing mode). */
  sing?: { guideId?: string; backingId?: string; songId?: string; /** The same song on Learn (rehearse/store). */ rehearsalId?: string; timesEstimated?: boolean; /** The ready-made song (sample/). It isn't in anyone's Suno account. */ sample?: boolean; /** Semitones from the key it came in. The recordings' `original` is the untouched audio. */ key?: number; /** Measured word starts, line by line. */ words?: KnownWords[]; notes?: VoiceNote[]; /** The song's own words for lines you changed. The AI singer still sings these. */ was?: Record<number, string>; /** Previous guide before applying a reviewed vocal transcript. */ lyricBackup?: LyricBackup }
  updatedAt: number
}

export const MAX_TRACKS = 16

export const ROLE_NAMES: Record<VocalRole, string> = {
  lead: 'Lead vocal',
  double: 'Double',
  'ad-lib': 'Ad-libs',
  scream: 'Screams',
  gang: 'Gang vocals',
  harmony: 'Harmony',
  fx: 'Vocal FX',
}

export function newId(prefix = 'id'): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
  return `${prefix}-${random}`
}

const GENRE_BPM: Record<string, number> = { 'post-punk': 142, metal: 160, punk: 180, 'drum-and-bass': 174, reggaeton: 95, darkwave: 128, ebm: 136, darksynth: 110, phonk: 140, norteno: 120, shoegaze: 94, 'boom-bap': 90, house: 124, 'metal-thrash': 190, 'metal-death': 210, 'metal-black': 190, 'metal-doom': 65, 'metal-metalcore': 165, 'metal-djent': 145, 'metal-nu': 110, 'metal-groove': 125, 'metal-heavy': 135, 'metal-power': 185 }

/**
 * How late a vocal chain is, in seconds: each of its two compressors looks 6 ms ahead, which browsers do
 * by holding the sound back that long.
 */
export const CHAIN_DELAY = 0.012

/** When to start a clip so that it's heard on time: a track with a chain starts early by what the chain adds. */
export function clipTiming(track: Pick<Track, 'chain'>, clip: Pick<Clip, 'start' | 'offset'>, length: number): { at: number; offset: number; length: number } {
  if (!track.chain) return { at: clip.start, offset: clip.offset, length }
  // Nothing plays before the song starts, so there the first 12 ms of the clip are skipped instead.
  const at = Math.max(0, clip.start - CHAIN_DELAY), skipped = Math.max(0, CHAIN_DELAY - clip.start)
  return { at, offset: clip.offset + skipped, length: Math.max(0.01, length - skipped) }
}

export function createProject(genre = 'post-punk'): StudioProject {
  const masterPreset = MASTER_PRESETS.find((preset) => preset.genre === genre) ?? MASTER_PRESETS[0]
  const project: StudioProject = {
    id: newId('project'),
    name: 'Untitled session',
    genre,
    bpm: GENRE_BPM[genre] ?? 120,
    beatsPerBar: 4,
    tracks: [],
    masterPresetId: masterPreset.id,
    master: { ...masterPreset.chain },
    masterVolume: 0,
    loop: { on: false, start: 0, end: 8 },
    countInBars: 1,
    metronome: true,
    latencyMs: 0,
    lyrics: emptyLyrics(),
    updatedAt: Date.now(),
  }
  return addVocalTrack(project, 'lead')
}

export function addVocalTrack(project: StudioProject, role: VocalRole = 'lead'): StudioProject {
  if (project.tracks.length >= MAX_TRACKS) return project
  const preset = defaultPresetFor(project.genre, role)
  const sameRole = project.tracks.filter((track) => track.kind === 'vocal' && track.role === role).length
  const track: Track = {
    id: newId('track'),
    name: sameRole ? `${ROLE_NAMES[role]} ${sameRole + 1}` : ROLE_NAMES[role],
    kind: 'vocal',
    role,
    volume: role === 'lead' || role === 'scream' ? 0 : -4,
    pan: role === 'double' || role === 'harmony' ? (sameRole % 2 === 0 ? -0.5 : 0.5) : 0,
    mute: false,
    solo: false,
    // The first vocal track is armed so "record" just works.
    armed: !project.tracks.some((existing) => existing.armed),
    monitor: false,
    presetId: preset.id,
    chain: { ...preset.chain },
    clips: [],
  }
  return touch({ ...project, tracks: [...project.tracks, track] })
}

/** Adds an imported instrumental (or a stem) as its own track, placed at the start of the song. */
export function addInstrumentalTrack(project: StudioProject, name: string, audioId: string, duration: number): StudioProject {
  if (project.tracks.length >= MAX_TRACKS) return project
  const take: Take = { id: newId('take'), audioId, duration, name, createdAt: Date.now() }
  const track: Track = {
    id: newId('track'),
    name,
    kind: 'instrumental',
    role: 'lead',
    volume: -3,
    pan: 0,
    mute: false,
    solo: false,
    armed: false,
    monitor: false,
    presetId: 'none',
    chain: null,
    clips: [{ id: newId('clip'), start: 0, offset: 0, takes: [take], activeTakeId: take.id }],
  }
  // Instrumentals sit above the vocals.
  const firstVocal = project.tracks.findIndex((existing) => existing.kind === 'vocal')
  const tracks = [...project.tracks]
  tracks.splice(firstVocal === -1 ? tracks.length : firstVocal, 0, track)
  return touch({ ...project, tracks })
}

export function updateTrack(project: StudioProject, trackId: string, changes: Partial<Track>): StudioProject {
  let tracks = project.tracks.map((track) => (track.id === trackId ? { ...track, ...changes } : track))
  // Only one track records at a time.
  if (changes.armed) tracks = tracks.map((track) => (track.id === trackId ? track : { ...track, armed: false, monitor: false }))
  return touch({ ...project, tracks })
}

/** The parts of a vocal track that Finish and Fret's fixes change. The takes are never among them. */
export type SoundSnapshot = Pick<Track, 'chain' | 'tune' | 'volume' | 'presetId' | 'sectionFx'>
export type OriginalSound = SoundSnapshot & { savedAt: number }
export const soundOf = (track: Track): SoundSnapshot => ({ chain: track.chain, tune: track.tune, volume: track.volume, presetId: track.presetId, sectionFx: track.sectionFx })

/** Keeps the track's sound as it is now, unless an older one is kept already: call it just before a fix changes the sound. */
export function keepOriginal(project: StudioProject, trackId: string, now = Date.now()): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track || track.original) return project
  return updateTrack(project, trackId, { original: { ...soundOf(track), savedAt: now } })
}

const sameSound = (a: SoundSnapshot, b: SoundSnapshot) => JSON.stringify([a.chain, a.tune, a.volume, a.presetId, a.sectionFx]) === JSON.stringify([b.chain, b.tune, b.volume, b.presetId, b.sectionFx])

/** Whether "Back to my original" would change anything: a finished vocal that's playing, or a sound that's moved away from the kept one. */
export const canGoBack = (track: Track) => Boolean((track.finish?.on && finishFits(track)) || (track.original && !sameSound(track.original, soundOf(track))))

/** Your takes as you sang them, with the sound you had before any fixes. The finished vocal and the kept sound stay, so you can switch back or go back again. */
export function backToOriginal(project: StudioProject, trackId: string): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track) return project
  const { original, finish } = track
  const sound: Partial<Track> = original ? { chain: original.chain, tune: original.tune, volume: original.volume, presetId: original.presetId, sectionFx: original.sectionFx } : {}
  return updateTrack(project, trackId, { ...sound, mute: false, ...(finish ? { finish: { ...finish, on: false } } : {}) })
}

export function removeTrack(project: StudioProject, trackId: string): StudioProject {
  return touch({ ...project, tracks: project.tracks.filter((track) => track.id !== trackId) })
}

export function applyPreset(project: StudioProject, trackId: string, presetId: string): StudioProject {
  const preset = getVocalPreset(presetId)
  return updateTrack(project, trackId, { presetId: preset.id, chain: { ...preset.chain } })
}

export function updateChain(project: StudioProject, trackId: string, changes: Partial<VocalChain>): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track?.chain) return project
  return updateTrack(project, trackId, { chain: { ...track.chain, ...changes }, presetId: 'custom' })
}

export function applyMasterPreset(project: StudioProject, presetId: string): StudioProject {
  const preset = getMasterPreset(presetId)
  return touch({ ...project, masterPresetId: preset.id, master: { ...preset.chain } })
}

/** Changes the project genre and moves every vocal track that still uses a stock preset to the new genre's preset. */
export function setGenre(project: StudioProject, genre: string): StudioProject {
  const tracks = project.tracks.map((track) => {
    if (track.kind !== 'vocal' || track.presetId === 'custom') return track
    const preset = defaultPresetFor(genre, track.role)
    return { ...track, presetId: preset.id, chain: { ...preset.chain } }
  })
  const master = MASTER_PRESETS.find((preset) => preset.genre === genre)
  return touch({ ...project, genre, tracks, ...(master ? { masterPresetId: master.id, master: { ...master.chain } } : {}) })
}

export function activeTake(clip: Clip): Take {
  return clip.takes.find((take) => take.id === clip.activeTakeId) ?? clip.takes[clip.takes.length - 1]
}

/** Seconds of audio the clip plays: the active take after the offset, cut at the trimmed end. */
export function clipLength(clip: Clip): number {
  return Math.max(0, Math.min(clip.length ?? Infinity, activeTake(clip).duration - clip.offset))
}

export function clipEnd(clip: Clip): number {
  return clip.start + clipLength(clip)
}

/** Shortest clip a trim or split leaves. */
export const MIN_CLIP = 0.05

/**
 * Trims a clip by moving its edges on the timeline. Moving the start also moves where the audio
 * starts, so everything stays where it was sung; neither edge goes past the audio.
 */
export function trimClip(project: StudioProject, trackId: string, clipId: string, edges: { start?: number; end?: number }): StudioProject {
  return mapClip(project, trackId, clipId, (clip) => {
    const audioStart = clip.start - clip.offset
    const audioEnd = audioStart + Math.max(...clip.takes.map((take) => take.duration))
    const end = Math.min(audioEnd, Math.max(clip.start + MIN_CLIP, edges.end ?? clipEnd(clip)))
    const start = Math.max(audioStart, Math.min(end - MIN_CLIP, edges.start ?? clip.start))
    const length = end - start
    return withFades({ ...clip, start, offset: start - audioStart, length: end >= audioEnd - 0.001 && edges.end === undefined && clip.length === undefined ? undefined : length })
  })
}

/** Keeps fades inside the clip. */
function withFades(clip: Clip): Clip {
  const length = clipLength(clip)
  const fadeIn = Math.min(clip.fadeIn ?? 0, length)
  const fadeOut = Math.min(clip.fadeOut ?? 0, length - fadeIn)
  return { ...clip, fadeIn: fadeIn || undefined, fadeOut: fadeOut || undefined }
}

export function setClipFades(project: StudioProject, trackId: string, clipId: string, fades: { fadeIn?: number; fadeOut?: number }): StudioProject {
  return mapClip(project, trackId, clipId, (clip) => withFades({ ...clip, ...fades }))
}

/**
 * Splits a clip in two at a point on the timeline. Both halves keep every take, so you can pick a
 * different take for each part: that's comping (the verse from take 2, the chorus from take 4).
 */
export function splitClip(project: StudioProject, trackId: string, clipId: string, at: number): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  const clip = track?.clips.find((candidate) => candidate.id === clipId)
  if (!track || !clip || at <= clip.start + MIN_CLIP || at >= clipEnd(clip) - MIN_CLIP) return project
  const end = clipEnd(clip)
  const first: Clip = withFades({ ...clip, length: at - clip.start, fadeOut: undefined })
  const second: Clip = withFades({ ...clip, id: newId('clip'), start: at, offset: clip.offset + (at - clip.start), length: end - at, fadeIn: undefined })
  const clips = track.clips.flatMap((candidate) => (candidate.id === clipId ? [first, second] : [candidate]))
  return updateTrack(project, trackId, { clips })
}

/** The clip on a track under a point on the timeline. */
export function clipAt(track: Track, at: number): Clip | undefined {
  return track.clips.find((clip) => at > clip.start && at < clipEnd(clip))
}

/**
 * Adds freshly recorded takes to a track. If the recording starts inside an existing clip at the
 * same spot, the takes join that clip as alternatives (newest one active), Ableton/Logic style.
 * Otherwise they form a new clip.
 */
export function addTakes(project: StudioProject, trackId: string, start: number, takes: Take[]): StudioProject {
  if (!takes.length) return project
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track) return project
  const newest = takes[takes.length - 1]
  const match = track.clips.find((clip) => Math.abs(clip.start - start) < 0.05 && clip.offset < 0.001 && clip.length === undefined)
  const end = start + newest.duration
  let clips: Clip[]
  if (match) {
    const joined: Clip = { ...match, takes: [...match.takes, ...takes], activeTakeId: newest.id }
    clips = [...carveOut(track.clips.filter((clip) => clip.id !== match.id), start, Math.max(end, clipEnd(joined))), joined]
  } else {
    clips = [...carveOut(track.clips, start, end), { id: newId('clip'), start, offset: 0, takes, activeTakeId: newest.id }]
  }
  return updateTrack(project, trackId, { clips: clips.sort((a, b) => a.start - b.start) })
}

/**
 * A new take replaces what was under it, the way a punch-in does: older clips are cut back to
 * the parts before and after it, and a clip it covers completely comes off the track.
 */
function carveOut(clips: Clip[], from: number, to: number): Clip[] {
  return clips.flatMap((clip) => {
    const end = clipEnd(clip)
    if (end <= from + 0.001 || clip.start >= to - 0.001) return [clip]
    const parts: Clip[] = []
    if (clip.start < from - MIN_CLIP) parts.push(withFades({ ...clip, length: from - clip.start, fadeOut: undefined }))
    if (end > to + MIN_CLIP) parts.push(withFades({ ...clip, id: parts.length ? newId('clip') : clip.id, start: to, offset: clip.offset + (to - clip.start), length: end - to, fadeIn: undefined }))
    return parts
  })
}

/**
 * Puts a copy of a clip on a track at `at`, with its own ids. Like a recording, it replaces what
 * was under it on that track. The copy shares the audio, so nothing is duplicated in storage.
 */
export function pasteClip(project: StudioProject, trackId: string, clip: Clip, at: number): { project: StudioProject; clipId?: string } {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track) return { project }
  const ids = new Map(clip.takes.map((take) => [take.id, newId('take')]))
  const pasted: Clip = { ...clip, id: newId('clip'), start: Math.max(0, at), takes: clip.takes.map((take) => ({ ...take, id: ids.get(take.id)! })), activeTakeId: ids.get(clip.activeTakeId) ?? ids.values().next().value! }
  const clips = [...carveOut(track.clips, pasted.start, clipEnd(pasted)), pasted].sort((x, y) => x.start - y.start)
  return { project: updateTrack(project, trackId, { clips }), clipId: pasted.id }
}

export function setActiveTake(project: StudioProject, trackId: string, clipId: string, takeId: string): StudioProject {
  return mapClip(project, trackId, clipId, (clip) => ({ ...clip, activeTakeId: takeId }))
}

/** Deletes a take. A clip with no takes left is removed. */
export function removeTake(project: StudioProject, trackId: string, clipId: string, takeId: string): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track) return project
  const clips = track.clips.flatMap((clip) => {
    if (clip.id !== clipId) return [clip]
    const takes = clip.takes.filter((take) => take.id !== takeId)
    if (!takes.length) return []
    return [{ ...clip, takes, activeTakeId: clip.activeTakeId === takeId ? takes[takes.length - 1].id : clip.activeTakeId }]
  })
  return updateTrack(project, trackId, { clips })
}

export function setClipMuted(project: StudioProject, trackId: string, clipId: string, muted: boolean): StudioProject {
  return mapClip(project, trackId, clipId, (clip) => ({ ...clip, muted: muted || undefined }))
}

export function moveClip(project: StudioProject, trackId: string, clipId: string, start: number): StudioProject {
  return mapClip(project, trackId, clipId, (clip) => ({ ...clip, start: Math.max(0, start) }))
}

export function removeClip(project: StudioProject, trackId: string, clipId: string): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track) return project
  return updateTrack(project, trackId, { clips: track.clips.filter((clip) => clip.id !== clipId) })
}

function mapClip(project: StudioProject, trackId: string, clipId: string, change: (clip: Clip) => Clip): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track) return project
  return updateTrack(project, trackId, { clips: track.clips.map((clip) => (clip.id === clipId ? change(clip) : clip)) })
}

/** End of the last clip, in seconds. */
export function projectDuration(project: StudioProject): number {
  return project.tracks.reduce((end, track) => track.clips.reduce((trackEnd, clip) => Math.max(trackEnd, clipEnd(clip)), end), 0)
}

/** Tracks you can hear: soloed tracks if any are soloed, otherwise every unmuted track. */
export function audibleTrackIds(project: StudioProject): Set<string> {
  const soloed = project.tracks.filter((track) => track.solo)
  const list = soloed.length ? soloed : project.tracks.filter((track) => !track.mute)
  return new Set(list.map((track) => track.id))
}

/** Every audio id the project uses, so storage can drop the rest. */
export function audioIdsIn(project: StudioProject): Set<string> {
  const ids = (take: Take) => [take.audioId, ...(take.tuned ? [take.tuned.audioId] : []), ...(take.original ? [take.original] : [])]
  // What plays comes first, so it's the first to load; the takes waiting on the side come after.
  return new Set([
    ...project.tracks.flatMap((track) => track.clips.flatMap((clip) => clip.takes.flatMap(ids))),
    ...project.tracks.flatMap((track) => (track.finish ? [track.finish.audioId] : [])),
    ...project.tracks.flatMap((track) => (track.passes ?? []).flatMap((pass) => ids(pass.take))),
  ])
}

/** The audio a take plays: its tuned copy when the track's tuning is on and the copy matches it. */
export function playableAudioId(track: Pick<Track, 'tune'>, take: Take): string {
  return track.tune && take.tuned?.signature === tuneSignature(track.tune) ? take.tuned.audioId : take.audioId
}

/** What a finished vocal was made from. Change any of it and the finish is out of date. */
export const clipsKey = (clips: readonly Clip[]) => clips.map((clip) => [activeTake(clip).audioId, clip.start.toFixed(3), clip.offset.toFixed(3), clipLength(clip).toFixed(3), (clip.fadeIn ?? 0).toFixed(3), (clip.fadeOut ?? 0).toFixed(3), ...(clip.muted ? ['m'] : [])].join(':')).join('|')

export const finishFits = (track: Track) => Boolean(track.finish && track.clips.length && track.finish.key === clipsKey(track.clips))

/** The clips you hear: your takes, or the finished recording made from them. */
export function soundingClips(track: Track): Clip[] {
  const { finish } = track
  if (!finish?.on || !finishFits(track)) return track.clips.some((clip) => clip.muted) ? track.clips.filter((clip) => !clip.muted) : track.clips
  return [{ id: `finished-${finish.audioId}`, start: 0, offset: 0, activeTakeId: 'finished', takes: [{ id: 'finished', audioId: finish.audioId, duration: finish.duration, name: 'Finished vocal', createdAt: 0 }] }]
}

/** Takes on a track that still need tuning for its current settings. */
export function takesToTune(track: Track): Take[] {
  if (!track.tune) return []
  const signature = tuneSignature(track.tune)
  const seen = new Set<string>()
  return track.clips.flatMap((clip) => clip.takes).filter((take) => {
    if (seen.has(take.id) || take.tuned?.signature === signature) return false
    seen.add(take.id)
    return true
  })
}

/** Turns tuning on (or off with undefined) for a track. Tuned copies are kept so switching back is instant. */
export function setTrackTune(project: StudioProject, trackId: string, tune: TuneSettings | undefined): StudioProject {
  return touch({ ...project, tracks: project.tracks.map((track) => (track.id === trackId ? { ...track, tune } : track)) })
}

/** Records the tuned copy of a take. */
export function setTakeTuned(project: StudioProject, takeId: string, tuned: Take['tuned']): StudioProject {
  return changeTake(project, takeId, (take) => ({ ...take, tuned }))
}

/** Changes a take everywhere it's used: in the clips that play and in the takes kept beside them. */
export function changeTake(project: StudioProject, takeId: string, change: (take: Take) => Take): StudioProject {
  return touch({
    ...project,
    tracks: project.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => (clip.takes.some((take) => take.id === takeId) ? { ...clip, takes: clip.takes.map((take) => (take.id === takeId ? change(take) : take)) } : clip)),
      ...(track.passes ? { passes: track.passes.map((pass) => (pass.take.id === takeId ? { ...pass, take: change(pass.take) } : pass)) } : {}),
    })),
  })
}

/** Your main vocals: every track that carries the lead, each with its own sound. */
export const isMainVocal = (track: Track) => track.kind === 'vocal' && (track.main ?? (track.role === 'lead' || track.role === 'scream'))
export const mainVocals = (project: StudioProject) => project.tracks.filter(isMainVocal)

/** Arms one vocal track and disarms the others, so the next take goes there. */
export function armOnly(project: StudioProject, trackId: string): StudioProject {
  return { ...project, tracks: project.tracks.map((track) => (track.kind === 'vocal' ? { ...track, armed: track.id === trackId } : track)) }
}

/**
 * Another main vocal track, for lines that overlap another lead. It starts with the sound of the
 * lead you're on (change it any time), and is armed so the next take goes there.
 */
export function addLeadTrack(project: StudioProject): StudioProject {
  const next = addVocalTrack(project, 'lead')
  if (next === project) return project
  const added = next.tracks[next.tracks.length - 1]
  const like = armedTrack(project) ?? mainVocals(project)[0]
  const sound = like?.kind === 'vocal' && like.chain ? { presetId: like.presetId, chain: { ...like.chain }, ...(like.tune ? { tune: { ...like.tune } } : {}) } : {}
  return armOnly({ ...next, tracks: next.tracks.map((track) => (track.id === added.id ? { ...track, ...sound, main: true } : track)) }, added.id)
}

/** A harmony track, armed, with the lane showing that harmony. It sits a little lower, panned off to one side. */
export function addHarmonyTrack(project: StudioProject, harmony: import('./harmony').HarmonyKind = 'third-above'): StudioProject {
  const next = addVocalTrack(project, 'harmony')
  if (next === project) return project
  const added = next.tracks[next.tracks.length - 1]
  return armOnly({ ...next, tracks: next.tracks.map((track) => (track.id === added.id ? { ...track, harmony } : track)) }, added.id)
}

/** Whether two versions of a session differ only in when they were saved. */
export const sameSession = (a: StudioProject, b: StudioProject) => a === b || JSON.stringify({ ...a, updatedAt: 0 }) === JSON.stringify({ ...b, updatedAt: 0 })

export function armedTrack(project: StudioProject): Track | undefined {
  return project.tracks.find((track) => track.armed && track.kind === 'vocal')
}

function touch(project: StudioProject): StudioProject {
  return { ...project, updatedAt: Date.now() }
}

/** Fills in anything an older saved project is missing. */
export function migrateProject(raw: unknown): StudioProject | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const value = raw as Partial<StudioProject>
  if (!Array.isArray(value.tracks) || typeof value.id !== 'string') return undefined
  const base = createProject(typeof value.genre === 'string' ? value.genre : 'post-punk')
  // Lyrics used to be a plain string; now they are a StudioLyrics object.
  const rawLyrics: unknown = (value as { lyrics?: unknown }).lyrics
  const lyrics: StudioLyrics = typeof rawLyrics === 'string'
    ? { ...emptyLyrics(), text: rawLyrics }
    : rawLyrics && typeof rawLyrics === 'object'
      ? { ...emptyLyrics(), ...(rawLyrics as Partial<StudioLyrics>), text: typeof (rawLyrics as Partial<StudioLyrics>).text === 'string' ? (rawLyrics as Partial<StudioLyrics>).text! : '', times: Array.isArray((rawLyrics as Partial<StudioLyrics>).times) ? (rawLyrics as Partial<StudioLyrics>).times! : [] }
      : emptyLyrics()
  return { ...base, ...value, lyrics, tracks: value.tracks, master: { ...base.master, ...value.master }, loop: { ...base.loop, ...value.loop } }
}
