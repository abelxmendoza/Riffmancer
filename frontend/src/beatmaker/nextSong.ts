import { getGenre, isRiffGenre, kindsOf, METAL_KINDS } from './genres'
import { mutateGrid } from './pattern'
import { sessionForGenre, type Session } from './session'

/**
 * "Next" = a completely different song, never the same loop again.
 * - Metal or rock (plain or any kind): rotate to the next kind in the family, every press.
 * - Other genres: same genre, new bass line, new chord rhythm, mutated drums,
 *   shifted progression/tempo — and sometimes a sister style instead.
 * Pure and seeded-random friendly so tests can prove successive Nexts differ.
 */

export const SISTER_GENRES: Record<string, string[]> = {
  'post-punk': ['darkwave', 'punk'],
  darkwave: ['post-punk', 'darksynth'],
  ebm: ['darksynth', 'darkwave'],
  darksynth: ['ebm', 'darkwave'],
  punk: ['post-punk', 'metal-thrash'],
  'drum-and-bass': ['house', 'phonk'],
  reggaeton: ['house', 'phonk'],
  phonk: ['boom-bap', 'drum-and-bass'],
  norteno: ['reggaeton'],
  shoegaze: ['post-punk', 'darkwave'],
  'boom-bap': ['phonk', 'house'],
  house: ['ebm', 'drum-and-bass'],
}

const BASS_LINES = [
  'R---R---R---R---', 'R.R.R.R.R.R.R.R.', 'R..R..R.R..R..R.', 'R-5-R-5-R-5-8-5-',
  'R.r.R.r.5.r.R.r.', 'R-----5-R-----3-', 'R.R---R.R.R---5-', 'R---8---R---5---',
]
const CHORD_RHYTHMS = [
  'X---------------', 'X-x-X-x-X-x-X-x-', 'X..X..X.X..X..X.', 'X---X---X---X---',
  'x.x.x.x.x.x.x.x.', 'X-----x---X-----', 'X-x---x-X-x---x-', 'X---x---x---x---',
]

function pickDifferent<T>(random: () => number, items: readonly T[], current: T): T {
  const options = items.filter((item) => item !== current)
  return options[Math.floor(random() * options.length) % options.length]
}

/** The metal kind after `genreId` in rotation ('metal' itself goes to the first kind). */
export function nextMetalKind(genreId: string): string {
  const index = METAL_KINDS.findIndex((genre) => genre.id === genreId)
  return METAL_KINDS[(index + 1) % METAL_KINDS.length].id
}

/** The next kind in a metal or rock family ('metal'/'rock' go to the first kind). */
export function nextKind(genreId: string): string {
  const kinds = kindsOf(genreId)
  if (!kinds.length) return genreId
  const index = kinds.findIndex((genre) => genre.id === genreId)
  return kinds[(index + 1) % kinds.length].id
}

export interface NextResult {
  session: Session
  /** Plain-words summary for Fret/UI, e.g. "Thrash Metal" or "Darkwave, sister style". */
  label: string
}

export function nextSongSession(current: Session, random: () => number = Math.random): NextResult {
  if (isRiffGenre(current.genreId)) {
    const kind = getGenre(nextKind(current.genreId))
    return { session: sessionForGenre(kind, current), label: kind.name }
  }

  const sisters = SISTER_GENRES[current.genreId] ?? []
  if (sisters.length && random() < 0.35) {
    const sister = getGenre(sisters[Math.floor(random() * sisters.length) % sisters.length])
    const session = sessionForGenre(sister, current)
    return { session: varySession(session, random), label: `${sister.name} (sister style)` }
  }

  return { session: varySession(current, random), label: `${getGenre(current.genreId).name}, new take` }
}

/** New bass line, chord rhythm, drums, progression and tempo for the same genre. */
function varySession(current: Session, random: () => number): Session {
  const genre = getGenre(current.genreId)
  const bassPattern = pickDifferent(random, BASS_LINES, current.bassPattern ?? genre.bass)
  const chordsPattern = pickDifferent(random, CHORD_RHYTHMS, current.chordsPattern ?? genre.chords)
  const progression = current.progression.map((degree, index) =>
    index === 0 ? degree : 1 + Math.floor(random() * 7))
  if (progression.join() === current.progression.join()) progression[progression.length - 1] = (progression.at(-1)! % 7) + 1
  const bpmSpan = genre.bpm.max - genre.bpm.min
  let bpm = Math.round(genre.bpm.min + random() * bpmSpan)
  if (bpm === current.bpm) bpm = Math.min(genre.bpm.max, bpm + 4)
  return {
    ...current,
    bpm,
    progression,
    bassPattern,
    chordsPattern,
    patternSource: 'next',
    variation: current.variation === 'main' ? 'alt' : 'main',
    grids: {
      main: mutateGrid(current.grids.main, random, 0.3),
      alt: mutateGrid(current.grids.alt, random, 0.3),
    },
  }
}
