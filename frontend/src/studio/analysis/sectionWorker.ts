import { fastSections } from './sectionFast'
import type { SectionRange } from './sectionFx'
import type { AudioInput } from './vocalMatch'

self.onmessage = (event: MessageEvent<{ input: AudioInput; ranges: SectionRange[] }>) => {
  try {
    const plan = fastSections(event.data.input, event.data.ranges, done => self.postMessage({ done }))
    self.postMessage({ plan })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Section analysis failed.' })
  }
}
