import * as Tone from 'tone'

/**
 * Recorded notes come with silence before the sound, up to 70 ms on a guitar's low strings, which makes
 * the band drag behind the drums. This finds where the note really starts, in seconds.
 */
export function silentStart(signal: Float32Array, sampleRate: number): number {
  const early = Math.min(signal.length, Math.round(sampleRate / 2))
  let peak = 0
  for (let i = 0; i < early; i++) peak = Math.max(peak, Math.abs(signal[i]))
  if (!peak) return 0
  let start = 0
  while (start < early && Math.abs(signal[start]) < peak * 0.05) start++
  // A millisecond is kept so the note doesn't click in, and a slow bowed or blown start is never cut deep.
  return Math.min(0.1, Math.max(0, start / sampleRate - 0.001))
}

/** An instrument's recorded notes, each starting on its first sound. */
export function loadNotes({ urls, baseUrl }: { urls: Record<string, string>; baseUrl: string }): Promise<Record<string, Tone.ToneAudioBuffer>> {
  return new Promise((resolve, reject) => {
    const buffers: Tone.ToneAudioBuffers = new Tone.ToneAudioBuffers({
      urls, baseUrl,
      onload: () => {
        const notes = Object.fromEntries(Object.keys(urls).map((note) => {
          const buffer = buffers.get(note)
          return [note, buffer.slice(silentStart(buffer.getChannelData(0), buffer.sampleRate))]
        }))
        buffers.dispose()
        resolve(notes)
      },
      onerror: (error) => { buffers.dispose(); reject(error) },
    })
  })
}
