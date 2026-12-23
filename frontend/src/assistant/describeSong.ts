import { getGenre } from '../beatmaker/genres'
import { chordLabel, NOTE_NAMES, SCALE_LABELS } from '../beatmaker/theory'
import { DRUM_SETS } from '../song/instruments'
import { sectionName, SONG_PARTS, type SongSpec } from '../song/spec'
import { partLabel } from '../stage/instruments'

/**
 * Fret reading the song back in plain words: what a section holds (chords by name, who plays and
 * on what, what was written by hand) or the whole song at a glance. Pure, so it is unit-tested.
 */

const partName = (song: SongSpec, part: (typeof SONG_PARTS)[number]) =>
  part === 'drums' ? `drums (${DRUM_SETS.find((set) => set.id === song.kit.set)?.name ?? 'synth kit'})` : part === 'bass' ? `bass (${song.sounds.bass.name})` : `${partLabel(song, part).toLowerCase()} (${song.sounds[part].name})`

export function describeSection(song: SongSpec, index: number): string {
  const section = song.sections[index]
  if (!section) return `There's no section ${index + 1}; the song has ${song.sections.length}.`
  const genre = getGenre(song.genreId)
  const bars = Math.min(section.bars, 8)
  const chords = Array.from({ length: bars }, (_, bar) => chordLabel(section.progression[bar % section.progression.length], song.root, song.scale, genre.voicing).name)
  const playing = SONG_PARTS.filter((part) => section.parts[part])
  const silent = SONG_PARTS.filter((part) => !section.parts[part])
  const details: string[] = []
  if (section.notes?.bass && section.parts.bass) details.push(`the bass is written by hand (${section.notes.bass.length} notes)`)
  if (section.notes?.lead && section.parts.lead) details.push(`the melody is written by hand (${section.notes.lead.length} notes)`)
  if (section.riff && section.parts.chords) details.push('the guitar plays a riff instead of chords')
  if (song.riff && section.parts[song.riff.part]) details.push(`your riff plays on the ${song.riff.part === 'bass' ? 'bass' : 'lead'}`)
  if (section.fill) details.push('a drum fill at the end')
  if (section.lift) details.push('the chorus lift is on')
  const lyricLines = section.lyrics?.trim() ? section.lyrics.trim().split('\n').length : 0
  if (lyricLines) details.push(`${lyricLines} lyric line${lyricLines === 1 ? '' : 's'}`)
  return [
    `${sectionName(song, index)}: ${section.bars} bar${section.bars === 1 ? '' : 's'}, energy ${section.energy} of 3.`,
    `Chords: ${chords.join(' ')}${section.bars > bars ? ' (repeating)' : ''}.`,
    playing.length ? `Playing: ${playing.map((part) => partName(song, part)).join(', ')}.` : 'Nothing plays here.',
    silent.length ? `Sitting out: ${silent.join(', ')}.` : '',
    details.length ? `Also: ${details.join('; ')}.` : '',
  ].filter(Boolean).join(' ')
}

export function describeWholeSong(song: SongSpec): string {
  const map = song.sections.map((section, index) => `${sectionName(song, index)} (${section.bars})`).join(', ')
  const swing = song.swing > 0.02 ? `, swing ${Math.round(song.swing * 100)}%` : ''
  return [
    `"${song.title}": ${getGenre(song.genreId).name}${song.style ? ` (${song.style})` : ''} at ${song.bpm} BPM in ${NOTE_NAMES[song.root]} ${SCALE_LABELS[song.scale].toLowerCase()}${swing}.`,
    `Sections, with their bars: ${map}.`,
    `Band: ${SONG_PARTS.map((part) => partName(song, part)).join(', ')}.`,
    song.mix ? `Mixed to about ${song.mix.lufs} LUFS.` : '',
    'Ask about any section, like "what\'s in the chorus?" or "what\'s in this section?".',
  ].filter(Boolean).join(' ')
}

/** "what's in the chorus", "describe this section", "what chords are these", "walk me through the song". */
export const DESCRIBE_ASK = /\b(what'?s (in|playing|happening|going on)|what is (in|playing)|what (chords|notes) (are|is)|describe|walk me through|break (it )?down for me|tell me about (the|this|my) (song|section|chorus|verse|intro|outro|bridge|part)|what does (the|this) .* (sound like|play|have))\b/
