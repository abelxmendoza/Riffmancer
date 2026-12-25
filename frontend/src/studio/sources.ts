import { loadRehearsal } from '../rehearse/store'
import { localSources } from './localSong'
import type { StudioProject } from './project'
import { loadSources, saveSources } from './storage'

/**
 * The files Suno gave for a song. Songs set up before these were kept can still have them on Learn or in
 * the folder beside a local copy. Empty when they're gone, and the person has to add them once.
 */
export async function findSources(song: StudioProject): Promise<File[]> {
  const kept = await loadSources(song.id)
  if (kept.length) return kept
  const learned = song.sing?.rehearsalId ? await loadRehearsal() : undefined
  const files = learned && learned.id === song.sing?.rehearsalId ? learned.files : await localSources(song.name).catch(() => [])
  if (files.length) await saveSources(song.id, files).catch(() => undefined)
  return files
}
