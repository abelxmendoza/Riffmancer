/**
 * Story map: before writing, say who is talking, who to, and what changes by the last chorus.
 * Each section then gets a one-line job so the song moves instead of circling.
 */
import { sectionName, type SongSpec, type SongStory } from './spec'

export const EMPTY_STORY: SongStory = { speaker: '', listener: '', turn: '' }

export const storyIsSet = (story: SongStory | undefined) => Boolean(story && (story.speaker.trim() || story.listener.trim() || story.turn.trim()))

const or = (text: string | undefined, fallback: string) => (text?.trim() ? text.trim() : fallback)

/** What this section should do for the story, in one line. */
export function sectionJob(song: SongSpec, index: number, story: SongStory | undefined = song.story): string | undefined {
  if (!storyIsSet(story)) return undefined
  const section = song.sections[index]
  if (!section) return undefined
  const me = or(story?.speaker, 'the singer')
  const you = or(story?.listener, 'the person they’re singing to')
  const turn = or(story?.turn, 'something has changed')
  const sameKind = song.sections.slice(0, index + 1).filter((other) => other.kind === section.kind).length
  const total = song.sections.filter((other) => other.kind === section.kind).length
  const last = sameKind === total
  switch (section.kind) {
    case 'intro': return `Set the room before anyone speaks: one image ${me} would notice.`
    case 'verse':
      if (sameKind === 1) return `Show where ${me} is and what they see. Don't explain the feeling yet; give ${you} one detail.`
      if (last && total > 2) return `Close in on the moment it changes: ${turn}.`
      return `Make it worse or closer: a new detail since ${sectionName(song, index - 1) || 'the last verse'}, still from ${me}'s eyes.`
    case 'chorus':
      if (last && total > 1) return `Same words as before, but now they mean: ${turn}. Change one word if it helps.`
      return `The one thing ${me} can't stop saying to ${you}. Short, repeatable, the title.`
    case 'bridge': return `The turn: ${turn}. Say what the verses wouldn't, or flip the point of view.`
    case 'breakdown': return `Strip it to one blunt line ${me} would only say quietly.`
    case 'build': return `Raise the stakes in a few words: what happens if ${you} doesn't listen?`
    case 'drop': return 'Chant the hook or one word from it; the beat does the talking.'
    case 'outro': return `The last image after ${turn}. Leave ${you} with it.`
    default: return undefined
  }
}

/** One line for the live coach and exports: "Speaker: … · To: … · Turn: …". */
export function storyLine(story: SongStory | undefined): string {
  if (!storyIsSet(story)) return ''
  return [story?.speaker && `Speaker: ${story.speaker}`, story?.listener && `To: ${story.listener}`, story?.turn && `By the end: ${story.turn}`].filter(Boolean).join(' · ')
}
