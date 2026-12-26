import type { DrumHit } from '../rehearse/drums'
import type { TimedNote } from '../rehearse/parts'
import type { SavedGrid } from '../rehearse/store'
import { readTimedLyrics } from '../studio/lyrics'
import type { KnownWords } from '../studio/voiceNotes'
import type { Section, SungPart } from '../song/spec'

/**
 * A ready-made song, so anyone can try Riffmancer without Suno. It was made in Suno for this, and its
 * parts were read once, ahead of time, and checked against the recording (see AGENTS.md), so nobody waits.
 * The files are only fetched when someone asks for the song.
 */
export const SAMPLE_TITLE = 'Borrowed Voice'
const BASE = '/sample'
/** Named the way Suno names stems, which is how the rest of the app tells them apart. */
const FILES: [file: string, name: string][] = [
  ['lead-vocals.mp3', '0 Lead Vocals.mp3'], ['backing-vocals.mp3', '1 Backing Vocals.mp3'], ['drums.mp3', '2 Drums.mp3'],
  ['bass.mp3', '3 Bass.mp3'], ['guitar.mp3', '4 Guitar.mp3'], ['synth.mp3', '5 Synth.mp3'],
]

export interface SampleSong {
  title: string; genre: string; bpm: number; root: number; scale: 'minor' | 'major'
  /** With a time on every line. */
  lyrics: string
  grid: SavedGrid
  parts: Record<string, { notes?: TimedNote[]; hits?: DrumHit[]; tuning?: string; octaves?: boolean }>
  band: { sections: Section[]; sung: SungPart }
}

async function get(path: string): Promise<Response> {
  const response = await fetch(`${BASE}/${path}`).catch(() => undefined)
  if (!response?.ok) throw new Error('Couldn’t download the sample song. Check your connection and try again.')
  return response
}

export const sampleSong = async () => (await get('song.json')).json() as Promise<SampleSong>
export const sampleFiles = () => Promise.all(FILES.map(async ([file, name]) => new File([await (await get(file)).blob()], name, { type: 'audio/mpeg' })))

/** When each word starts, from the line's own start, for the words on the Sing screen. */
export function sampleWords({ grid: { beats }, band: { sung }, lyrics }: SampleSong): KnownWords[] {
  const time = (beat: number) => { const i = Math.min(beats.length - 2, Math.floor(beat)); return beats[i] + (beats[i + 1] - beats[i]) * (beat - i) }
  const starts = readTimedLyrics(lyrics)?.times ?? []
  return sung.lines.map((line, index) => {
    const at: number[] = []
    let last = ''
    for (const [beat, , , word, on] of sung.notes) if (on === index) { if (word !== last) at.push(Math.max(0, time(beat) - (starts[index] ?? time(line.beat)))); last = word }
    return { text: line.text, at }
  })
}

let asked = false
const ASKED = 'riffmancer:sample-song'
/** Asks the Studio to open the sample, now or as soon as it's on screen. */
export function askForSample() { asked = true; window.dispatchEvent(new Event(ASKED)) }
export const sampleAsked = () => asked
export const takeSampleAsk = () => { const was = asked; asked = false; return was }
export const onSampleAsked = (run: () => void) => { window.addEventListener(ASKED, run); return () => window.removeEventListener(ASKED, run) }
