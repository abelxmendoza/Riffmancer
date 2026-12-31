import type { VocalChain } from './presets'
import { sanitizeChain } from './vocalSound'

/** A restrained starting chain. Keep the user's space, pitch layers and reference EQ. */
export function studioPolish(chain: VocalChain): VocalChain {
  return sanitizeChain({
    ...chain,
    lowCut: Math.max(85, chain.lowCut),
    compThreshold: Math.min(-20, chain.compThreshold),
    compRatio: Math.max(4, Math.min(6, chain.compRatio)),
    compAttack: Math.min(0.008, chain.compAttack),
    deess: Math.max(0.45, chain.deess),
    reverbMix: chain.reverbMix,
  })
}
