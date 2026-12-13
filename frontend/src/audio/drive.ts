/**
 * Distortion shapes shared by the instruments and the Studio's vocal chain. Each type is a
 * transfer curve for a wave shaper; pure functions so they can be tested and drawn.
 */

export const DRIVE_TYPES = ['overdrive', 'distortion', 'fuzz', 'tape', 'bitcrush'] as const
export type DriveType = (typeof DRIVE_TYPES)[number]

export const DRIVE_LABELS: Record<DriveType, string> = {
  overdrive: 'Overdrive (warm amp)',
  distortion: 'Distortion (hard)',
  fuzz: 'Fuzz (buzzy, broken)',
  tape: 'Tape (soft saturation)',
  bitcrush: 'Bitcrush (8-bit grit)',
}

export const isDriveType = (value: unknown): value is DriveType => (DRIVE_TYPES as readonly unknown[]).includes(value)

/** One output sample for input x in [-1, 1] at amount 0–1. */
export function driveShape(type: DriveType, amount: number, x: number): number {
  const a = Math.max(0, Math.min(1, amount))
  switch (type) {
    case 'overdrive': {
      // Soft, symmetric tube-style clipping.
      const k = 1 + a * 14
      return Math.tanh(k * x) / Math.tanh(k)
    }
    case 'distortion': {
      // The classic hard curve (same formula as Tone.Distortion), so older sounds keep their character.
      const k = a * 100
      const deg = Math.PI / 180
      return ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x))
    }
    case 'fuzz': {
      // Lopsided and squared off: the top half clips hard, the bottom half sags, like a dying transistor.
      const k = 2 + a * 40
      const y = x >= 0 ? 1 - Math.exp(-k * x) : -(1 - Math.exp(k * 0.55 * x)) * 0.8
      return Math.max(-0.92, Math.min(0.92, y)) / 0.92
    }
    case 'tape': {
      // Gentle compression of the peaks with a little warmth.
      const k = 0.5 + a * 6
      return ((1 + k) * x) / (1 + k * Math.abs(x))
    }
    case 'bitcrush': {
      // Fewer loudness steps the more you turn it up: 8 bits clean-ish, 2 bits wrecked.
      const bits = 8 - a * 6
      const steps = 2 ** bits / 2
      return Math.round(x * steps) / steps
    }
  }
}

export function driveCurve(type: DriveType, amount: number, length = 2048): Float32Array {
  const curve = new Float32Array(length)
  for (let index = 0; index < length; index += 1) curve[index] = driveShape(type, amount, (index / (length - 1)) * 2 - 1)
  return curve
}

/** Tone control 0–1 → the low-pass after the shaper, 700 Hz (dark) to 16 kHz (fizzy). */
export const driveToneHz = (tone: number) => 700 * 2 ** (Math.max(0, Math.min(1, tone)) * Math.log2(16000 / 700))

/** Rough level drop so turning distortion up doesn't just make things louder. */
export const driveMakeup = (type: DriveType, amount: number) => {
  const a = Math.max(0, Math.min(1, amount))
  if (type === 'bitcrush') return 1
  if (type === 'tape') return 1 - a * 0.25
  return 1 - a * 0.45
}
