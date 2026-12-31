import { splitTranscriptSegments, transcriptLines, type SpeechChunk, type TranscriptLine } from './vocalTranscript'
import type { Onset } from './acousticTiming'

interface VoiceAnalysis { chunks: SpeechChunk[]; onsets: Onset[]; acousticWarning?: string }

export function transcriptionError(message: string): string {
  if (/cross.attention|token.timestamps|alignment.heads/i.test(message))
    return 'This model could not provide word timestamps. Your timing was kept. Retry or use Tap along.'
  if (/fetch|network|download|http|load|connection/i.test(message))
    return 'The local speech model could not be loaded. Check your connection and retry, or use Tap along.'
  if (/memory|alloc|out of bounds/i.test(message))
    return 'The browser ran out of resources for the speech model. Close other tabs and retry.'
  return message || 'Local transcription failed. Your timing was kept.'
}

/** Resample only the isolated guide clip to the mono 16 kHz input Whisper expects. */
export async function transcribeVoice(buffer: AudioBuffer, offset: number, length: number, start: number,
  status: (message: string) => void, signal: AbortSignal): Promise<TranscriptLine[]> {
  const { chunks } = await transcribeChunks(buffer, offset, length, status, signal, false)
  const duration = Math.min(length, buffer.duration - offset)
  const lines = transcriptLines(splitTranscriptSegments(chunks, duration), start, start + duration)
  if (!lines.length) throw new Error('No timed words were detected. Edit the words manually or try a clearer lead stem.')
  return lines
}

/** Word timestamps remain relative to the clip until the caller places them on the timeline. */
export async function transcribeVoiceWords(buffer: AudioBuffer, offset: number, length: number,
  status: (message: string) => void, signal: AbortSignal): Promise<VoiceAnalysis> {
  return transcribeChunks(buffer, offset, length, status, signal, true)
}

async function transcribeChunks(buffer: AudioBuffer, offset: number, length: number,
  status: (message: string) => void, signal: AbortSignal, wordLevel: boolean): Promise<VoiceAnalysis> {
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
    worker.onmessage = (event: MessageEvent<{ kind: string; message?: string; chunks?: SpeechChunk[]; onsets?: Onset[]; acousticWarning?: string }>) => {
      const data = event.data
      if (data.kind === 'status') { status(data.message ?? 'Working…'); return }
      finish()
      if (data.kind === 'error') reject(new Error(transcriptionError(data.message ?? '')))
      else {
        resolve({ chunks: data.chunks ?? [], onsets: data.onsets ?? [], acousticWarning: data.acousticWarning })
      }
    }
    worker.onerror = () => { finish(); reject(new Error('The local speech model could not start in this browser.')) }
    worker.postMessage({ samples, wordLevel }, [samples.buffer])
  })
}
