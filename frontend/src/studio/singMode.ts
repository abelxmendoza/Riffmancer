import type { KnownWords, VoiceNote } from './voiceNotes'
import type { VocalMatch } from './analysis/vocalMatch'
import { defaultPresetFor, type VocalChain } from './presets'
import { cutClips } from './bestLines'
import { activeTake, addInstrumentalTrack, armedTrack, createProject, emptyLyrics, updateTrack, type LyricsGuideSettings, type StudioProject } from './project'

/**
 * Sing mode: a Studio session set up for replacing a finished song's AI singer with your own voice.
 * Pure functions over the project model.
 */

/** Everything that shapes the finished song. The AI singer is left out: it's never in the export. */
export const mixParts = (project: StudioProject): unknown[] => [...project.tracks.filter((track) => track.id !== project.sing?.guideId), project.master, project.masterVolume]

/** How long Suno's own files are, in seconds, so your vocal can be saved exactly as long. */
export function songSeconds(project: StudioProject): number | undefined {
  const clip = [project.sing?.guideId, project.sing?.backingId].map((id) => id && project.tracks.find((track) => track.id === id)?.clips[0]).find(Boolean)
  return clip ? activeTake(clip).duration : undefined
}

/** Whether the downloaded song still matches what's in the project. */
export const sameParts = (saved: unknown[] | undefined, now: unknown[]) => Boolean(saved) && saved!.length === now.length && saved!.every((part, index) => part === now[index])

export interface SingSetup {
  name: string
  genre: string
  bpm: number
  guide: LyricsGuideSettings
  band: { audioId: string; duration: number }
  lead?: { audioId: string; duration: number }
  backing?: { audioId: string; duration: number }
  text: string
  times: (number | null)[]
  /** True when the times were worked out from the voice, not set by the singer. */
  timesEstimated: boolean
  songId?: string
  sample?: boolean
  words?: KnownWords[]
  /** The AI singer's melody, for the pitch lane. */
  notes?: VoiceNote[]
}

export const GUIDE_VOLUME = -9

export function createSingProject(setup: SingSetup): StudioProject {
  let project: StudioProject = { ...createProject(setup.genre), name: setup.name, bpm: setup.bpm, metronome: false, countInBars: 1 }
  const add = (name: string, audio: { audioId: string; duration: number }) => {
    const before = new Set(project.tracks.map((track) => track.id))
    project = addInstrumentalTrack(project, name, audio.audioId, audio.duration)
    return project.tracks.find((track) => !before.has(track.id))!.id
  }
  add('Band', setup.band)
  const guideId = setup.lead && add('AI singer (guide)', setup.lead)
  const backingId = setup.backing && add('AI backing vocals', setup.backing)
  // The guide starts audible so you can learn the song; the backing starts off so it's only you.
  if (guideId) project = updateTrack(project, guideId, { volume: GUIDE_VOLUME })
  if (backingId) project = updateTrack(project, backingId, { volume: GUIDE_VOLUME, mute: true })
  return {
    ...project,
    lyrics: { ...emptyLyrics(), text: setup.text, times: setup.times, karaoke: true, guide: setup.guide },
    sing: { guideId, backingId, songId: setup.songId, timesEstimated: setup.timesEstimated, ...(setup.sample && { sample: true }), ...(setup.words && { words: setup.words }), notes: setup.notes },
  }
}

/**
 * A copied vocal sound, with the guesses reined in. Heavy grit and a missing reverb are what the
 * copier gets wrong most on a finished vocal, so when it isn't sure, grit is capped and the space
 * comes from the genre's own lead preset.
 */
export function easeCopiedChain(match: Pick<VocalMatch, 'chain' | 'traits'>, genre: string): VocalChain {
  const unsure = (id: string) => (match.traits.find((trait) => trait.id === id)?.confidence ?? 'low') === 'low'
  const own = defaultPresetFor(genre, 'lead').chain
  const chain = { ...match.chain }
  if (unsure('grit')) { chain.drive = Math.min(chain.drive, 0.18); chain.driveMix = Math.min(chain.driveMix, 0.25) }
  if (unsure('reverb')) { chain.reverbMix = own.reverbMix; chain.reverbDecay = own.reverbDecay; chain.reverbPreDelay = own.reverbPreDelay }
  if (unsure('echo') && !chain.delayMix) { chain.delayMix = own.delayMix; chain.delayTime = own.delayTime; chain.delayFeedback = own.delayFeedback }
  return chain
}

/**
 * Punching in: makes room for a new recording by cutting what was there between `start` and `end`,
 * so singing one line again replaces that line instead of doubling it.
 */
export function clearRegion(project: StudioProject, trackId: string, start: number, end: number): StudioProject {
  const track = project.tracks.find((candidate) => candidate.id === trackId)
  if (!track) return project
  return updateTrack(project, trackId, { clips: cutClips(track.clips, start, end) })
}

/** The track your voice goes on. */
export const voiceTrack = (project: StudioProject) => armedTrack(project) ?? project.tracks.find((track) => track.kind === 'vocal' && track.role === 'lead') ?? project.tracks.find((track) => track.kind === 'vocal')

/** Moves one line's start, never past its neighbours. */
export function nudgeLine(times: readonly number[], index: number, by: number): number[] {
  const low = index > 0 ? times[index - 1] + 0.1 : 0
  const high = index + 1 < times.length ? times[index + 1] - 0.1 : Infinity
  return times.map((time, i) => (i === index ? Math.round(Math.max(low, Math.min(high, time + by)) * 100) / 100 : time))
}

export const nudgeAll = (times: readonly number[], by: number) => times.map((time) => Math.round(Math.max(0, time + by) * 100) / 100)

/** What a mic level means, in plain words. */
export function micAdvice(peak: number): { tone: 'wait' | 'low' | 'good' | 'hot'; text: string } {
  if (peak < -50) return { tone: 'wait', text: 'Sing your loudest line' }
  if (peak < -30) return { tone: 'low', text: 'Too quiet. Move closer or turn the mic up' }
  if (peak > -3) return { tone: 'hot', text: 'Too loud. Back off or turn the mic down' }
  return { tone: 'good', text: 'Good level' }
}
