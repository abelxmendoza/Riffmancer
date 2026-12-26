import type { Section, SongSpec } from './spec'

/**
 * Written-out chords and the sung melody belong to the song as it came (sample/). Change the key, chords or
 * shape and they no longer fit, so the changed parts go back to being played from the arrangement.
 */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** A changed section without written chords that no longer match it. */
export function withoutStaleChords(was: Section | undefined, now: Section): Section {
  if (!now.chordNotes || (was && now.chords === was.chords && same(now.riff, was.riff) && now.bars === was.bars && same(now.progression, was.progression))) return now
  const { chordNotes: _gone, ...rest } = now
  return rest
}

export function dropStale(before: SongSpec | undefined, after: SongSpec): SongSpec {
  if (!before || (!after.sung && !after.sections.some((section) => section.chordNotes))) return after
  const key = before.root !== after.root || before.scale !== after.scale
  const sections = after.sections.map((section) => withoutStaleChords(key ? undefined : before.sections.find((other) => other.id === section.id), section))
  const shape = (song: SongSpec) => song.sections.map((section) => [section.id, section.bars, section.lyrics])
  const { sung, ...rest } = after
  return { ...rest, sections, ...(sung && !key && same(shape(before), shape(after)) && { sung }) }
}
