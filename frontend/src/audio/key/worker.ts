import { moveKey } from './stretch'

export interface KeyJob { channels: Float32Array<ArrayBuffer>[]; sampleRate: number; semitones: number; voice: boolean }

const scope = self as unknown as { onmessage: ((event: MessageEvent<KeyJob>) => void) | null; postMessage: (message: unknown, move?: Transferable[]) => void }
scope.onmessage = ({ data }) => {
  void moveKey(data.channels, data.sampleRate, data.semitones, data.voice, (progress) => scope.postMessage({ progress }))
    .then((channels) => scope.postMessage({ channels }, channels.map((channel) => channel.buffer)))
    .catch((error) => scope.postMessage({ error: error instanceof Error ? error.message : 'The key change stopped partway.' }))
}
