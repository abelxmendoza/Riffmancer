/**
 * Decodes a local recorded audio Blob (WAV/WebM/MP3) into mono Float32Array PCM
 * entirely in the browser and immediately closes the temporary AudioContext.
 */
export async function decodeAudioBlobToMono(blob: Blob): Promise<{ samples: Float32Array; sampleRate: number }> {
  if (typeof window === 'undefined') {
    throw new Error('Local audio decoding is not available in this environment.')
  }
  const Ctor = window.AudioContext
    ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) {
    throw new Error('Web Audio decoding is not available in this browser.')
  }

  const context = new Ctor()
  try {
    const buffer = await blob.arrayBuffer()
    const decoded = await context.decodeAudioData(buffer.slice(0))
    const length = decoded.length
    const channels = decoded.numberOfChannels
    const mono = new Float32Array(length)
    for (let ch = 0; ch < channels; ch += 1) {
      const data = decoded.getChannelData(ch)
      for (let i = 0; i < length; i += 1) {
        mono[i] += data[i] / channels
      }
    }
    return { samples: mono, sampleRate: decoded.sampleRate }
  } finally {
    if (context.state !== 'closed') {
      await context.close().catch(() => undefined)
    }
  }
}
