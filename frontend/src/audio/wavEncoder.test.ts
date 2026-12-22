import { describe, expect, it } from 'vitest'
import { encodePcmWav, encodePcmWavBuffer, extensionForMime, normalizeRecordedBlob } from './wavEncoder'

describe('wavEncoder', () => {
  it('writes a valid 16-bit PCM RIFF/WAVE header and clamped samples', () => {
    const left = new Float32Array([0, 1, -1, 2.5, -2.5])
    const right = new Float32Array([0, 0.5, -0.5, 0.25, -0.25])
    const buffer = encodePcmWavBuffer([left, right], 44_100)
    const blob = encodePcmWav([left, right], 44_100)
    expect(blob.type).toBe('audio/wav')
    expect(blob.size).toBe(buffer.byteLength)

    const bytes = new Uint8Array(buffer)
    const view = new DataView(buffer)
    const ascii = (start: number, len: number) => String.fromCharCode(...bytes.slice(start, start + len))

    expect(ascii(0, 4)).toBe('RIFF')
    expect(ascii(8, 4)).toBe('WAVE')
    expect(ascii(12, 4)).toBe('fmt ')
    expect(ascii(36, 4)).toBe('data')
    expect(view.getUint16(20, true)).toBe(1) // PCM
    expect(view.getUint16(22, true)).toBe(2) // stereo
    expect(view.getUint32(24, true)).toBe(44_100) // sample rate
    expect(view.getUint16(34, true)).toBe(16) // bits per sample
    expect(view.getUint32(40, true)).toBe(5 * 2 * 2) // 5 frames * 2 ch * 2 bytes
    expect(bytes.byteLength).toBe(44 + 20)

    // Frame 1: left = 1 -> 32767, right = 0.5 -> ~16384
    expect(view.getInt16(48, true)).toBe(32767)
    expect(view.getInt16(50, true)).toBe(16384)
    // Frame 3: left = 2.5 clamped to 1 -> 32767
    expect(view.getInt16(56, true)).toBe(32767)
    // Frame 4: left = -2.5 clamped to -1 -> -32768
    expect(view.getInt16(60, true)).toBe(-32768)
  })

  it('maps recorded MIME types to extensions', () => {
    expect(extensionForMime('audio/webm;codecs=opus')).toBe('webm')
    expect(extensionForMime('audio/ogg;codecs=opus')).toBe('ogg')
    expect(extensionForMime('audio/mp4')).toBe('m4a')
    expect(extensionForMime('audio/wav')).toBe('wav')
  })

  it('falls back cleanly to the raw recorded blob when Web Audio decoding is unavailable', async () => {
    const raw = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm;codecs=opus' })
    const result = await normalizeRecordedBlob(raw)
    expect(result.blob).toBe(raw)
    expect(result.extension).toBe('webm')
    expect(result.mimeType).toBe('audio/webm;codecs=opus')
  })
})
