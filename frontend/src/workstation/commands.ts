import { ARP_DIVISIONS, type ArpDivision, type ArpPattern } from './arp'

/**
 * External AI control command vocabulary — the same words Fret uses,
 * as structured JSON. Parsed and validated here (audio-free) so the
 * backend queue, the frontend poller, and Fret all speak one language.
 * Full docs: docs/AI_CONTROL.md.
 */

export type ControlCommand =
  | { command: 'genre'; genre: string }
  | { command: 'tempo'; bpm: number }
  | { command: 'play' }
  | { command: 'stop' }
  | { command: 'fill' }
  | { command: 'preset'; preset: string }
  | { command: 'arp'; on?: boolean; pattern?: ArpPattern; division?: ArpDivision; octaves?: number; gate?: number }
  | { command: 'octave'; shift: number }
  | { command: 'split'; note: number }
  | { command: 'chord'; degree: number }
  | { command: 'note'; midi: number; velocity?: number; seconds?: number }
  | { command: 'setlist-next' }
  | { command: 'setlist-previous' }

export const CONTROL_COMMAND_NAMES = [
  'genre', 'tempo', 'play', 'stop', 'fill', 'preset', 'arp',
  'octave', 'split', 'chord', 'note', 'setlist-next', 'setlist-previous',
] as const

const PATTERNS: ArpPattern[] = ['up', 'down', 'up-down', 'random']

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

/** Returns the validated command, or an error string naming the problem. */
export function parseControlCommand(input: unknown): ControlCommand | { error: string } {
  if (!isRecord(input) || typeof input.command !== 'string') {
    return { error: 'Expected a JSON object with a "command" string.' }
  }
  switch (input.command) {
    case 'genre':
      return typeof input.genre === 'string' && input.genre
        ? { command: 'genre', genre: input.genre }
        : { error: 'genre needs a "genre" id string, e.g. {"command":"genre","genre":"darkwave"}.' }
    case 'tempo': {
      const bpm = num(input.bpm)
      return bpm !== undefined
        ? { command: 'tempo', bpm: clamp(Math.round(bpm), 40, 240) }
        : { error: 'tempo needs a numeric "bpm".' }
    }
    case 'play':
    case 'stop':
    case 'fill':
    case 'setlist-next':
    case 'setlist-previous':
      return { command: input.command }
    case 'preset':
      return typeof input.preset === 'string' && input.preset
        ? { command: 'preset', preset: input.preset }
        : { error: 'preset needs a "preset" id string.' }
    case 'arp': {
      const command: Extract<ControlCommand, { command: 'arp' }> = { command: 'arp' }
      if (typeof input.on === 'boolean') command.on = input.on
      if (typeof input.pattern === 'string' && PATTERNS.includes(input.pattern as ArpPattern)) {
        command.pattern = input.pattern as ArpPattern
      } else if (input.pattern !== undefined) {
        return { error: `arp pattern must be one of ${PATTERNS.join(', ')}.` }
      }
      if (typeof input.division === 'string' && ARP_DIVISIONS.includes(input.division as ArpDivision)) {
        command.division = input.division as ArpDivision
      } else if (input.division !== undefined) {
        return { error: `arp division must be one of ${ARP_DIVISIONS.join(', ')}.` }
      }
      const octaves = num(input.octaves)
      if (octaves !== undefined) command.octaves = clamp(Math.trunc(octaves), 0, 3)
      const gate = num(input.gate)
      if (gate !== undefined) command.gate = clamp(gate, 0.1, 1)
      return command
    }
    case 'octave': {
      const shift = num(input.shift)
      return shift !== undefined
        ? { command: 'octave', shift: clamp(Math.trunc(shift), -3, 3) }
        : { error: 'octave needs a numeric "shift" (-3..3).' }
    }
    case 'split': {
      const note = num(input.note)
      return note !== undefined
        ? { command: 'split', note: clamp(Math.trunc(note), 36, 84) }
        : { error: 'split needs a numeric MIDI "note".' }
    }
    case 'chord': {
      const degree = num(input.degree)
      return degree !== undefined
        ? { command: 'chord', degree: clamp(Math.trunc(degree), 1, 7) }
        : { error: 'chord needs a numeric "degree" (1-7).' }
    }
    case 'note': {
      const midi = num(input.midi)
      if (midi === undefined) return { error: 'note needs a numeric "midi" (0-127).' }
      const velocity = num(input.velocity)
      const seconds = num(input.seconds)
      return {
        command: 'note',
        midi: clamp(Math.trunc(midi), 0, 127),
        velocity: velocity === undefined ? 0.85 : clamp(velocity, 0.05, 1),
        seconds: seconds === undefined ? 0.6 : clamp(seconds, 0.05, 8),
      }
    }
    default:
      return { error: `Unknown command "${input.command}". Known: ${CONTROL_COMMAND_NAMES.join(', ')}.` }
  }
}

export function isControlError(result: ControlCommand | { error: string }): result is { error: string } {
  return 'error' in result
}
