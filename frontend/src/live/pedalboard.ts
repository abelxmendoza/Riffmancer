import { NATURAL, type VocalChain } from '../studio/presets'

/**
 * Ángel Negr0 vocal pedalboard. Pure data/decisions, no audio code.
 * The engine (live/engine/PedalboardNode.ts) wraps the existing Studio
 * VocalChainNode (gate → EQ → comp → drive → doubler/chorus → delay → reverb)
 * and adds pitch/formant/robot colour in front plus a limiter behind.
 * Pitch/formant/vocoder here are browser approximations, labelled as such.
 */
export interface PedalParams {
  /** Semitones, -12..12. 0 = off. */
  pitch: number
  /** Formant colour -1 (dark/big) .. 1 (bright/small). Approximation via filters. */
  formant: number
  /** Robot/ring-mod colour 0..1. Approximation, not a true vocoder. */
  robot: number
  drive: number
  chorus: number
  doubler: number
  delayMix: number
  reverbMix: number
  gateThreshold: number
  output: number
}

export interface PedalPreset {
  id: string
  name: string
  description: string
  params: PedalParams
  chain: Partial<VocalChain>
}

const base: PedalParams = { pitch: 0, formant: 0, robot: 0, drive: 0, chorus: 0, doubler: 0, delayMix: 0, reverbMix: 0.12, gateThreshold: -50, output: 0 }

export const PEDAL_PRESETS: PedalPreset[] = [
  { id: 'clean', name: 'Clean', description: 'Bypass colour: gate, gentle compression, a little room. Your real voice.', params: { ...base }, chain: {} },
  { id: 'phantom', name: 'Phantom', description: 'Haunting reverb and chorus, voice floating behind the band.', params: { ...base, chorus: 0.55, doubler: 0.3, delayMix: 0.16, reverbMix: 0.5 }, chain: { lowCut: 110, high: 1, compThreshold: -20, reverbDecay: 4.6, reverbPreDelay: 0.05, delayTime: '4n.', delayFeedback: 0.35 } },
  { id: 'demon', name: 'Demon', description: 'Pitch and formant down with saturation. Bigger, darker, not human.', params: { ...base, pitch: -5, formant: -0.8, drive: 0.45, reverbMix: 0.18, gateThreshold: -44 }, chain: { lowCut: 70, low: 3, high: -2, compThreshold: -26, compRatio: 7, driveMix: 0.55, octaveDown: 0.25, reverbDecay: 1.6 } },
  { id: 'cyberpunk', name: 'Cyberpunk', description: 'Robotic distortion and filtered voice (vocoder-style approximation, not a true vocoder).', params: { ...base, formant: 0.5, robot: 0.7, drive: 0.4, delayMix: 0.1, reverbMix: 0.08, gateThreshold: -42 }, chain: { lowCut: 180, highCut: 6500, mid: 4, midFreq: 1800, compThreshold: -28, compRatio: 8, driveMix: 0.6, delayTime: '8n', delayFeedback: 0.3, reverbDecay: 0.9 } },
  { id: 'darkwave', name: 'Darkwave', description: 'Vocal doubling, compression and atmospheric delay. The Batcave lead, as a stomp.', params: { ...base, chorus: 0.25, doubler: 0.45, delayMix: 0.2, reverbMix: 0.34 }, chain: { lowCut: 95, mid: -1, high: 2.5, compThreshold: -22, compRatio: 5, drive: 0.12, driveMix: 0.25, delayTime: '4n', delayFeedback: 0.32, reverbDecay: 3.4, reverbPreDelay: 0.04 } },
  { id: 'industrial', name: 'Industrial', description: 'Gritty distortion, filtered and gated. Machine shout over the kick.', params: { ...base, formant: 0.2, drive: 0.65, reverbMix: 0.07, gateThreshold: -40 }, chain: { lowCut: 160, highCut: 9000, mid: 5, midFreq: 2000, high: -2, compThreshold: -28, compRatio: 8, driveMix: 0.65, doubler: 0.2, reverbDecay: 0.9 } },
]

export function getPedalPreset(id: string): PedalPreset {
  return PEDAL_PRESETS.find((p) => p.id === id) ?? PEDAL_PRESETS[0]
}

export function clampPedalParams(p: Partial<PedalParams>): PedalParams {
  const n = (v: unknown, lo: number, hi: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback
  return {
    pitch: n(p.pitch, -12, 12, 0), formant: n(p.formant, -1, 1, 0), robot: n(p.robot, 0, 1, 0),
    drive: n(p.drive, 0, 1, 0), chorus: n(p.chorus, 0, 1, 0), doubler: n(p.doubler, 0, 1, 0),
    delayMix: n(p.delayMix, 0, 0.8, 0), reverbMix: n(p.reverbMix, 0, 0.85, 0.12),
    gateThreshold: n(p.gateThreshold, -70, -20, -50), output: n(p.output, -12, 6, 0),
  }
}

/** Full Studio chain for a preset + tweaked params. */
export function pedalChain(preset: PedalPreset, params: PedalParams): VocalChain {
  return {
    ...NATURAL, ...preset.chain,
    gate: params.gateThreshold > -69, gateThreshold: params.gateThreshold,
    drive: Math.max(params.drive, preset.chain.drive ?? 0),
    driveMix: params.drive > 0 ? Math.max(preset.chain.driveMix ?? 0, 0.4) : (preset.chain.driveMix ?? 0),
    chorus: params.chorus, doubler: params.doubler,
    delayMix: params.delayMix, reverbMix: params.reverbMix, output: params.output,
  }
}

export function stepPreset(id: string, delta: number): PedalPreset {
  const i = PEDAL_PRESETS.findIndex((p) => p.id === id)
  const next = ((i < 0 ? 0 : i) + delta % PEDAL_PRESETS.length + PEDAL_PRESETS.length) % PEDAL_PRESETS.length
  return PEDAL_PRESETS[next]
}

/** Keyboard: 1-6 presets, space bypass. Returns undefined for other keys. */
export function pedalKey(key: string): { presetId: string } | { bypass: true } | undefined {
  if (key === ' ') return { bypass: true }
  const i = Number(key) - 1
  return Number.isInteger(i) && PEDAL_PRESETS[i] ? { presetId: PEDAL_PRESETS[i].id } : undefined
}

export type MidiAction = 'next' | 'previous' | 'bypass' | `preset:${string}`
export type MidiMap = Record<string, MidiAction>

/** Key for a MIDI message: channel + type + number, e.g. "0:cc:64" / "0:note:60". */
export function midiKey(data: ArrayLike<number>): string | undefined {
  if (data.length < 3) return undefined
  const [status, number, value] = [data[0], data[1], data[2]]
  const type = status & 0xf0
  if (value === 0) return undefined // release / pedal up
  if (type === 0xb0) return `${status & 0x0f}:cc:${number}`
  if (type === 0x90) return `${status & 0x0f}:note:${number}`
  if (type === 0xc0) return `${status & 0x0f}:program:${number}`
  return undefined
}

export function midiAction(map: MidiMap, data: ArrayLike<number>): MidiAction | undefined {
  const key = midiKey(data)
  return key ? map[key] : undefined
}

export const LOW_LATENCY_GUIDANCE =
  'Low latency: set your interface to 48 kHz with a 64–128 sample buffer, wired headphones, ' +
  'and turn off direct monitoring on the interface so you hear only Riffmancer. ' +
  'Browser pitch/formant/robot colour adds a little delay and is an approximation — ' +
  'judge it by feel with your mic before buying any dedicated vocal pedal.'
