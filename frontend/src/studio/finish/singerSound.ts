import type { VocalChain } from '../presets'

/**
 * How wide the AI singer is, 0 (one voice in the middle) to about 1: the side of the stereo picture
 * against the middle while they sing. Doubles and stacked harmonies spread a lead out; a lone voice doesn't.
 */
export function singerWidth(channels: readonly Float32Array[], sampleRate: number): number {
  if (channels.length < 2) return 0
  const [left, right] = channels
  const size = Math.max(1, Math.round(sampleRate * 0.05))
  const blocks: { mid: number; side: number }[] = []
  for (let at = 0; at + size <= Math.min(left.length, right.length); at += size) {
    let mid = 0, side = 0
    for (let i = at; i < at + size; i += 4) { const m = (left[i] + right[i]) / 2, s = (left[i] - right[i]) / 2; mid += m * m; side += s * s }
    blocks.push({ mid, side })
  }
  if (!blocks.length) return 0
  const loud = [...blocks].map((block) => block.mid).sort((a, b) => a - b)[Math.floor(blocks.length * 0.95)]
  let mid = 0, side = 0
  for (const block of blocks) if (block.mid >= loud * 0.1) { mid += block.mid; side += block.side }
  return mid > 0 ? Math.min(1, Math.sqrt(side / mid)) : 0
}

/** The polish the AI singer has that the tone match doesn't copy: softer S sounds, and a double that's as wide as theirs. */
export function likeSingerChain(chain: VocalChain, width: number): VocalChain {
  const double = Math.max(0.25, Math.min(0.6, 0.25 + width * 1.5))
  return { ...chain, deess: Math.max(chain.deess, 0.6), doubler: Math.max(chain.doubler, double) }
}
