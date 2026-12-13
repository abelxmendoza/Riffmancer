import { getSeparation, listProjects, startSeparation, stemAudioUrl, uploadProject } from '../services/api'
import type { StemName } from '../types'

/**
 * Splits a song with Demucs on the local Riffmancer server (when it runs on this computer) and
 * returns the stems' encoded audio. Takes a few minutes on a CPU.
 */

export async function serverAvailable(): Promise<boolean> {
  try {
    await listProjects()
    return true
  } catch {
    return false
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function splitWithServer(file: File, onStage: (text: string) => void): Promise<Record<StemName, ArrayBuffer>> {
  onStage('Uploading to the Riffmancer server…')
  const project = await uploadProject(file, (percent) => onStage(`Uploading to the Riffmancer server… ${percent}%`))
  let job = await startSeparation(project.id)
  const started = Date.now()
  while (job.status === 'queued' || job.status === 'running') {
    const elapsed = Math.round((Date.now() - started) / 1000)
    onStage(`Removing the vocals with Demucs… ${job.progress !== null ? `${Math.round(job.progress)}% · ` : ''}${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')} (a few minutes on a CPU)`)
    await wait(2500)
    job = (await getSeparation(project.id)) ?? job
  }
  if (job.status !== 'completed') throw new Error(job.error_message ?? 'Demucs could not split this song.')
  onStage('Downloading the stems…')
  const names: StemName[] = ['vocals', 'drums', 'bass', 'other']
  const parts = await Promise.all(names.map(async (name) => {
    const response = await fetch(stemAudioUrl(project.id, name))
    if (!response.ok) throw new Error(`Could not download the ${name} stem.`)
    return [name, await response.arrayBuffer()] as const
  }))
  return Object.fromEntries(parts) as Record<StemName, ArrayBuffer>
}
