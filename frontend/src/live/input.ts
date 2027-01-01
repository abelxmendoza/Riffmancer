import { VOCAL_PRESETS } from '../studio/presets'
import { clampPedalParams, getPedalPreset, type MidiMap, type PedalParams } from './pedalboard'

/**
 * Live input monitoring rules. Pure data and decisions — no audio code — so
 * preset ranges, latency estimates, and error wording are unit tested. The
 * audio graph lives in live/engine/InputMonitor.ts.
 */

export type InputKind = 'bass' | 'vocal'

export interface BassPreset {
  id: string
  name: string
  description: string
  /** High-pass in Hz: kills rumble below the bass's lowest notes. */
  highPass: number
  /** Drive amount 0–1 and blend 0–1. */
  drive: number
  driveMix: number
  /** Cab-style low-pass in Hz: a real cab rolls off the fizzy top. */
  cabLowPass: number
  /** Mid presence bell: center Hz and gain dB (post-punk bass lives in the mids). */
  /** Phase D fx rack routing for this preset. */
  fx?: 'industrial'
  midFreq: number
  midGain: number
  compThreshold: number
  compRatio: number
  /** Output trim in dB. */
  output: number
}

export const BASS_PRESETS: BassPreset[] = [
  {
    id: 'bass-clean', name: 'Clean DI',
    description: 'Direct bass with cab-style top roll-off and gentle compression. Darkwave/post-punk foundation.',
    highPass: 35, drive: 0, driveMix: 0, cabLowPass: 4200, midFreq: 700, midGain: 2,
    compThreshold: -18, compRatio: 3, output: 0,
  },
  {
    id: 'bass-drive', name: 'Driven',
    description: 'Grit blended under the clean low end so the notes stay heavy. EBM/industrial and punk.',
    highPass: 40, drive: 0.55, driveMix: 0.45, cabLowPass: 3600, midFreq: 900, midGain: 3,
    compThreshold: -20, compRatio: 4, output: -1,
  },
  {
    id: 'bass-industrial', name: 'Industrial (drive stage + acid)',
    description: 'Parallel drive stage keeps the fundamental while the top snarls; envelope acid ladder adds squelch when you dig in.',
    highPass: 40, drive: 0, driveMix: 0, cabLowPass: 5200, midFreq: 800, midGain: 2,
    compThreshold: -16, compRatio: 4, output: -1, fx: 'industrial',
  },
]

export function getBassPreset(id: string): BassPreset {
  return BASS_PRESETS.find((preset) => preset.id === id) ?? BASS_PRESETS[0]
}

/** Vocal presets reuse the Studio chains, so live monitoring sounds like Studio playback. */
export const VOCAL_INPUT_PRESETS = VOCAL_PRESETS.filter((preset) => preset.role === 'lead' || preset.role === 'scream')

export function getVocalInputPreset(id: string) {
  return VOCAL_INPUT_PRESETS.find((preset) => preset.id === id) ?? VOCAL_INPUT_PRESETS[0]
}

export interface InputSettings {
  kind: InputKind
  bassPresetId: string
  vocalPresetId: string
  /** Input gain 0–2 (1 = unity). */
  gain: number
  muted: boolean
  /** Abel confirms headphones; without them the panel keeps the feedback warning up. */
  headphones: boolean
  /** A/B: bypass the Phase D fx rack to hear exactly what it adds. */
  fxBypass: boolean
  /** Gated reverb send amount 0-1 for mic monitoring. */
  gatedReverb: number
  /** Vocal pedalboard stomp preset + tweaks (Ángel Negr0 live garage). */
  pedalPresetId: string
  pedalParams: PedalParams
  pedalBypass: boolean
  midiMap: MidiMap
}

export const DEFAULT_INPUT_SETTINGS: InputSettings = {
  kind: 'bass',
  bassPresetId: 'bass-clean',
  vocalPresetId: 'darkwave-lead',
  gain: 1,
  muted: false,
  headphones: false,
  fxBypass: false,
  gatedReverb: 0,
  pedalPresetId: 'darkwave',
  pedalParams: getPedalPreset('darkwave').params,
  pedalBypass: false,
  midiMap: {},
}

export function clampGain(gain: number): number {
  if (!Number.isFinite(gain)) return 1
  return Math.min(2, Math.max(0, gain))
}

