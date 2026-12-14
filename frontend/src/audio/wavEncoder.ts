/**
 * Pure PCM WAV encoder and recorded-blob normalizer.
 * Converts browser MediaRecorder blobs (WebM/Opus, Ogg, M4A) into standard 16-bit PCM WAV
 * when Web Audio decoding is available, so takes play everywhere and carry exact RIFF duration
 * headers for FFprobe and Demucs. Falls back safely to the original recorded blob otherwise.
 */

export function extensionForMime(mimeType: string): string {
  const lowered = mimeType.toLowerCase()
  if (lowered.includes('wav')) return 'wav'
  if (lowered.includes('ogg')) return 'ogg'
  if (lowered.includes('mp4') || lowered.includes('m4a') || lowered.includes('aac')) return 'm4a'
  if (lowered.includes('mpeg') || lowered.includes('mp3')) return 'mp3'
  if (lowered.includes('flac')) return 'flac'
  return 'webm'
}

export function encodePcmWavBuffer(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const numChannels = Math.max(1, channels.length)
  const frameCount = channels[0]?.length ?? 0
  const bytesPerSample = 2
  const blockAlign = numChannels * bytesPerSample
  const byteRate = sampleRate * blockAlign
  const dataSize = frameCount * blockAlign
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true) // PCM header chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, byteRate, true)
  view.setUint16(32, blockAlign, true)
  view.setUint16(34, bytesPerSample * 8, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let frame = 0; frame < frameCount; frame++) {
    for (let channel = 0; channel < numChannels; channel++) {
      const raw = channels[channel]?.[frame] ?? 0
      const clamped = Math.max(-1, Math.min(1, Number.isFinite(raw) ? raw : 0))
      view.setInt16(offset, clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff), true)
      offset += 2
    }
  }

  return buffer
}

export function encodePcmWav(channels: Float32Array[], sampleRate: number): Blob {
  return new Blob([encodePcmWavBuffer(channels, sampleRate)], { type: 'audio/wav' })
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let index = 0; index < text.length; index++) {
    view.setUint8(offset + index, text.charCodeAt(index))
  }
}

export interface NormalizedRecording {
  blob: Blob
  extension: string
  mimeType: string
  durationSeconds?: number
}

export async function normalizeRecordedBlob(raw: Blob): Promise<NormalizedRecording> {
  const mimeType = raw.type || 'audio/webm'
  const fallbackExtension = extensionForMime(mimeType)
  if (fallbackExtension === 'wav') {
    return { blob: raw, extension: 'wav', mimeType: 'audio/wav' }
  }

  const AudioContextCtor = typeof window !== 'undefined'
    ? (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
    : undefined

  if (!AudioContextCtor || typeof raw.arrayBuffer !== 'function') {
    return { blob: raw, extension: fallbackExtension, mimeType }
  }

  let context: AudioContext | undefined
  try {
    context = new AudioContextCtor()
    const arrayBuffer = await raw.arrayBuffer()
    const decoded = await context.decodeAudioData(arrayBuffer.slice(0))
    const channels: Float32Array[] = []
    for (let index = 0; index < decoded.numberOfChannels; index++) {
      channels.push(decoded.getChannelData(index))
    }
    const wav = encodePcmWav(channels, decoded.sampleRate)
    return {
      blob: wav,
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: decoded.duration,
    }
  } catch {
    return { blob: raw, extension: fallbackExtension, mimeType }
  } finally {
    if (context) {
      await context.close().catch(() => undefined)
    }
  }
}
