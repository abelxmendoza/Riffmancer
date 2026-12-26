import type { Voice } from '../lyrics/guide'
import { activeTake, changeTake, newId, type StudioProject } from './project'
import type { VoiceNote } from './voiceNotes'

/** Moving a song to a key that fits you. Pure functions; the sound is made in keyAudio.ts. */

/** Further than this, a singer and a band stop sounding like themselves. */
export const KEY_LIMIT = 6

export const keyWords = (semitones: number) => (semitones ? `${Math.abs(semitones)} ${semitones < 0 ? 'lower' : 'higher'}` : 'Original key')

/** The song's own recordings: everything that isn't yours. Each one's untouched audio is what a new key is made from. */
export const songTakes = (project: StudioProject) => project.tracks.filter((track) => track.kind === 'instrumental' && track.clips.length).map((track) => {
  const take = activeTake(track.clips[0])
  return { trackId: track.id, takeId: take.id, plain: take.original ?? take.audioId, voice: track.id === project.sing?.guideId || track.id === project.sing?.backingId }
})

/** You've sung in this key, so changing it would put your takes out of tune. */
export const hasSung = (project: StudioProject) => project.tracks.some((track) => track.kind === 'vocal' && (track.clips.length > 0 || Boolean(track.passes?.length)))

const wrap = (note: number) => ((note % 12) + 12) % 12

/** The project in another key, once its audio is ready: `made` maps an untouched recording to its moved copy. */
export function inKey(project: StudioProject, semitones: number, made: ReadonlyMap<string, string>): StudioProject {
  if (!project.sing) return project
  const by = semitones - (project.sing.key ?? 0)
  let next = project
  for (const { takeId, plain } of songTakes(project)) {
    next = changeTake(next, takeId, (take) => ({ ...take, audioId: semitones ? made.get(plain) ?? take.audioId : plain, original: semitones ? plain : undefined }))
  }
  const guide = next.lyrics?.guide
  return {
    ...next,
    lyrics: next.lyrics && { ...next.lyrics, ...(guide && { guide: { ...guide, root: wrap(guide.root + by), ...(guide.map && { map: { ...guide.map, root: wrap(guide.map.root + by) } }) } }) },
    // Learn keeps its own copy of the song, and this one is no longer the same.
    sing: { ...project.sing, key: semitones || undefined, rehearsalId: undefined, notes: project.sing.notes?.map(([start, end, midi]): VoiceNote => [start, end, midi + by]) },
  }
}

/** The same song with none of your takes, for trying another key without losing what you've sung. */
export function freshCopy(project: StudioProject, taken: readonly string[]): StudioProject {
  let name = `${project.name} (new key)`
  for (let count = 2; taken.includes(name); count++) name = `${project.name} (new key ${count})`
  return {
    ...project, id: newId('project'), name, updatedAt: Date.now(),
    sing: project.sing && { ...project.sing, rehearsalId: undefined },
    tracks: project.tracks.map((track) => (track.kind === 'vocal' ? { ...track, clips: [], passes: undefined, picks: undefined, finish: undefined, mute: false } : track.id === project.sing?.guideId ? { ...track, mute: false } : track)),
  }
}

/** The lowest and highest notes that really matter: ones held or repeated, not a slip of the pitch reader. */
export function sungRange(notes: readonly VoiceNote[] | undefined): { low: number; high: number } | undefined {
  if (!notes?.length) return undefined
  const time = new Map<number, number>()
  let whole = 0
  for (const [start, end, midi] of notes) { const note = Math.round(midi); time.set(note, (time.get(note) ?? 0) + end - start); whole += end - start }
  const edge = (order: number[]) => { let sum = 0; for (const note of order) { sum += time.get(note)!; if (sum >= whole * 0.015) return note } return order.at(-1)! }
  const order = [...time.keys()].sort((a, b) => a - b)
  return { low: edge(order), high: edge([...order].reverse()) }
}

/** Where each kind of voice sings without strain, as a rule of thumb: most of a baritone's, a tenor's or alto's, and a soprano's range. */
const EASY: Record<Voice, { low: number; high: number }> = { low: { low: 43, high: 64 }, mid: { low: 48, high: 69 }, high: { low: 55, high: 76 } }

/** The smallest move that brings the tune into a voice's easy range, singing it an octave away where that's easier. */
export function suggestKey(range: { low: number; high: number }, voice: Voice): { semitones: number; octave: -12 | 0 | 12 } {
  const easy = EASY[voice]
  let best = { semitones: 0, octave: 0 as -12 | 0 | 12, cost: Infinity }
  for (const octave of [0, -12, 12] as const) for (let move = -KEY_LIMIT; move <= KEY_LIMIT; move++) {
    const high = Math.max(0, range.high + move + octave - easy.high), low = Math.max(0, easy.low - range.low - move - octave)
    // A note that's too high hurts more than one that's too low, and staying near the original sounds best.
    const cost = high * 3 + low * 2 + Math.abs(move) * 0.5 + (octave ? 2 : 0)
    if (cost < best.cost) best = { semitones: move, octave, cost }
  }
  return { semitones: best.semitones, octave: best.octave }
}
