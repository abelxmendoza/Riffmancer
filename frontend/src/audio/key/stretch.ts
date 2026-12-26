/**
 * Moves music up or down in pitch without changing its speed or length, with Signalsmith Stretch (MIT).
 * The package only offers an audio node that runs in real time. Its processor is borrowed here and fed
 * directly, which is many times faster and can run in a worker.
 */
interface Wasm {
  HEAP8?: Int8Array
  exports?: { memory: WebAssembly.Memory }
  _setTransposeSemitones: (semitones: number, tonality: number) => void
  _setFormantSemitones: (semitones: number, compensate: boolean) => void
  _setFormantBase: (base: number) => void
  _process: (into: number, out: number) => void
  _reset: () => void
  _inputLatency: () => number
  _outputLatency: () => number
}
interface Processor { wasmModule: Wasm; wasmReady: boolean; buffersIn: number[]; buffersOut: number[]; bufferLength: number }
type MakeProcessor = new (options: { outputChannelCount: number[]; numberOfOutputs: number }) => Processor

let maker: Promise<MakeProcessor> | undefined
function borrow(sampleRate: number): Promise<MakeProcessor> {
  const scope = globalThis as Record<string, unknown>
  scope.sampleRate = sampleRate
  scope.currentTime = 0
  return (maker ??= (async () => {
    let found: MakeProcessor | undefined
    scope.AudioWorkletProcessor = class { port = { onmessage: null, postMessage: () => undefined } }
    scope.registerProcessor = (_name: string, made: MakeProcessor) => { found = made }
    await import('signalsmith-stretch')
    delete scope.AudioWorkletProcessor
    delete scope.registerProcessor
    if (!found) throw new Error('The key changer didn’t load.')
    return found
  })())
}

/** `voice` keeps the singer's own tone, so a lower key doesn't sound like a slowed-down tape. */
export async function moveKey(channels: readonly Float32Array[], sampleRate: number, semitones: number, voice: boolean, onProgress?: (fraction: number) => void): Promise<Float32Array<ArrayBuffer>[]> {
  const Processor = await borrow(sampleRate)
  const processor = new Processor({ numberOfOutputs: 1, outputChannelCount: [channels.length] })
  while (!processor.wasmReady) await new Promise((resolve) => setTimeout(resolve, 2))
  const wasm = processor.wasmModule
  wasm._setTransposeSemitones(semitones, 8000 / sampleRate)
  wasm._setFormantSemitones(0, voice)
  wasm._setFormantBase(0)
  const length = channels[0]?.length ?? 0, late = wasm._inputLatency() + wasm._outputLatency(), block = Math.min(4096, processor.bufferLength)
  const out = channels.map(() => new Float32Array(length))
  for (let at = 0, step = 0; at < length + late; at += block, step++) {
    const memory = wasm.exports?.memory.buffer ?? wasm.HEAP8!.buffer
    channels.forEach((channel, side) => {
      const into = new Float32Array(memory, processor.buffersIn[side], block)
      const part = channel.subarray(Math.min(length, at), Math.min(length, at + block))
      into.set(part)
      into.fill(0, part.length)
    })
    wasm._process(block, block)
    const after = wasm.exports?.memory.buffer ?? wasm.HEAP8!.buffer
    out.forEach((channel, side) => {
      const made = new Float32Array(after, processor.buffersOut[side], block)
      const from = Math.max(0, late - at), to = Math.min(block, length + late - at)
      if (to > from) channel.set(made.subarray(from, to), at + from - late)
    })
    if (step % 64 === 0) onProgress?.(Math.min(1, at / (length + late)))
  }
  return out
}
