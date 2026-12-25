import type { StudioProject } from '../studio/project'

/**
 * Library catalog data. Sound effects are synthesized presets (parameters,
 * not audio files) — no sample packs, no unclear licenses. User samples are
 * their own files, stored locally in IndexedDB. Nothing uploads.
 */

export interface SfxPreset {
  id: string
  name: string
  emoji: string
  description: string
  /** Synthesis recipe the engine renders. */
  kind: 'noise-sweep' | 'sub-drop' | 'metal-hit' | 'riser' | 'vinyl' | 'bell' | 'kick' | 'snare' | 'hat' | 'cowbell' | 'siren' | 'glitch'
  seconds: number
  /** Base frequency in Hz where relevant. */
  freq: number
}

export const SFX_PRESETS: SfxPreset[] = [
  { id: 'sfx-riser', name: 'Riser', emoji: '📈', description: 'Noise sweep up into the drop.', kind: 'riser', seconds: 2, freq: 400 },
  { id: 'sfx-downlifter', name: 'Downlifter', emoji: '📉', description: 'Falling sweep after the hit.', kind: 'noise-sweep', seconds: 1.6, freq: 3000 },
  { id: 'sfx-sub-drop', name: 'Sub Drop', emoji: '💥', description: 'Sine bomb for breakdowns.', kind: 'sub-drop', seconds: 1.2, freq: 120 },
  { id: 'sfx-metal-hit', name: 'Metal Hit', emoji: '🔨', description: 'Industrial clang, EBM approved.', kind: 'metal-hit', seconds: 0.8, freq: 620 },
  { id: 'sfx-bell', name: 'Church Bell', emoji: '🔔', description: 'Darkwave intro bell.', kind: 'bell', seconds: 2.5, freq: 196 },
  { id: 'sfx-vinyl', name: 'Vinyl Crackle', emoji: '📀', description: 'Lo-fi surface noise loop bed.', kind: 'vinyl', seconds: 3, freq: 0 },
  { id: 'sfx-kick', name: 'One-Shot Kick', emoji: '🥁', description: 'Punchy synthesized kick.', kind: 'kick', seconds: 0.4, freq: 150 },
  { id: 'sfx-snare', name: 'One-Shot Snare', emoji: '🥁', description: 'Cracky synthesized snare.', kind: 'snare', seconds: 0.35, freq: 190 },
  { id: 'sfx-hat', name: 'One-Shot Hat', emoji: '🎩', description: 'Closed metallic hat tick.', kind: 'hat', seconds: 0.12, freq: 8000 },
  { id: 'sfx-cowbell', name: 'Cowbell', emoji: '🐄', description: 'Phonk essential. More cowbell.', kind: 'cowbell', seconds: 0.5, freq: 587 },
  { id: 'sfx-siren', name: 'Siren', emoji: '🚨', description: 'Two-tone alarm sweep.', kind: 'siren', seconds: 1.8, freq: 700 },
  { id: 'sfx-glitch', name: 'Glitch Stutter', emoji: '⚡', description: 'Digital stutter burst.', kind: 'glitch', seconds: 0.9, freq: 1200 },
]

export interface RecordingItem {
  audioId: string
  name: string
  trackName: string
  duration: number
  createdAt: number
}

/** Every take in a project, newest first — the Library's Recordings list. */
export function recordingsIn(project: StudioProject | undefined): RecordingItem[] {
  if (!project) return []
  return project.tracks
    .flatMap((track) => track.clips.flatMap((clip) => clip.takes.map((take) => ({
      audioId: take.audioId,
      name: take.name,
      trackName: track.name,
      duration: take.duration,
      createdAt: take.createdAt,
    }))))
    .sort((a, b) => b.createdAt - a.createdAt)
}

export interface SampleItem {
  id: string
  name: string
  size: number
  addedAt: number
}

export interface ProjectSnapshotMeta {
  id: string
  name: string
  genre: string
  updatedAt: number
  tracks: number
  takes: number
}

export function snapshotMeta(project: StudioProject): ProjectSnapshotMeta {
  return {
    id: project.id,
    name: project.name,
    genre: project.genre,
    updatedAt: project.updatedAt,
    tracks: project.tracks.length,
    takes: recordingsIn(project).length,
  }
}

/** How far a song has come: the recordings of you, not the song's own files. */
export function songMeta(project: StudioProject): { recordings: number } {
  return { recordings: project.tracks.filter((track) => track.kind === 'vocal').reduce((sum, track) => sum + track.clips.reduce((count, clip) => count + clip.takes.length, 0), 0) }
}
