import { unzipSync, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { audioIdsIn, migrateProject, newId, type StudioProject } from './project'
import type { StoredAudio } from './storage'
import { stemKind } from './sunoSong'
import { wavFormat } from './signature'
import { BACK_TO_SUNO } from './backToSuno'

/** Building and opening Riffmancer's own files: the pack that goes back to Suno, and the song file. */

const pause = () => new Promise((resolve) => setTimeout(resolve, 0))

/** A zip written one file at a time. Finished pieces go to the browser's own storage, not memory. */
export class ZipWriter {
  private parts: Blob[] = []
  private fresh: Uint8Array<ArrayBuffer>[] = []
  private error?: Error
  private zip = new Zip((error, data) => { if (error) this.error = error; else this.fresh.push(data as Uint8Array<ArrayBuffer>) })

  async add(name: string, file: Blob, squeeze = true) {
    const entry = squeeze ? new ZipDeflate(name, { level: 1 }) : new ZipPassThrough(name)
    this.zip.add(entry)
    const step = 4 * 1024 * 1024
    for (let at = 0; at < file.size || at === 0; at += step) {
      entry.push(new Uint8Array(await file.slice(at, at + step).arrayBuffer()), at + step >= file.size)
      this.flush()
      await pause()
    }
  }
  private flush() {
    if (this.error) throw this.error
    if (this.fresh.length) this.parts.push(new Blob(this.fresh))
    this.fresh = []
  }
  finish(type = 'application/zip'): Blob { this.zip.end(); this.flush(); return new Blob(this.parts, { type }) }
}

export interface PackEntry { name: string; read: () => Promise<Blob> }

/** The separate files inside what Suno gave you, read one at a time. */
export async function openSources(files: readonly File[]): Promise<PackEntry[]> {
  const found: PackEntry[] = []
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) { found.push({ name: file.name, read: async () => file }); continue }
    const names: string[] = []
    const bytes = new Uint8Array(await file.arrayBuffer())
    unzipSync(bytes, { filter: (entry) => { names.push(entry.name); return false } })
    for (const name of names) found.push({ name: name.split('/').pop()!, read: async () => new Blob([unzipSync(bytes, { filter: (entry) => entry.name === name })[name] as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }) })
  }
  return found
}

/** The stems that go back beside your voice, and the AI singer you replaced. Finished mixes stay out. */
export function sortForSuno(entries: readonly PackEntry[]): { stems: PackEntry[]; singer: PackEntry[] } {
  const audio = entries.filter((entry) => !['words', 'other', 'full'].includes(stemKind(entry.name)))
  return { stems: audio.filter((entry) => stemKind(entry.name) !== 'lead'), singer: audio.filter((entry) => stemKind(entry.name) === 'lead') }
}

/** The sample song isn't in anyone's Suno account, so there's no project there to add a vocal to. */
const HOW = (title: string, inSuno: boolean) => `${title}: your vocal with Suno's own stems.

In a DAW: start a new project and add every WAV beside this note at bar 1. They're all the same length, so they stay in time.
${inSuno ? `
In Suno Studio, add only your vocal. The song and its stems are already there, and Suno can refuse stems you upload again:
${BACK_TO_SUNO.map((step, index) => `${index + 1}. ${step.do} ${step.why}`).join('\n')}
` : ''}
The AI singer is in its own folder, for comparing. Leave it out, or you'll hear both voices.

Made with Riffmancer: https://riffmancer.vercel.app
`

/** Your vocal and the stems it was sung over, same length and same sample rate, for a DAW or a backup. */
export async function sunoPack(title: string, entries: readonly PackEntry[], vocal: (like: { rate: number; seconds: number } | undefined) => Promise<Blob>, onStep: (text: string) => void, inSuno = true): Promise<Blob> {
  const { stems, singer } = sortForSuno(entries)
  if (!stems.length) throw new Error('This song has no separate stems to send back. Set it up again with the stems zip from Suno.')
  const zip = new ZipWriter()
  onStep('Rendering your vocal…')
  await zip.add('My Vocal (Riffmancer).wav', await vocal(await wavFormat(await stems[0].read())))
  const all = [...stems.map((entry) => ({ entry, folder: '' })), ...singer.map((entry) => ({ entry, folder: 'AI singer (leave out)/' }))]
  for (const [index, { entry, folder }] of all.entries()) {
    onStep(`Packing ${entry.name} (${index + 1} of ${all.length})…`)
    await zip.add(folder + entry.name, await entry.read())
  }
  await zip.add('Read me first.txt', new Blob([HOW(title, inSuno)]))
  return zip.finish()
}

