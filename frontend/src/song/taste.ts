import { isMetalGenre } from '../beatmaker/genres'
import { applyEdits, type SongEdit } from './edit'
import { pickSounds } from './palettes'
import { seededRandom } from './random'
import type { SongSpec } from './spec'

/**
 * Pick, don't tweak: instead of knobs, two versions of the song side by side ("darker" or
 * "brighter"); the person hears both and keeps the one they like. A few taps shape the song to
 * their taste without a single music word.
 */
export interface TasteOption {
  label: string
  edits: SongEdit[]
}

export interface TasteChoice {
  id: string
  question: string
  a: TasteOption
  b: TasteOption
}

/** Two fresh takes on one part: the same edit run from two different seeds. */
const twoTakes = (what: 'drums' | 'bass' | 'lead' | 'progression'): Pick<TasteChoice, 'a' | 'b'> => ({
  a: { label: 'Take A', edits: [{ type: 'regenerate', what }] },
  b: { label: 'Take B', edits: [{ type: 'regenerate', what }] },
})

const CHOICES: ((song: SongSpec) => TasteChoice | undefined)[] = [
  () => ({ id: 'tone', question: 'Darker or brighter?', a: { label: 'Darker', edits: [{ type: 'tone', tweak: 'darker' }] }, b: { label: 'Brighter', edits: [{ type: 'tone', tweak: 'brighter' }] } }),
  () => ({ id: 'energy', question: 'Harder or softer?', a: { label: 'Harder', edits: [{ type: 'energy', direction: 'up' }] }, b: { label: 'Softer', edits: [{ type: 'energy', direction: 'down' }] } }),
  () => ({ id: 'drums', question: 'Which drums do you like?', ...twoTakes('drums') }),
  (song) => ({ id: 'tempo', question: 'Faster or slower?', a: { label: `Faster (${song.bpm + 12} BPM)`, edits: [{ type: 'set_tempo', delta: 12 }] }, b: { label: `Slower (${Math.max(60, song.bpm - 12)} BPM)`, edits: [{ type: 'set_tempo', delta: -12 }] } }),
  () => ({ id: 'space', question: 'Big room or up close?', a: { label: 'Big room', edits: [{ type: 'tone', tweak: 'spacier' }] }, b: { label: 'Up close', edits: [{ type: 'tone', tweak: 'drier' }] } }),
  () => ({ id: 'bass', question: 'Which bass line?', ...twoTakes('bass') }),
  (song) => {
    // Metal kinds bring their own guitar rig; a band swap would undo it.
    if (isMetalGenre(song.genreId)) return undefined
    const random = seededRandom(song.seed ^ 0x7a57e)
    const first = pickSounds(song.genreId, random)
    const second = pickSounds(song.genreId, random, first)
    const band = (sounds: typeof first): SongEdit[] => (['bass', 'chords', 'lead', 'drums'] as const).map((part) => ({ type: 'design_sound', part, description: sounds[part] }))
    return { id: 'band', question: 'Which band?', a: { label: `${first.chords} + ${first.bass}`, edits: band(first) }, b: { label: `${second.chords} + ${second.bass}`, edits: band(second) } }
  },
  () => ({ id: 'chords', question: 'Which chords?', ...twoTakes('progression') }),
  () => ({ id: 'width', question: 'Wide or focused?', a: { label: 'Wide', edits: [{ type: 'tone', tweak: 'wider' }] }, b: { label: 'Focused', edits: [{ type: 'tone', tweak: 'cleaner' }] } }),
]

/** The question after `turn` earlier ones (skips any that don't fit this song). */
export function tasteChoice(song: SongSpec, turn: number): TasteChoice {
  for (let tries = 0; tries < CHOICES.length; tries += 1) {
    const choice = CHOICES[(turn + tries) % CHOICES.length](song)
    if (choice) return choice
  }
  return CHOICES[0](song)!
}

export interface TasteVersions {
  a: SongSpec
  b: SongSpec
  notes: { a: string; b: string }
}

/** Both versions of the song for a choice. Take A and Take B start from different seeds. */
export function tasteVersions(song: SongSpec, choice: TasteChoice): TasteVersions {
  const a = applyEdits({ ...song, seed: (song.seed * 31 + 1) >>> 0 }, choice.a.edits)
  const b = applyEdits({ ...song, seed: (song.seed * 31 + 7) >>> 0 }, choice.b.edits)
  return { a: a.song, b: b.song, notes: { a: a.summaries.join(', ') || choice.a.label, b: b.summaries.join(', ') || choice.b.label } }
}
