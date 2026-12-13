/**
 * Arpeggiator logic, audio-free. The engine asks for the note at each
 * step; tempo sync comes from the caller passing the band BPM.
 */

export type ArpPattern = 'up' | 'down' | 'up-down' | 'random'
export type ArpDivision = '4n' | '8n' | '8n.' | '16n' | '32n'

export interface ArpSettings {
  on: boolean
  pattern: ArpPattern
  division: ArpDivision
  /** Extra octaves stacked above the held notes (0-3). */
  octaves: number
  /** Note length as a fraction of the step (0.1-1). */
  gate: number
}

export const DEFAULT_ARP: ArpSettings = { on: false, pattern: 'up', division: '16n', octaves: 1, gate: 0.7 }

export const ARP_DIVISIONS: ArpDivision[] = ['4n', '8n', '8n.', '16n', '32n']

const DIVISION_BEATS: Record<ArpDivision, number> = { '4n': 1, '8n': 0.5, '8n.': 0.75, '16n': 0.25, '32n': 0.125 }

export function arpStepSeconds(bpm: number, division: ArpDivision): number {
  const safeBpm = Number.isFinite(bpm) && bpm > 0 ? bpm : 120
  return (60 / safeBpm) * DIVISION_BEATS[division]
}

/** Held notes expanded across the octave range, sorted, deduplicated. */
export function expandArpNotes(held: number[], octaves: number): number[] {
  const extra = Math.max(0, Math.min(3, Math.trunc(octaves)))
  const notes = new Set<number>()
  for (const note of held) {
    for (let octave = 0; octave <= extra; octave += 1) {
      const value = note + octave * 12
      if (value >= 0 && value <= 127) notes.add(value)
    }
  }
  return [...notes].sort((a, b) => a - b)
}

/** Deterministic pseudo-random from a step index, so tests and replays agree. */
function seededRandom(step: number): number {
  let x = (step + 1) * 2654435761
  x ^= x >> 13
  x = Math.imul(x, 1274126177)
  x ^= x >> 16
  return (x >>> 0) / 4294967296
}

/** Note for a given arp step, or undefined when nothing is held. */
export function arpNoteAt(held: number[], settings: ArpSettings, step: number): number | undefined {
  const notes = expandArpNotes(held, settings.octaves)
  if (!notes.length) return undefined
  if (notes.length === 1) return notes[0]
  switch (settings.pattern) {
    case 'down':
      return notes[notes.length - 1 - (step % notes.length)]
    case 'up-down': {
      const cycle = notes.length * 2 - 2
      const position = step % cycle
      return notes[position < notes.length ? position : cycle - position]
    }
    case 'random':
      return notes[Math.floor(seededRandom(step) * notes.length)]
    case 'up':
    default:
      return notes[step % notes.length]
  }
}

export function clampArp(settings: ArpSettings): ArpSettings {
  return {
    on: Boolean(settings.on),
    pattern: (['up', 'down', 'up-down', 'random'] as ArpPattern[]).includes(settings.pattern) ? settings.pattern : 'up',
    division: ARP_DIVISIONS.includes(settings.division) ? settings.division : '16n',
    octaves: Math.max(0, Math.min(3, Math.trunc(settings.octaves) || 0)),
    gate: Number.isFinite(settings.gate) ? Math.max(0.1, Math.min(1, settings.gate)) : 0.7,
  }
}
