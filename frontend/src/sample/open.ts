import { sampleBand } from './band'
import { sampleFiles, sampleSong, type SampleSong } from './sample'
import { rehearse } from '../rehearse/open'
import { saveGrid, savePart, type RehearsalSong } from '../rehearse/store'
import { followStudio } from '../studio/learnSong'
import { commit, currentVersion, loadHistory, saveHistory } from '../song/history'
import type { SongSpec } from '../song/spec'

/** Puts the checked parts and beats where Learn looks for them, so nothing has to be read again. */
export async function keepSampleParts(song: SampleSong): Promise<void> {
  for (const [name, part] of Object.entries(song.parts)) await savePart(name, { ...part, struck: true })
  await saveGrid(song.grid)
}

/** The sample on Learn, with every part ready. */
export async function learnSample(): Promise<RehearsalSong> {
  const [song, files] = await Promise.all([sampleSong(), sampleFiles()])
  followStudio(false)
  const ready = await rehearse(files, song.lyrics, song.title, { bpm: song.bpm, root: song.root, scale: song.scale })
  await keepSampleParts(song)
  return ready
}

/** The sample for Riffmancer's own band to play live. The song you were making stays one undo away. */
export async function liveSample(): Promise<SongSpec> {
  const song = sampleBand(await sampleSong()), history = loadHistory()
  if (currentVersion(history)?.song.title !== song.title) saveHistory(commit(history, song, 'Opened the sample song'))
  return song
}
