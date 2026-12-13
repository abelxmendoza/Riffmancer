import type { DrumVoice } from '../beatmaker/genres/types'
import type { SongEdit } from '../song/edit'
import type { KitPiece } from '../song/kit'
import { KIT_DIALS, type KitDials, type SongSpec } from '../song/spec'

/**
 * What Fret understands about the song kit: write one, rewrite one piece ("new hook"), and turn
 * the four dials with words ("more fills", "tighter", "more chaos").
 */

export const SONG_KIT = /\bsong ?kit\b|\b(bandlab|band lab) (kit|package|pack)\b|\bkit for (bandlab|band lab)\b|\b(bass )?hook,? (and |with )?(four |4 )?drum patterns\b/
export const BANDLAB = /\b(send|export|take|move|open|get|download)\b.{0,30}\b(band ?lab)\b|\bband ?lab (export|zip|files?)\b/

const PIECES: [KitPiece, RegExp][] = [
  ['hook', /\b(new|another|different|other|re-?roll|rewrite|change( the)?)\b.{0,12}\b(bass )?hook\b|\bhook\b.{0,10}\b(again|different)\b/],
  ['answer', /\b(new|another|different|other|re-?roll|rewrite|change( the)?)\b.{0,15}\b(guitar )?(answer|response|motif)\b/],
  ['drums', /\b(new|another|different|other|re-?roll|rewrite)\b.{0,15}\b(drum )?patterns?( a ?(to|-|–) ?d)?\b|\bnew patterns a to d\b/],
]

const DIAL_WORDS: Record<keyof KitDials, RegExp> = {
  fills: /\bfills?\b/,
  octaves: /\boctave( jumps?)?s?\b|\bjumps?\b/,
  rests: /\brests?\b|\bspace\b|\bgaps?\b|\bsparser\b|\bbusier\b/,
  accents: /\baccents?\b|\bdynamics\b|\bhits? harder\b/,
}

/** Dial changes in a request, relative to the current values (+/− 25), or undefined. */
export function parseDials(text: string, current: KitDials): Partial<KitDials> | undefined {
  if (/\b(tighter|tighten|cleaner kit|less random|more predictable)\b/.test(text)) return Object.fromEntries(KIT_DIALS.map((key) => [key, current[key] - 25]))
  if (/\b(looser|more chaos|chaotic|more random|wilder|go wild)\b/.test(text)) return Object.fromEntries(KIT_DIALS.map((key) => [key, current[key] + 25]))
  const dials: Partial<KitDials> = {}
  for (const key of KIT_DIALS) {
    if (!DIAL_WORDS[key].test(text)) continue
    const exact = text.match(new RegExp(`${DIAL_WORDS[key].source.replace(/\\b/g, '')}\\D{0,12}(\\d{1,3})`))
    if (exact) dials[key] = Number(exact[1])
    else if (/\b(less|fewer|no|lower|down|calmer)\b/.test(text) || (key === 'rests' && /\bbusier\b/.test(text))) dials[key] = current[key] - 25
    else if (/\b(more|lots|extra|higher|up|crazier)\b/.test(text) || (key === 'rests' && /\bsparser\b/.test(text))) dials[key] = current[key] + 25
  }
  return Object.keys(dials).length ? dials : undefined
}

/** Where the player wants their sampler sound: a drum, or a part to play it pitched. */
export type SamplerTarget = DrumVoice | 'bass' | 'chords' | 'lead'

export const SAMPLER = /\bsampler\b|\b(record|sample|upload|use|add)\b.{0,20}\b(my own|my|a) (sound|hit|sample|noise|drum hit)s?\b|\bslice (a|my|the) (loop|beat|break)\b|\bchop (a|my|the|up) (loop|beat|break|sample)\b/

const SAMPLER_TARGETS: [SamplerTarget, RegExp][] = [
  ['kick', /\bkick\b/], ['snare', /\bsnare\b/], ['clap', /\bclap\b/], ['rim', /\brim(shot)?\b/],
  ['closedHat', /\b(closed )?hi-?hats?\b|\bhats?\b/], ['openHat', /\bopen hi-?hat\b/], ['crash', /\bcrash\b|\bcymbal\b/], ['ride', /\bride\b/],
  ['tomLow', /\b(floor |low )?toms?\b/], ['bass', /\bbass\b/], ['lead', /\b(lead|melody|guitar|instrument)\b/], ['chords', /\bchords?\b|\bpad\b/],
]

/** "make it the snare", "put my sound on the lead": moves the last sampler sound. */
export function samplerTarget(text: string): SamplerTarget | undefined {
  if (!/\b(make|use|put|play|move|try)\b.{0,25}\b(it|that|this|my (sound|sample|hit)|the (sound|sample|hit))\b/.test(text)) return undefined
  const open = /\bopen hi-?hat\b/.test(text)
  if (open) return 'openHat'
  for (const [target, pattern] of SAMPLER_TARGETS) if (pattern.test(text)) return target
  return undefined
}

export interface KitReply { text: string; edits: SongEdit[]; bandlab?: boolean; sampler?: boolean | SamplerTarget }

export function kitReply(text: string, song: SongSpec | undefined, genre?: string, hasSound = false): KitReply | undefined {
  const target = hasSound ? samplerTarget(text) : undefined
  if (target) return { text: '', edits: [], sampler: target }
  if (SAMPLER.test(text)) return { text: '🎛️ Sampler: record or upload a sound. One drum hit goes on the drum it sounds like, a loop gets sliced into a kit, and a note with a pitch becomes an instrument you can play on every note.', edits: [], sampler: true }
  if (BANDLAB.test(text)) return { text: '📦 Packing it for BandLab: song MIDI, the drum patterns, MIDI per part, a WAV per part and a mix, with a note on the tempo and key. Drag the files into BandLab Studio.', edits: [], bandlab: true }
  if (SONG_KIT.test(text)) {
    const edits: SongEdit[] = genre && genre !== song?.genreId ? [{ type: 'new_song', genre }, { type: 'song_kit', fresh: true }] : [{ type: 'song_kit', fresh: true }]
    return { text: '🧰 Song kit coming up: a two-bar plucked-bass hook, drum patterns A to D, a sparse guitar answer in the hook\'s gaps, and a 32-bar form (intro, verse, chorus, breakdown, final chorus). Say "new hook", "new drum patterns", "more fills" or "tighter", or "send to BandLab" when you like it.', edits }
  }
  if (!song?.songKit) return undefined
  for (const [piece, pattern] of PIECES) if (pattern.test(text)) return { text: '', edits: [{ type: 'song_kit', piece }] }
  const dials = parseDials(text, song.songKit.dials)
  if (dials && /\b(more|less|fewer|no|lower|higher|up|down|tighter|looser|chaos|random|wild|sparser|busier|dial|\d+)\b/.test(text)) return { text: '', edits: [{ type: 'song_kit', dials }] }
  return undefined
}
