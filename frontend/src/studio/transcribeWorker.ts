import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import { acousticOnsets } from './acousticTiming'

// The model is downloaded on demand. Audio is passed only to this local worker.
env.allowLocalModels = false
let transcriber: AutomaticSpeechRecognitionPipeline | undefined
let wordTranscriber: AutomaticSpeechRecognitionPipeline | undefined

self.onmessage = async (event: MessageEvent<{ samples: Float32Array; wordLevel?: boolean }>) => {
  try {
    self.postMessage({ kind: 'status', message: 'Loading the English speech model…' })
    // The Xenova export includes cross-attention outputs required for word timestamps.
    // The onnx-community export used for segment transcription does not.
    const model = event.data.wordLevel
      ? (wordTranscriber ??= await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en', { device: 'wasm', dtype: 'q8' }))
      : (transcriber ??= await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', { device: 'wasm', dtype: 'q8' }))
    self.postMessage({ kind: 'status', message: 'Transcribing the AI vocal on this device…' })
    const result = await model(event.data.samples, { return_timestamps: event.data.wordLevel ? 'word' : true, chunk_length_s: 30, stride_length_s: 5 })
    let onsets: ReturnType<typeof acousticOnsets> = []
    let acousticWarning: string | undefined
    if (event.data.wordLevel) {
      try { onsets = acousticOnsets(event.data.samples, 16000) }
      catch { acousticWarning = 'Waveform analysis failed. Word timestamps were used without acoustic refinement.' }
    }
    self.postMessage({ kind: 'result', chunks: result.chunks ?? [], onsets, acousticWarning })
  } catch (error) {
    self.postMessage({ kind: 'error', message: error instanceof Error ? error.message : 'Local transcription failed.' })
  }
}
