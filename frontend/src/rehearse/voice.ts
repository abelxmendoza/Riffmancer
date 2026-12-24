import { activeTake, clipLength, soundingClips } from '../studio/project'
import { voiceTrack } from '../studio/singMode'
import { loadAudio, loadProject } from '../studio/storage'
import { RATE } from './stems'

/** The vocal you recorded for this song in sing mode, as one mono track, or nothing when there isn't one. */
export async function myVoice(title: string): Promise<Float32Array<ArrayBuffer> | undefined> {
  const project = await loadProject()
  const track = project?.sing && project.name === title ? voiceTrack(project) : undefined
  const clips = track ? soundingClips(track) : []
  if (!clips.length) return undefined
  const context = new OfflineAudioContext(1, Math.ceil(Math.max(...clips.map((clip) => clip.start + clipLength(clip))) * RATE), RATE)
  for (const clip of clips) {
    const stored = await loadAudio(activeTake(clip).audioId)
    if (!stored) continue
    let buffer: AudioBuffer
    if (stored.kind === 'pcm') {
      buffer = context.createBuffer(stored.channels.length, Math.max(1, stored.channels[0].length), stored.sampleRate)
      stored.channels.forEach((samples, channel) => buffer.copyToChannel(samples as Float32Array<ArrayBuffer>, channel))
    } else buffer = await context.decodeAudioData(await stored.blob.arrayBuffer())
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.start(clip.start, clip.offset, clipLength(clip))
  }
  return (await context.startRendering()).getChannelData(0)
}
