import { finishVocal, type FinishInput } from './finish'

/** Runs the finish off the page's own thread, so the app stays responsive. */
const scope = self as unknown as { onmessage: ((event: MessageEvent<FinishInput>) => void) | null; postMessage: (message: unknown, transfer?: Transferable[]) => void }
scope.onmessage = async ({ data }) => {
  try {
    const result = await finishVocal(data, async (text) => scope.postMessage({ stage: text }))
    scope.postMessage({ result }, [result.samples.buffer])
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : 'It stopped partway.' })
  }
}
