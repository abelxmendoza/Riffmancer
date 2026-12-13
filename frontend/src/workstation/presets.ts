import { patch } from '../beatmaker/genres/patches'
import type { SynthPatch } from '../beatmaker/genres'

/**
 * Virtual Workstation sound bank: synthesized approximations in the
 * character of workstation categories (Roland FANTOM / Yamaha MX class).
 * No samples, no copied workstation sounds — every patch is hand-designed
 * for the existing SynthChannel engine.
 */

export type WorkstationCategory = 'Piano' | 'Strings/Pad' | 'Synth Lead' | 'Bass' | 'Organ' | 'Pluck'

export interface WorkstationPreset {
  id: string
  name: string
  category: WorkstationCategory
  description: string
  patch: SynthPatch
}

export const WORKSTATION_CATEGORIES: WorkstationCategory[] = ['Piano', 'Strings/Pad', 'Synth Lead', 'Bass', 'Organ', 'Pluck']

export const WORKSTATION_PRESETS: WorkstationPreset[] = [
  { id: 'grand-ish', name: 'Grand-ish Piano', category: 'Piano', description: 'Triangle body with a bright attack transient; piano character, honestly synthesized.',
    patch: patch('Grand-ish Piano', { wave: 'triangle', attack: 0.002, decay: 1.8, sustain: 0.25, release: 0.5, cutoff: 5200, filterEnv: 2.2, filterDecay: 0.4, reverb: 0.3, volume: -9 }) },
  { id: 'dark-felt', name: 'Dark Felt Piano', category: 'Piano', description: 'Muffled, close, late-night.',
    patch: patch('Dark Felt Piano', { wave: 'triangle', attack: 0.004, decay: 1.4, sustain: 0.2, release: 0.4, cutoff: 1800, filterEnv: 1.2, filterDecay: 0.3, reverb: 0.35, volume: -10 }) },
  { id: 'ep-tine', name: 'EP Tine', category: 'Piano', description: 'Electric-piano bell bite over a sine body.',
    patch: patch('EP Tine', { wave: 'sine', attack: 0.001, decay: 1.6, sustain: 0.35, release: 0.4, cutoff: 6400, filterEnv: 2.8, filterDecay: 0.25, chorus: 0.3, reverb: 0.25, volume: -9 }) },
  { id: 'string-ensemble', name: 'String Ensemble', category: 'Strings/Pad', description: 'Slow detuned saw strings.',
    patch: patch('String Ensemble', { wave: 'fatsawtooth', spread: 24, attack: 0.35, decay: 1.2, sustain: 0.75, release: 1.1, cutoff: 3200, filterEnv: 0.5, chorus: 0.6, reverb: 0.5, volume: -14 }) },
  { id: 'cold-pad', name: 'Cold Pad', category: 'Strings/Pad', description: 'Darkwave pad: cold saws, long hall.',
    patch: patch('Cold Pad', { wave: 'fatsawtooth', spread: 30, attack: 0.5, decay: 1.6, sustain: 0.65, release: 1.6, cutoff: 1900, filterEnv: 0.4, chorus: 0.7, delay: 0.25, reverb: 0.65, volume: -15 }) },
  { id: 'warm-brass-pad', name: 'Warm Brass Pad', category: 'Strings/Pad', description: 'Filter opens like a brass swell.',
    patch: patch('Warm Brass Pad', { wave: 'fatsawtooth', spread: 14, attack: 0.18, decay: 0.9, sustain: 0.7, release: 0.7, cutoff: 900, filterEnv: 2.4, filterDecay: 0.7, chorus: 0.35, reverb: 0.4, volume: -13 }) },
  { id: 'mono-lead', name: 'Mono Glide Lead', category: 'Synth Lead', description: 'Singing saw lead with portamento.',
    patch: patch('Mono Glide Lead', { wave: 'sawtooth', attack: 0.01, decay: 0.4, sustain: 0.6, release: 0.3, cutoff: 3400, resonance: 4, filterEnv: 1.4, chorus: 0.25, delay: 0.3, reverb: 0.35, glide: 0.06, volume: -11 }) },
  { id: 'acid-lead', name: 'Acid Lead', category: 'Synth Lead', description: 'Ladder-filter squelch lead (Phase D rack).',
    patch: patch('Acid Lead', { wave: 'sawtooth', attack: 0.003, decay: 0.25, sustain: 0.4, release: 0.15, cutoff: 700, resonance: 12, filterEnv: 3.2, filterDecay: 0.16, drive: 0.3, acid: 0.8, delay: 0.25, reverb: 0.2, glide: 0.03, volume: -11 }) },
  { id: 'square-lead', name: 'Hollow Square Lead', category: 'Synth Lead', description: 'Chiptune-adjacent hollow lead.',
    patch: patch('Hollow Square Lead', { wave: 'square', attack: 0.005, decay: 0.35, sustain: 0.55, release: 0.25, cutoff: 3800, filterEnv: 1, chorus: 0.2, delay: 0.35, reverb: 0.3, volume: -12 }) },
  { id: 'sub-bass', name: 'Sub Bass', category: 'Bass', description: 'Pure sine weight.',
    patch: patch('Sub Bass', { wave: 'sine', octave: -1, attack: 0.003, decay: 0.8, sustain: 0.7, release: 0.25, cutoff: 500, filterEnv: 0.8, volume: -7 }) },
  { id: 'finger-bass', name: 'Finger Bass', category: 'Bass', description: 'Round plucked bass for playing lines.',
    patch: patch('Finger Bass', { wave: 'triangle', octave: -1, attack: 0.004, decay: 0.45, sustain: 0.35, release: 0.18, cutoff: 1600, filterEnv: 1.8, filterDecay: 0.12, volume: -8 }) },
  { id: 'reese-bass', name: 'Reese Bass', category: 'Bass', description: 'Detuned saw growl.',
    patch: patch('Reese Bass', { wave: 'fatsawtooth', spread: 18, octave: -1, attack: 0.01, decay: 0.9, sustain: 0.65, release: 0.3, cutoff: 900, resonance: 5, filterEnv: 1.6, drive: 0.35, volume: -9 }) },
  { id: 'drawbar-organ', name: 'Drawbar Organ', category: 'Organ', description: 'Square-wave organ with chorus shimmer.',
    patch: patch('Drawbar Organ', { wave: 'square', attack: 0.008, decay: 0.3, sustain: 0.85, release: 0.12, cutoff: 4200, filterEnv: 0.3, chorus: 0.65, reverb: 0.3, volume: -13 }) },
  { id: 'dark-organ', name: 'Dark Church Organ', category: 'Organ', description: 'Low, slow, cavernous.',
    patch: patch('Dark Church Organ', { wave: 'triangle', octave: -1, attack: 0.05, decay: 0.8, sustain: 0.85, release: 0.9, cutoff: 1400, filterEnv: 0.4, chorus: 0.4, reverb: 0.7, volume: -11 }) },
  { id: 'nylon-pluck', name: 'Nylon Pluck', category: 'Pluck', description: 'Soft fingerstyle pluck.',
    patch: patch('Nylon Pluck', { wave: 'triangle', attack: 0.002, decay: 0.7, sustain: 0.08, release: 0.3, cutoff: 2800, filterEnv: 1.6, filterDecay: 0.18, reverb: 0.3, volume: -10 }) },
  { id: 'bajo-pluck', name: 'Bajo Pluck', category: 'Pluck', description: 'Bright bajo sexto-style chop, synthesized.',
    patch: patch('Bajo Pluck', { wave: 'triangle', attack: 0.002, decay: 0.3, sustain: 0.06, release: 0.12, cutoff: 3600, resonance: 3, filterEnv: 1.8, filterDecay: 0.09, chorus: 0.25, reverb: 0.18, volume: -11 }) },
  { id: 'cowbell', name: 'Memphis Cowbell', category: 'Pluck', description: 'Phonk cowbell for melodies.',
    patch: patch('Memphis Cowbell WS', { wave: 'square', octave: 1, attack: 0.001, decay: 0.28, sustain: 0.06, release: 0.14, cutoff: 5800, resonance: 7, filterEnv: 0.5, chorus: 0.4, delay: 0.25, reverb: 0.25, volume: -13 }) },
  { id: 'glass-arp', name: 'Glass Arp Pluck', category: 'Pluck', description: 'Bright short pluck made for the arpeggiator.',
    patch: patch('Glass Arp Pluck', { wave: 'square', attack: 0.001, decay: 0.35, sustain: 0.05, release: 0.2, cutoff: 5200, filterEnv: 2, filterDecay: 0.12, delay: 0.4, reverb: 0.4, volume: -12 }) },
]

export function presetsInCategory(category: WorkstationCategory): WorkstationPreset[] {
  return WORKSTATION_PRESETS.filter((preset) => preset.category === category)
}

export function getWorkstationPreset(id: string): WorkstationPreset {
  return WORKSTATION_PRESETS.find((preset) => preset.id === id) ?? WORKSTATION_PRESETS[0]
}

/** Prev/next within the whole bank, wrapping — workstation-style browsing. */
export function stepPreset(id: string, delta: 1 | -1): WorkstationPreset {
  const index = WORKSTATION_PRESETS.findIndex((preset) => preset.id === id)
  const next = (index + delta + WORKSTATION_PRESETS.length) % WORKSTATION_PRESETS.length
  return WORKSTATION_PRESETS[next]
}
