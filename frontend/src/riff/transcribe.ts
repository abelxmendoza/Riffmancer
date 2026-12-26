import type { RawNote } from './notes'
import type { NoteOptions } from './pitch/notes'

/**
 * Turns a recording into notes with Spotify's Basic Pitch (Apache-2.0), which runs a small
 * neural network in the browser with TensorFlow.js, on WebAssembly in workers (riff/pitch/). Works on any instrument, single notes or
 * chords; it is best with one instrument at a time. The model ships in public/models/basic-pitch.
 * Both libraries are loaded only when someone transcribes, so the rest of the app stays light.
 */

export const MODEL_SAMPLE_RATE = 22050
export const MODEL_URL = '/models/basic-pitch/model.json'
/** Longest clip we transcribe, to keep phones responsive. */
export const MAX_SECONDS = 60

/** Mixes to mono and resamples (with a simple low-pass to avoid aliasing). Pure, so it is tested. */
export function toModelRate(channels: Float32Array[], sampleRate: number, maxSeconds = MAX_SECONDS): Float32Array {
  const length = Math.min(channels[0]?.length ?? 0, Math.floor(maxSeconds * sampleRate))
  const mono = new Float32Array(length)
  for (const channel of channels) for (let i = 0; i < length; i += 1) mono[i] += channel[i] / channels.length
  if (sampleRate === MODEL_SAMPLE_RATE) return mono
  const ratio = sampleRate / MODEL_SAMPLE_RATE
  let source = mono
  if (ratio > 1) {
    // Box filter as wide as the ratio removes most content above the new Nyquist.
    const width = Math.max(1, Math.round(ratio))
    source = new Float32Array(length)
    let sum = 0
    for (let i = 0; i < length; i += 1) {
      sum += mono[i]
      if (i >= width) sum -= mono[i - width]
      source[i] = sum / Math.min(i + 1, width)
    }
  }
  const out = new Float32Array(Math.floor(length / ratio))
  for (let i = 0; i < out.length; i += 1) {
    const position = i * ratio
    const index = Math.floor(position)
    const fraction = position - index
    out[i] = source[index] * (1 - fraction) + (source[Math.min(index + 1, length - 1)] ?? 0) * fraction
  }
  return out
}

export interface TranscribeOptions extends NoteOptions {
  onProgress?: (fraction: number) => void
  /** Lets tests load the model from disk. */
  model?: unknown
}

/** Runs Basic Pitch on 22.05 kHz mono samples, in workers. A browser that can't falls back to the page itself, which is slow. */
export async function transcribeSamples(samples: Float32Array, options: TranscribeOptions = {}): Promise<RawNote[]> {
  if (!options.model && typeof Worker !== 'undefined') {
    try {
      const { readNotes } = await import('./pitch/pool')
      return await readNotes(samples, new URL(MODEL_URL, window.location.href).href, { onsetThreshold: options.onsetThreshold, frameThreshold: options.frameThreshold }, options.onProgress)
    } catch (error) { console.warn('Reading notes on the page instead.', error) }
  }
  const [{ BasicPitch }, { findNotes }] = await Promise.all([import('@spotify/basic-pitch'), import('./pitch/notes')])
  const basicPitch = new BasicPitch((options.model as never) ?? MODEL_URL)
  const frames: number[][] = []
  const onsets: number[][] = []
  const contours: number[][] = []
  await basicPitch.evaluateModel(
    samples,
    (f, o, c) => { frames.push(...f); onsets.push(...o); contours.push(...c) },
    (fraction) => options.onProgress?.(fraction),
  )
  return findNotes(frames, onsets, contours, options)
}

/** Decodes an uploaded or recorded file and transcribes it. Browser only. */
export async function transcribeAudio(audio: Blob, options: TranscribeOptions = {}): Promise<{ notes: RawNote[]; seconds: number; samples: Float32Array }> {
  const context = new AudioContext()
  try {
    const buffer = await context.decodeAudioData(await audio.arrayBuffer())
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index))
    const samples = toModelRate(channels, buffer.sampleRate)
    const notes = await transcribeSamples(samples, options)
    return { notes, seconds: samples.length / MODEL_SAMPLE_RATE, samples }
  } finally {
    void context.close()
  }
}
