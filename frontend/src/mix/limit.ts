/**
 * A brick-wall peak limiter for the exported mix: looks 5 ms ahead, pulls the gain down just
 * enough that no sample passes the ceiling, then lets it recover over about 80 ms. Stereo-linked,
 * so the image doesn't wobble. The live player uses Tone's limiter for the same job.
 */
export function limit(channels: Float32Array[], rate: number, ceilingDb = -1, gainDb = 0): Float32Array[] {
  const ceiling = Math.pow(10, ceilingDb / 20)
  const makeup = Math.pow(10, gainDb / 20)
  const length = channels[0]?.length ?? 0
  const lookahead = Math.max(1, Math.round(0.005 * rate))
  const release = Math.exp(-1 / (0.08 * rate))

  // The gain each sample needs on its own.
  const needed = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    let peak = 0
    for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i] * makeup))
    needed[i] = peak > ceiling ? ceiling / peak : 1
  }
  // Look ahead: each sample takes the smallest gain needed in the next few milliseconds…
  const ahead = new Float32Array(length)
  const window: number[] = []
  for (let i = length - 1; i >= 0; i--) {
    while (window.length && needed[window[window.length - 1]] >= needed[i]) window.pop()
    window.push(i)
    while (window[0] > i + lookahead) window.shift()
    ahead[i] = needed[window[0]]
  }
  // …and the gain falls instantly but recovers smoothly.
  const out = channels.map(() => new Float32Array(length))
  let gain = 1
  for (let i = 0; i < length; i++) {
    gain = ahead[i] < gain ? ahead[i] : Math.min(ahead[i], 1 - (1 - gain) * release)
    for (let c = 0; c < channels.length; c++) out[c][i] = Math.max(-ceiling, Math.min(ceiling, channels[c][i] * makeup * gain))
  }
  return out
}
