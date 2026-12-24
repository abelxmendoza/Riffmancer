import * as Tone from 'tone'
import audioBufferToWav from 'audiobuffer-to-wav'
import { zipSync } from 'fflate'
import { activeTake, playableAudioId, audibleTrackIds, projectDuration, soundingClips, type StudioProject } from '../project'
import type { VocalChain } from '../presets'
import { MasterBus, VocalChainNode } from './chain'
import { clipPlayer, playLength, TrackGraph } from './StudioEngine'

/** Seconds added after the last clip so reverb and delay tails ring out. */
const TAIL = 3

export interface RenderOptions {
  /** Only these tracks (still respecting mute/solo when omitted). */
  trackIds?: string[]
  /** Run the master bus (glue, EQ, limiter). Off for stems so they stay mixable. */
  master: boolean
}

/** Renders the project faster than real time with an OfflineAudioContext. Same chains as live playback. */
export async function renderProject(project: StudioProject, buffers: Map<string, Tone.ToneAudioBuffer>, options: RenderOptions): Promise<AudioBuffer> {
  const duration = projectDuration(project) + TAIL
  if (duration <= TAIL) throw new Error('Nothing to export yet. Import an instrumental or record a take first.')
  const include = options.trackIds ? new Set(options.trackIds) : audibleTrackIds(project)
  const rendered = await Tone.Offline(async () => {
    const master = options.master ? new MasterBus(project.master, project.masterVolume) : undefined
    const destination = master ? master.input : Tone.getDestination()
    master?.output.toDestination()
    const waits: Promise<void>[] = []
    for (const track of project.tracks) {
      if (!include.has(track.id)) continue
      const graph = new TrackGraph(track, project.bpm, destination)
      graph.update(track, project.bpm, true)
      graph.renderAutomation(duration)
      if (graph.chain) waits.push(graph.chain.ready)
      for (const clip of soundingClips(track)) {
        const take = activeTake(clip)
        const buffer = buffers.get(playableAudioId(track, take)) ?? buffers.get(take.audioId)
        if (!buffer) continue
        clipPlayer(buffer, clip).connect(graph.input).start(clip.start, clip.offset, playLength(clip))
      }
    }
    await Promise.all(waits)
  }, duration, 2)
  const buffer = rendered.get()
  if (!buffer) throw new Error('The export came back empty.')
  return buffer
}

/** Some singing through a vocal chain, for comparing sounds. Mono in, mono out. */
export async function renderThrough(chain: VocalChain, samples: Float32Array<ArrayBuffer>, sampleRate: number, bpm: number): Promise<{ samples: Float32Array; sampleRate: number }> {
  const buffer = new AudioBuffer({ length: samples.length, numberOfChannels: 1, sampleRate })
  buffer.copyToChannel(samples, 0)
  const rendered = await Tone.Offline(async () => {
    const node = new VocalChainNode(chain, bpm)
    node.output.toDestination()
    new Tone.ToneBufferSource(buffer).connect(node.input).start(0)
    await node.ready
  }, buffer.duration, 2, sampleRate)
  const [left, right] = [rendered.getChannelData(0), rendered.getChannelData(1)]
  return { samples: left.map((value, i) => (value + right[i]) / 2), sampleRate: rendered.sampleRate }
}

export function wavBlob(buffer: AudioBuffer, float = false): Blob {
  return new Blob([audioBufferToWav(buffer, { float32: float })], { type: 'audio/wav' })
}

export function safeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'riffmancer'
}

/** Full mix through the master bus as a 16-bit WAV. */
export async function exportMix(project: StudioProject, buffers: Map<string, Tone.ToneAudioBuffer>): Promise<{ blob: Blob; name: string }> {
  const buffer = await renderProject(project, buffers, { master: true })
  return { blob: wavBlob(buffer), name: `${safeName(project.name)}-mix.wav` }
}

/**
 * Every track rendered on its own with its effects (32-bit float WAVs, no master bus) plus an
 * all-vocals "acapella" stem, zipped together.
 */
export async function exportStems(project: StudioProject, buffers: Map<string, Tone.ToneAudioBuffer>, onProgress?: (done: number, total: number) => void): Promise<{ blob: Blob; name: string }> {
  const tracks = project.tracks.filter((track) => track.clips.length)
  const vocals = tracks.filter((track) => track.kind === 'vocal')
  const total = tracks.length + (vocals.length > 1 ? 1 : 0)
  const files: Record<string, Uint8Array> = {}
  let done = 0
  for (const [index, track] of tracks.entries()) {
    const buffer = await renderProject(project, buffers, { trackIds: [track.id], master: false })
    files[`${String(index + 1).padStart(2, '0')}-${safeName(track.name)}.wav`] = new Uint8Array(audioBufferToWav(buffer, { float32: true }))
    onProgress?.(++done, total)
  }
  if (vocals.length > 1) {
    const buffer = await renderProject(project, buffers, { trackIds: vocals.map((track) => track.id), master: false })
    files['00-all-vocals.wav'] = new Uint8Array(audioBufferToWav(buffer, { float32: true }))
    onProgress?.(++done, total)
  }
  const zipped = zipSync(files, { level: 0 })
  return { blob: new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), name: `${safeName(project.name)}-stems.zip` }
}

/**
 * Your voice alone, starting at 0:00 like the song's own stems, so it drops into Suno or any DAW in
 * time. `dry` leaves the effects off, for mixing somewhere else.
 */
export async function exportVocal(project: StudioProject, buffers: Map<string, Tone.ToneAudioBuffer>, dry: boolean): Promise<{ blob: Blob; name: string }> {
  const vocals = project.tracks.filter((track) => track.kind === 'vocal' && track.clips.length && !track.mute)
  if (!vocals.length) throw new Error('Record a take first, then export it.')
  const source = dry ? { ...project, tracks: project.tracks.map((track) => (track.kind === 'vocal' ? { ...track, chain: null } : track)) } : project
  const buffer = await renderProject(source, buffers, { trackIds: vocals.map((track) => track.id), master: false })
  return { blob: wavBlob(buffer, true), name: `${safeName(project.name)}-my-vocal${dry ? '-dry' : ''}.wav` }
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