const FORMAT = 1
type AudioNote = { id: string; kind: 'file'; name: string; type: string } | { id: string; kind: 'pcm'; sampleRate: number; frames: number; channels: number }

/** Everything about a song in one file: takes, sound, words, and the files from Suno. */
export async function songFile(project: StudioProject, audio: (id: string) => Promise<StoredAudio | undefined>, sources: readonly File[], onStep: (text: string) => void): Promise<Blob> {
  const zip = new ZipWriter(), notes: AudioNote[] = []
  const ids = [...audioIdsIn(project)]
  for (const [index, id] of ids.entries()) {
    onStep(`Saving the song (${index + 1} of ${ids.length})…`)
    const stored = await audio(id)
    if (!stored) continue
    if (stored.kind === 'file') { notes.push({ id, kind: 'file', name: stored.name, type: stored.blob.type }); await zip.add(`audio/${id}`, stored.blob) }
    else { notes.push({ id, kind: 'pcm', sampleRate: stored.sampleRate, frames: stored.channels[0]?.length ?? 0, channels: stored.channels.length }); await zip.add(`audio/${id}`, new Blob(stored.channels as Float32Array<ArrayBuffer>[])) }
  }
  onStep('Adding the files from Suno…')
  for (const source of sources) await zip.add(`suno/${source.name}`, source, !/\.(zip|mp3|m4a)$/i.test(source.name))
  await zip.add('song.json', new Blob([JSON.stringify({ app: 'Riffmancer', format: FORMAT, project, audio: notes })]))
  return zip.finish('application/octet-stream')
}

export const isSongFile = (file: File) => /\.riffmancer$/i.test(file.name)

export interface OpenedSong { project: StudioProject; audio: { id: string; read: () => StoredAudio }[]; sources: File[] }

/** Reads a song file. Throws a plain message when it isn't one. */
export async function openSongFile(file: File): Promise<OpenedSong> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const names: string[] = []
  try { unzipSync(bytes, { filter: (entry) => { names.push(entry.name); return false } }) } catch { throw new Error(`${file.name} isn’t a Riffmancer song, or it didn’t download fully.`) }
  const read = (name: string) => unzipSync(bytes, { filter: (entry) => entry.name === name })[name] as Uint8Array<ArrayBuffer>
  const about = names.includes('song.json') ? JSON.parse(new TextDecoder().decode(read('song.json'))) as { app?: string; format?: number; project?: unknown; audio?: AudioNote[] } : undefined
  const project = about?.app === 'Riffmancer' ? migrateProject(about.project) : undefined
  if (!about || !project || !Array.isArray(about.audio)) throw new Error(`${file.name} isn’t a Riffmancer song.`)
  if ((about.format ?? 0) > FORMAT) throw new Error('That song was saved by a newer Riffmancer. Reload this page and try again.')
  const audio = about.audio.filter((note) => names.includes(`audio/${note.id}`)).map((note) => ({
    id: note.id,
    read: (): StoredAudio => {
      const data = read(`audio/${note.id}`)
      if (note.kind === 'file') return { kind: 'file', name: note.name, blob: new Blob([data], { type: note.type }) }
      const whole = data.slice().buffer
      return { kind: 'pcm', sampleRate: note.sampleRate, channels: Array.from({ length: note.channels }, (_, side) => new Float32Array(whole, side * note.frames * 4, note.frames).slice()) }
    },
  }))
  return { project, audio, sources: names.filter((name) => name.startsWith('suno/') && name.length > 5).map((name) => new File([read(name)], name.slice(5))) }
}

/** A song that's already here comes in as a copy, so opening an old backup never replaces newer work. */
export function placeSong(project: StudioProject, here: readonly StudioProject[]): StudioProject {
  if (!here.some((song) => song.id === project.id)) return { ...project, updatedAt: Date.now() }
  const taken = new Set(here.map((song) => song.name))
  let name = `${project.name} (copy)`
  for (let count = 2; taken.has(name); count++) name = `${project.name} (copy ${count})`
  return { ...project, id: newId('project'), name, updatedAt: Date.now() }
}
