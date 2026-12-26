import { loadGraphModel, type GraphModel } from '@tensorflow/tfjs-converter'
import { ready, setBackend, tensor3d, tidy, type Tensor } from '@tensorflow/tfjs-core'
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm'
import plain from '@tensorflow/tfjs-backend-wasm/wasm-out/tfjs-backend-wasm.wasm?url'
import simd from '@tensorflow/tfjs-backend-wasm/wasm-out/tfjs-backend-wasm-simd.wasm?url'
import threaded from '@tensorflow/tfjs-backend-wasm/wasm-out/tfjs-backend-wasm-threaded-simd.wasm?url'
import { findNotes, type NoteOptions } from './notes'
import { joinRows, WINDOW, type Heard } from './windows'

/** Runs the note-finding model on the processor, away from the page, so nothing freezes and no graphics chip is needed. */
export type ToPitchWorker = { model: string } | { window: Float32Array } | { pieces: Heard[]; length: number; options: NoteOptions }

const scope = self as unknown as { onmessage: ((event: MessageEvent<ToPitchWorker>) => void) | null; postMessage: (message: unknown, move?: Transferable[]) => void }
let model: GraphModel | undefined

scope.onmessage = ({ data }) => {
  void (async () => {
    try {
      if ('model' in data) {
        setWasmPaths({ 'tfjs-backend-wasm.wasm': plain, 'tfjs-backend-wasm-simd.wasm': simd, 'tfjs-backend-wasm-threaded-simd.wasm': threaded })
        if (!(await setBackend('wasm'))) throw new Error('No WebAssembly here')
        await ready()
        model = await loadGraphModel(data.model)
        scope.postMessage({ done: true })
      } else if ('window' in data) {
        const heard = tidy(() => model!.execute(tensor3d(data.window, [1, WINDOW, 1]), ['Identity_1', 'Identity_2', 'Identity'])) as Tensor[]
        const [frames, onsets, contours] = heard.map((part) => { const values = new Float32Array(part.dataSync()); part.dispose(); return values })
        scope.postMessage({ done: { frames, onsets, contours } }, [frames.buffer, onsets.buffer, contours.buffer])
      } else {
        const { pieces, length, options } = data
        scope.postMessage({ done: findNotes(joinRows(pieces.map((piece) => piece.frames), 88, length), joinRows(pieces.map((piece) => piece.onsets), 88, length), joinRows(pieces.map((piece) => piece.contours), 264, length), options) })
      }
    } catch (error) {
      scope.postMessage({ error: error instanceof Error ? error.message : 'It stopped partway.' })
    }
  })()
}
