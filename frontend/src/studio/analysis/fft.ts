/** In-place complex FFT with tables made once. */
export function makeFft(size: number) {
  const cos = new Float64Array(size / 2)
  const sin = new Float64Array(size / 2)
  for (let i = 0; i < size / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / size); sin[i] = -Math.sin((2 * Math.PI * i) / size) }
  const swap = new Uint32Array(size)
  for (let i = 1, j = 0; i < size; i++) { let bit = size >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; swap[i] = j }
  return (re: Float64Array, im: Float64Array) => {
    for (let i = 1; i < size; i++) { const j = swap[i]; if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; const b = im[i]; im[i] = im[j]; im[j] = b } }
    for (let span = 1; span < size; span <<= 1) {
      const stride = size / (span * 2)
      for (let start = 0; start < size; start += span * 2) {
        for (let k = 0; k < span; k++) {
          const c = cos[k * stride], s = sin[k * stride]
          const a = start + k, b = a + span
          const tr = re[b] * c - im[b] * s
          const ti = re[b] * s + im[b] * c
          re[b] = re[a] - tr; im[b] = im[a] - ti
          re[a] += tr; im[a] += ti
        }
      }
    }
  }
}

const made = new Map<number, ReturnType<typeof makeFft>>()

/** In-place FFT of any power-of-two size. */
export function fft(re: Float64Array, im: Float64Array) {
  let run = made.get(re.length)
  if (!run) made.set(re.length, run = makeFft(re.length))
  run(re, im)
}
