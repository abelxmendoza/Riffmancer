import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'

// The model is downloaded on demand. Audio is passed only to this local worker.
env.allowLocalModels = false
let transcriber: AutomaticSpeechRecognitionPipeline | undefined

self.onmessage = async (event: MessageEvent<{ samples: Float32Array }>) => {
  try {
    self.postMessage({ kind: 'status', message: 'Loading the English speech model…' })
    transcriber ??= await pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', {
      device: 'wasm', dtype: 'q8',
    })
    self.postMessage({ kind: 'status', message: 'Transcribing the AI vocal on this device…' })
    const result = await transcriber(event.data.samples, { return_timestamps: 'word', chunk_length_s: 30, stride_length_s: 5 })
    self.postMessage({ kind: 'result', chunks: result.chunks ?? [] })
  } catch (error) {
    self.postMessage({ kind: 'error', message: error instanceof Error ? error.message : 'Local transcription failed.' })
  }
}
