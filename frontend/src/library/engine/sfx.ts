import type { SfxPreset } from '../catalog'

/**
 * Synthesized sound effects: raw Web Audio recipes, rendered offline so the
 * same render can preview in the Library and be sent into the Studio as a
 * WAV. No audio files, no sample packs.
 */

function noiseBuffer(context: BaseAudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  return buffer
}

function envelope(context: BaseAudioContext, peak: number, attack: number, decay: number): GainNode {
  const gain = context.createGain()
  const now = 0
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(peak, now + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + attack + decay)
  return gain
}

function tone(context: BaseAudioContext, destination: AudioNode, type: OscillatorType, from: number, to: number, seconds: number, peak = 0.7) {
  const oscillator = context.createOscillator()
  oscillator.type = type
  oscillator.frequency.setValueAtTime(from, 0)
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, to), seconds)
  oscillator.connect(envelope(context, peak, 0.005, seconds)).connect(destination)
  oscillator.start(0)
  oscillator.stop(seconds + 0.05)
}

function noise(context: BaseAudioContext, destination: AudioNode, seconds: number, filterType: BiquadFilterType, from: number, to: number, peak = 0.5, q = 1) {
  const source = context.createBufferSource()
  source.buffer = noiseBuffer(context, seconds)
  const filter = context.createBiquadFilter()
  filter.type = filterType
  filter.Q.value = q
  filter.frequency.setValueAtTime(from, 0)
  filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), seconds)
  source.connect(filter).connect(envelope(context, peak, 0.01, seconds)).connect(destination)
  source.start(0)
}

function build(context: BaseAudioContext, preset: SfxPreset) {
  const out = context.createGain()
  out.gain.value = 0.9
  out.connect(context.destination)
  const { kind, seconds, freq } = preset
  switch (kind) {
    case 'riser': noise(context, out, seconds, 'bandpass', 300, 6000, 0.6, 2); tone(context, out, 'sawtooth', freq, freq * 4, seconds, 0.12); break
    case 'noise-sweep': noise(context, out, seconds, 'bandpass', freq, 200, 0.6, 2); break
    case 'sub-drop': tone(context, out, 'sine', freq, 28, seconds, 0.95); break
    case 'metal-hit': [1, 1.48, 2.09, 2.94].forEach((ratio) => tone(context, out, 'square', freq * ratio, freq * ratio * 0.98, seconds, 0.16)); noise(context, out, 0.08, 'highpass', 3000, 3000, 0.3); break
    case 'bell': [1, 2.02, 2.74, 3.76].forEach((ratio, index) => tone(context, out, 'sine', freq * ratio, freq * ratio, seconds, 0.5 / (index + 1))); break
    case 'vinyl': noise(context, out, seconds, 'lowpass', 4000, 4000, 0.05); break
    case 'kick': tone(context, out, 'sine', freq, 42, seconds, 0.95); noise(context, out, 0.03, 'highpass', 2000, 2000, 0.2); break
    case 'snare': noise(context, out, seconds, 'bandpass', 1800, 1200, 0.6); tone(context, out, 'triangle', freq, freq * 0.8, 0.12, 0.4); break
    case 'hat': noise(context, out, seconds, 'highpass', freq, freq, 0.35); break
    case 'cowbell': [587, 845].forEach((f) => tone(context, out, 'square', f, f, seconds, 0.22)); break
    case 'siren': {
      const oscillator = context.createOscillator()
      oscillator.type = 'triangle'
      oscillator.frequency.setValueAtTime(freq, 0)
      for (let i = 1; i <= 4; i += 1) oscillator.frequency.linearRampToValueAtTime(i % 2 ? freq * 1.5 : freq, (seconds / 4) * i)
      oscillator.connect(envelope(context, 0.4, 0.02, seconds)).connect(out)
      oscillator.start(0)
      oscillator.stop(seconds + 0.05)
      break
    }
    case 'glitch': {
      for (let i = 0; i < 12; i += 1) {
        const at = (seconds / 12) * i
        const oscillator = context.createOscillator()
        oscillator.type = 'square'
        oscillator.frequency.value = freq * (0.5 + Math.random() * 2)
        const gain = context.createGain()
        gain.gain.setValueAtTime(0.25, at)
        gain.gain.setValueAtTime(0.0001, at + seconds / 14)
        oscillator.connect(gain).connect(out)
        oscillator.start(at)
        oscillator.stop(at + seconds / 12)
      }
      break
    }
  }
}

export async function renderSfx(preset: SfxPreset): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, Math.ceil(44100 * preset.seconds), 44100)
  build(context, preset)
  return context.startRendering()
}

let previewContext: AudioContext | undefined

export async function previewBuffer(buffer: AudioBuffer): Promise<void> {
  previewContext ??= new AudioContext()
  await previewContext.resume()
  const source = previewContext.createBufferSource()
  source.buffer = buffer
  source.connect(previewContext.destination)
  source.start()
}

export async function previewBlob(blob: Blob): Promise<void> {
  previewContext ??= new AudioContext()
  await previewContext.resume()
  const buffer = await previewContext.decodeAudioData(await blob.arrayBuffer())
  await previewBuffer(buffer)
}

/** 16-bit PCM WAV from an AudioBuffer (for sending SFX/recordings to the Studio). */
export function bufferToWavBlob(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels)
  const length = buffer.length * channels * 2 + 44
  const view = new DataView(new ArrayBuffer(length))
  const write = (offset: number, text: string) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)) }
  write(0, 'RIFF'); view.setUint32(4, length - 8, true); write(8, 'WAVEfmt ')
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true)
  view.setUint32(24, buffer.sampleRate, true); view.setUint32(28, buffer.sampleRate * channels * 2, true)
  view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); write(36, 'data')
  view.setUint32(40, length - 44, true)
  let offset = 44
  for (let i = 0; i < buffer.length; i += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      const sample = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[i]))
      view.setInt16(offset, sample * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' })
}
