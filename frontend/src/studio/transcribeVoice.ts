import { splitTranscriptSegments, transcriptLines, type SpeechChunk, type TranscriptLine } from './vocalTranscript'

/** Resample only the isolated guide clip to the mono 16 kHz input Whisper expects. */
export async function transcribeVoice(buffer: AudioBuffer, offset: number, length: number, start: number,
  status: (message: string) => void, signal: AbortSignal): Promise<TranscriptLine[]> {
  if (signal.aborted) throw new Error('Transcription cancelled.')
  const duration = Math.min(length, buffer.duration - offset)
  if (duration <= 0 || offset < 0) throw new Error('The guide vocal is empty.')
  const context = new OfflineAudioContext(1, Math.ceil(duration * 16000), 16000)
  const source = context.createBufferSource()
  source.buffer = buffer
  source.connect(context.destination)
  source.start(0, offset, duration)
  const rendered = await context.startRendering()
  if (signal.aborted) throw new Error('Transcription cancelled.')
  const samples = rendered.getChannelData(0).slice()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./transcribeWorker.ts', import.meta.url), { type: 'module' })
    const finish = () => { worker.terminate(); signal.removeEventListener('abort', abort) }
    const abort = () => { finish(); reject(new Error('Transcription cancelled.')) }
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = (event: MessageEvent<{ kind: string; message?: string; chunks?: SpeechChunk[] }>) => {
      const data = event.data
      if (data.kind === 'status') { status(data.message ?? 'Working…'); return }
      finish()
      if (data.kind === 'error') reject(new Error(data.message ?? 'Transcription failed.'))
      else {
        const lines = transcriptLines(splitTranscriptSegments(data.chunks ?? [], duration), start, start + duration)
        if (!lines.length) reject(new Error('No timed words were detected. Edit the words manually or try a clearer lead stem.'))
        else resolve(lines)
      }
    }
    worker.onerror = () => { finish(); reject(new Error('The local speech model could not start in this browser.')) }
    worker.postMessage({ samples }, [samples.buffer])
  })
}
