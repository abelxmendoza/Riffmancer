import { generateSong } from '../song/generate'
import { applyEdits } from '../song/edit'
import type { SongSpec } from '../song/spec'
import type { SampleSong } from './sample'

/** The recording's own notes on Riffmancer's instruments: picked bass, chorused clean guitar, synth and drums. */
export function sampleBand(sample: SampleSong): SongSpec {
  const base = generateSong(sample.genre, { seed: 7, title: sample.title, bpm: sample.bpm, root: sample.root, scale: sample.scale })
  const { song } = applyEdits(base, [{ type: 'next_sound', part: 'chords', description: 'clean guitar' }])
  return { ...song, title: sample.title, sections: sample.band.sections, sung: sample.band.sung }
}