/** Feedback risk: monitoring live input through speakers in the same room. */
export function feedbackRisk(settings: Pick<InputSettings, 'muted' | 'headphones'>, monitoring: boolean): boolean {
  return monitoring && !settings.muted && !settings.headphones
}

/**
 * Round-trip latency estimate in milliseconds from what the browser reports.
 * This is an estimate, not a measurement: input latency is not exposed, so we
 * approximate it with the output side. Label it as an estimate in the UI.
 */
export function latencyEstimateMs(context: { outputLatency?: number; baseLatency?: number; sampleRate?: number }): number | undefined {
  const output = typeof context.outputLatency === 'number' && context.outputLatency > 0 ? context.outputLatency : undefined
  const base = typeof context.baseLatency === 'number' && context.baseLatency > 0 ? context.baseLatency : undefined
  if (output === undefined && base === undefined) return undefined
  // Output path plus a same-sized input path approximation.
  return Math.round(((output ?? 0) + (base ?? 0)) * 2 * 1000)
}

export function latencyVerdict(ms: number | undefined): string {
  if (ms === undefined) return 'Latency unknown — this browser does not report it. Judge by feel; wired headphones and a small buffer in your interface settings help.'
  if (ms <= 15) return `≈${ms} ms estimated round trip — tight enough to play against the band.`
  if (ms <= 30) return `≈${ms} ms estimated round trip — playable; you may feel slight lag on fast parts.`
  return `≈${ms} ms estimated round trip — noticeable lag. Lower the buffer size in your interface settings and use wired headphones.`
}

/** Turns getUserMedia failures into one actionable sentence. */
export function inputErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : ''
  const message = error instanceof Error ? error.message : String(error)
  if (name === 'NotAllowedError' || /permission|denied/i.test(message)) {
    return 'Microphone access was blocked. Allow mic access for this site in the browser address bar, then try again — your bass/mic comes in through the same permission.'
  }
  if (name === 'NotFoundError' || /no.*device|not found/i.test(message)) {
    return 'No audio input found. Plug in your audio interface (or mic), check the cable, then try again.'
  }
  if (name === 'NotReadableError' || /in use|busy|could not start/i.test(message)) {
    return 'The input device is busy or unreadable — another app may be holding it. Close other audio apps and try again.'
  }
  if (/secure|https|localhost/i.test(message)) {
    return 'Live input needs a secure page (https or localhost). Open Riffmancer that way and try again.'
  }
  return `Live input could not start: ${message}`
}

const STORAGE_KEY = 'riffmancer.live.input'

export function loadInputSettings(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): InputSettings {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_INPUT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<InputSettings>
    return {
      kind: parsed.kind === 'vocal' ? 'vocal' : 'bass',
      bassPresetId: getBassPreset(typeof parsed.bassPresetId === 'string' ? parsed.bassPresetId : '').id,
      vocalPresetId: getVocalInputPreset(typeof parsed.vocalPresetId === 'string' ? parsed.vocalPresetId : '').id,
      gain: clampGain(typeof parsed.gain === 'number' ? parsed.gain : 1),
      muted: Boolean(parsed.muted),
      headphones: Boolean(parsed.headphones),
      fxBypass: Boolean(parsed.fxBypass),
      gatedReverb: typeof parsed.gatedReverb === 'number' && Number.isFinite(parsed.gatedReverb)
        ? Math.min(1, Math.max(0, parsed.gatedReverb)) : 0,
      pedalPresetId: getPedalPreset(typeof parsed.pedalPresetId === 'string' ? parsed.pedalPresetId : '').id,
      pedalParams: clampPedalParams({ ...getPedalPreset(typeof parsed.pedalPresetId === 'string' ? parsed.pedalPresetId : '').params, ...((parsed.pedalParams ?? {}) as Partial<PedalParams>) }),
      pedalBypass: Boolean(parsed.pedalBypass),
      midiMap: (parsed.midiMap && typeof parsed.midiMap === 'object') ? parsed.midiMap as MidiMap : {},
    }
  } catch {
    return DEFAULT_INPUT_SETTINGS
  }
}

export function saveInputSettings(settings: InputSettings, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage blocked: settings still work for the session.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}
