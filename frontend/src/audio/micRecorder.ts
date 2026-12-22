/**
 * Lightweight browser microphone recorder behind a minimal interface.
 * Releases microphone tracks immediately on stop or error so the browser indicator clears cleanly.
 */

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
]

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined
  }
  return PREFERRED_MIME_TYPES.find((candidate) => MediaRecorder.isTypeSupported(candidate))
}

export class MicRecorder {
  private stream?: MediaStream
  private recorder?: MediaRecorder
  private chunks: Blob[] = []
  private recording = false

  get isRecording(): boolean {
    return this.recording
  }

  async start(): Promise<void> {
    if (this.recording) return
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone recording is not available in this browser.')
    }
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('Audio recording (MediaRecorder) is not supported in this browser.')
    }

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const mimeType = pickMimeType()
    try {
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      this.stream = stream
      this.recorder = recorder
      this.chunks = []
      recorder.addEventListener('dataavailable', (event) => {
        if (event.data && event.data.size > 0) this.chunks.push(event.data)
      })
      recorder.start()
      this.recording = true
    } catch (reason) {
      stream.getTracks().forEach((track) => track.stop())
      throw reason
    }
  }

  async stop(): Promise<Blob> {
    const recorder = this.recorder
    if (!recorder || !this.recording) {
      throw new Error('No active microphone recording.')
    }
    this.recording = false
    return new Promise<Blob>((resolve, reject) => {
      const finalize = () => {
        const mimeType = recorder.mimeType || this.chunks[0]?.type || 'audio/webm'
        const blob = new Blob(this.chunks, { type: mimeType })
        this.cleanup()
        resolve(blob)
      }
      recorder.addEventListener('stop', finalize, { once: true })
      recorder.addEventListener('error', () => {
        this.cleanup()
        reject(new Error('Microphone recording failed.'))
      }, { once: true })
      try {
        recorder.stop()
      } catch (reason) {
        this.cleanup()
        reject(reason instanceof Error ? reason : new Error('Could not stop microphone recording.'))
      }
    })
  }

  dispose(): void {
    if (this.recorder && this.recording) {
      try { this.recorder.stop() } catch { /* ignore */ }
    }
    this.recording = false
    this.cleanup()
  }

  private cleanup(): void {
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = undefined
    this.recorder = undefined
    this.chunks = []
  }
}
