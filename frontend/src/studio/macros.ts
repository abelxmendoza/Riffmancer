import type { VocalChain } from './presets'

/**
 * Four big knobs over the vocal chain, for people who don't want 20 sliders. Each reads one
 * parameter and moves its partners in proportion, so a preset's character survives a turn.
 */
export type MacroId = 'grit' | 'space' | 'width' | 'upfront'

export const MACROS: { id: MacroId; label: string; low: string; high: string }[] = [
  { id: 'upfront', label: 'Upfront', low: 'Natural', high: 'In your face' },
  { id: 'grit', label: 'Grit', low: 'Clean', high: 'Gritty' },
  { id: 'space', label: 'Space', low: 'Dry', high: 'Roomy' },
  { id: 'width', label: 'Width', low: 'Tight', high: 'Wide' },
]

const clamp = (value: number) => Math.max(0, Math.min(1, value))
/** Moves a partner with its lead: keeps their ratio, or falls back to a share of the lead. */
const follow = (partner: number, lead: number, next: number, share: number) => clamp(lead > 0.001 ? partner * (next / lead) : next * share)

export function macroValue(chain: VocalChain, id: MacroId): number {
  switch (id) {
    case 'grit': return clamp(chain.drive)
    case 'space': return clamp(chain.reverbMix)
    case 'width': return clamp(chain.doubler)
    case 'upfront': return clamp(-chain.compThreshold / 50)
  }
}

export function setMacro(chain: VocalChain, id: MacroId, raw: number): Partial<VocalChain> {
  const value = clamp(raw)
  switch (id) {
    case 'grit': return { drive: value, driveMix: value > 0 ? (chain.driveMix || 0.3) : chain.driveMix }
    case 'space': return { reverbMix: value, delayMix: follow(chain.delayMix, chain.reverbMix, value, 0.6) }
    case 'width': return { doubler: value, chorus: follow(chain.chorus, chain.doubler, value, 0.5) }
    case 'upfront': return { compThreshold: Math.round(-50 * value), compRatio: Math.max(chain.compRatio, 1 + value * 5) }
  }
}
