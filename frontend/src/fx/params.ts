/**
 * Effect parameter models for the Phase D rack: acid ladder filter,
 * gated reverb send, and drive stage. Audio-free; the Tone.js nodes in
 * fx/engine/nodes.ts consume these. Every value is hand-designed.
 *
 * Faust note: the plan allowed Faust-to-WASM, but there is no faust
 * toolchain in this environment and @grame/faustwasm unpacks to ~34 MB
 * of in-browser DSP compiler — too heavy for a local-first app and
 * unverifiable here. These parameters sit behind the same interface a
 * Faust node would expose, so a .dsp swap later changes only the engine.
 */

export interface AcidParams {
  /** 0..1 how much of the ladder character is in the path. */
  amount: number
  /** Base cutoff Hz the envelope opens from. */
  cutoff: number
  /** Resonance Q of the ladder feedback (squelch). */
  resonance: number
  /** Octaves the input envelope sweeps the cutoff. */
  envOctaves: number
  /** Pre-filter saturation 0..1 (TB-303 drive into the ladder). */
  saturation: number
}

export interface GatedReverbParams {
  /** 0..1 send level. */
  amount: number
  /** Reverb decay seconds before the gate chops it. */
  decay: number
  /** Gate threshold dB: tail below this is cut, the 80s drum/vocal chop. */
  thresholdDb: number
  /** Pre-delay ms so the dry transient stays clear. */
  preDelayMs: number
}

export interface DriveStageParams {
  /** 0..1 drive amount. */
  amount: number
  /** Parallel dry blend 0..1 (1 = fully driven). Industrial bass keeps lows. */
  blend: number
  /** High-pass before drive Hz, keeps mud out of the distortion. */
  tightenHz: number
  /** Low-pass after drive Hz, cab-style fizz control. */
  cabHz: number
}

export const ACID_OFF: AcidParams = { amount: 0, cutoff: 300, resonance: 8, envOctaves: 2.5, saturation: 0.3 }

/** EBM acid bass: squelchy, envelope-driven. */
export const ACID_EBM: AcidParams = { amount: 0.85, cutoff: 220, resonance: 14, envOctaves: 3, saturation: 0.45 }

/** Live bass through the interface: gentler, follows playing dynamics. */
export const ACID_LIVE_BASS: AcidParams = { amount: 0.6, cutoff: 180, resonance: 10, envOctaves: 2, saturation: 0.35 }

export const GATED_REVERB_OFF: GatedReverbParams = { amount: 0, decay: 1.8, thresholdDb: -32, preDelayMs: 18 }

/** Batcave vocal chop: big room, hard gate. */
export const GATED_REVERB_BATCAVE: GatedReverbParams = { amount: 0.5, decay: 2.4, thresholdDb: -30, preDelayMs: 22 }

/** Industrial/metal vocal: shorter, tighter. */
export const GATED_REVERB_INDUSTRIAL: GatedReverbParams = { amount: 0.4, decay: 1.2, thresholdDb: -26, preDelayMs: 10 }

export const DRIVE_OFF: DriveStageParams = { amount: 0, blend: 1, tightenHz: 90, cabHz: 5200 }

/** Industrial bass: driven top, clean lows underneath. */
export const DRIVE_INDUSTRIAL_BASS: DriveStageParams = { amount: 0.75, blend: 0.65, tightenHz: 110, cabHz: 4200 }

/** Metal vocal grit. */
export const DRIVE_METAL_VOCAL: DriveStageParams = { amount: 0.55, blend: 0.8, tightenHz: 160, cabHz: 6500 }

const clamp = (value: number, min: number, max: number) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min

export function clampAcid(p: AcidParams): AcidParams {
  return {
    amount: clamp(p.amount, 0, 1),
    cutoff: clamp(p.cutoff, 60, 4000),
    resonance: clamp(p.resonance, 0.5, 20),
    envOctaves: clamp(p.envOctaves, 0, 4),
    saturation: clamp(p.saturation, 0, 1),
  }
}

export function clampGatedReverb(p: GatedReverbParams): GatedReverbParams {
  return {
    amount: clamp(p.amount, 0, 1),
    decay: clamp(p.decay, 0.2, 6),
    thresholdDb: clamp(p.thresholdDb, -60, -6),
    preDelayMs: clamp(p.preDelayMs, 0, 120),
  }
}

export function clampDrive(p: DriveStageParams): DriveStageParams {
  return {
    amount: clamp(p.amount, 0, 1),
    blend: clamp(p.blend, 0, 1),
    tightenHz: clamp(p.tightenHz, 40, 400),
    cabHz: clamp(p.cabHz, 1200, 12000),
  }
}

/** Rough node budget per effect, for the CPU note in docs/LIVE.md. */
export const FX_NODE_COUNTS = { acid: 7, gatedReverb: 5, drive: 6 } as const
