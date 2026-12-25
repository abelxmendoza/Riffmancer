import type { MixReport } from './mixCheck'
import type { TrackSource } from './tracks'
import type { FromWorker, ToWorker } from './worker'

/** Decodes at one rate for every track. Nothing is played and no microphone is involved. */
export const decodeAudio = async (blob: Blob): Promise<AudioBuffer> => new OfflineAudioContext(2, 1, 48000).decodeAudioData(await blob.arrayBuffer())

export const NOT_ENOUGH = 'That’s only one track. Add the stems (the zip from Suno, or Multitrack from Suno Studio), so Riffmancer can compare the voice with the band.'

/** Listens to the tracks one after another, off the page's own thread. */
export async function runMixCheck(tracks: readonly TrackSource[], onStep: (text: string) => void): Promise<MixReport> {
  const sung = tracks.some((track) => track.kind === 'mine')
  if (tracks.filter((track) => !(sung && track.kind === 'lead')).length < 2) throw new Error(NOT_ENOUGH)
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const ask = (message: ToWorker, move: Transferable[] = []) => new Promise<FromWorker>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => ('error' in data ? reject(new Error(data.error)) : resolve(data))
    worker.onerror = () => reject(new Error('It stopped partway. Try again with fewer tracks.'))
    worker.postMessage(message, move)
  })
  try {
    for (const [index, track] of tracks.entries()) {
      onStep(`Listening to ${track.name} (${index + 1} of ${tracks.length})`)
      let buffer: AudioBuffer
      try { buffer = await track.read() } catch (reason) { throw new Error(track.kind === 'mine' && reason instanceof Error ? reason.message : `Couldn’t read ${track.name}. Is it an audio file?`, { cause: reason }) }
      const left = buffer.getChannelData(0).slice(), right = buffer.getChannelData(Math.min(1, buffer.numberOfChannels - 1)).slice()
      await ask({ track: { name: track.name, kind: track.kind, left, right, rate: buffer.sampleRate, counts: !(sung && track.kind === 'lead') } }, [left.buffer, right.buffer])
    }
    onStep('Working out what to fix')
    const done = await ask({ finish: true })
    if (!('report' in done)) throw new Error('It stopped partway.')
    return done.report
  } finally { worker.terminate() }
}
