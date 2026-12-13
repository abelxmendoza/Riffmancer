import { findGenre, findKey, findTempo, normalize } from '../assistant/engine'
import { namedInstrument } from '../song/instruments'
import { TUNINGS } from './tab'

/**
 * Fret in the Riff Lab: plain requests about the riff become commands. Offline, no key needed.
 */
export type RiffCommand =
  | { type: 'record' }
  | { type: 'upload' }
  | { type: 'clean' }
  | { type: 'better'; genre?: string }
  | { type: 'variations' }
  | { type: 'next'; kind?: 'chorus' | 'build' | 'bridge' | 'breakdown' | 'solo' }
  | { type: 'play' }
  | { type: 'stop' }
  | { type: 'tempo'; bpm?: number; delta?: number }
  | { type: 'regrid'; factor: 0.5 | 2 }
  | { type: 'transpose'; semitones?: number; root?: number }
  | { type: 'tuning'; id: string }
  | { type: 'instrument'; id: string }
  | { type: 'song'; genre?: string }
  | { type: 'midi' }
  | { type: 'undo' }
  | { type: 'line'; which: 'all' | 'top' | 'bottom' }

/**
 * Requests that belong in the Riff Lab, wherever they're typed: recording or cleaning up a riff
 * or an instrument, tabs, notes, transcribing a song.
 */
export const RIFF_LAB = /\briff ?lab\b|\b(record|play|upload|clean(ing)? ?up|fix|tab|transcribe|tighten|improve|better)\b.{0,25}\b(my|a|the|this|that)( own)? (riff|guitar( part)?|bass( ?line| part)?|instrument|playing|lick|melody i (hum|play|played))\b|\b(tabs?|notes|sheet music|midi)\b.{0,20}\b(for|of|from)\b.{0,20}\b(song|riff|this|it|recording|track)\b|\btranscri(be|ption)\b|\b(turn|convert)\b.{0,30}\binto (notes|tabs?|midi|sheet music)\b|\bwhat (should|could) i play (after|next)\b/

export interface RiffReply {
  text: string
  commands: RiffCommand[]
}

const INSTRUMENT_WORDS: [RegExp, string][] = [
  [/\b(distorted|heavy|metal) guitar\b/, 'distortion_guitar'],
  [/\boverdrive[n]? guitar\b|\bcrunch(y)? guitar\b/, 'overdriven_guitar'],
  [/\bclean guitar\b|\belectric guitar\b/, 'electric_guitar_clean'],
  [/\bpalm[- ]?mut(ed|e)\b/, 'electric_guitar_muted'],
  [/\bacoustic( guitar)?\b/, 'acoustic_guitar_steel'],
  [/\bnylon\b|\bclassical guitar\b/, 'acoustic_guitar_nylon'],
  [/\bbass guitar\b|\bon (a |the )?bass\b|\bas (a )?bass\b/, 'electric_bass_pick'],
  [/\bslap bass\b/, 'slap_bass_1'],
  [/\bpiano\b|\bkeys\b/, 'acoustic_grand_piano'],
  [/\borgan\b/, 'rock_organ'],
  [/\bstrings\b/, 'string_ensemble_1'],
]

const NEXT_KINDS: [RegExp, 'chorus' | 'build' | 'bridge' | 'breakdown' | 'solo'][] = [
  [/\bchorus|hook\b/, 'chorus'],
  [/\bpre[- ]?chorus|build[- ]?up|\bbuild\b/, 'build'],
  [/\bbridge\b|middle (8|eight)\b/, 'bridge'],
  [/\bbreakdown\b/, 'breakdown'],
  [/\bsolo\b|\blead( line)?\b|\bmelody (over|on top)\b/, 'solo'],
]

export function respondRiff(input: string, hasRiff: boolean): RiffReply {
  const text = normalize(input)
  const reply = (line: string, ...commands: RiffCommand[]): RiffReply => ({ text: line, commands })

  if (/\b(record|play it in|capture)\b/.test(text) && !hasRiff) return reply('🎙️ Hit record and play your riff. A few bars is plenty.', { type: 'record' })
  if (/\b(upload|import|open (a |the )?file)\b/.test(text)) return reply('📁 Pick an audio file: a riff, a voice memo, or a song you want the notes of.', { type: 'upload' })
  if (/\b(record|new riff|start over|another take|again)\b/.test(text)) return reply('🎙️ Recording. Play it when you\'re ready.', { type: 'record' })
  if (!hasRiff) return reply('Record or upload something first: a riff, a melody you hum, a song off the radio. Then I can clean it up, tab it and give you ideas.')

  if (/\b(undo|go back|put it back|the old one|previous)\b/.test(text)) return reply('↩️ Back to how it was.', { type: 'undo' })
  if (/\b(stop|pause|quiet|shut up)\b/.test(text)) return reply('⏹ Stopped.', { type: 'stop' })
  if (/\b(midi|download|export|save( it)?)\b/.test(text)) return reply('💾 Here\'s the MIDI file. Drag it into any DAW.', { type: 'midi' })

  if (/\b(build|make|write|turn)\b.{0,20}\b(a |the |whole |full )?(song|track|beat|instrumental)\b/.test(text)) {
    const genre = findGenre(text)
    return reply('🎛️ Building a whole song around your riff. Opening it on the Create screen.', { type: 'song', genre })
  }

  const asksNext = /\b(what (should|could|can) i play|what comes next|next part|after (it|this)|suggest|ideas?|where (should|could) it go)\b/.test(text)
  const kind = NEXT_KINDS.find(([pattern]) => pattern.test(text))?.[1]
  if (asksNext || (kind && !/\bbetter\b/.test(text))) {
    const name = kind === 'solo' ? 'lead line' : kind === 'build' ? 'build-up' : kind
    return reply(name ? `💡 Here's a ${name} built from your riff.` : '💡 Here are ideas for what comes next, all built from your riff.', { type: 'next', kind })
  }
  if (/\b(variation|variations|versions?|alternatives?|something else|different take|another idea|mix it up|remix)\b/.test(text)) return reply('🎲 Some variations of your riff. Hit one to hear it; "use this" keeps it.', { type: 'variations' })
  if (/\b(clean|tighten|quantize|fix (the )?(timing|mistakes|notes)|on (the )?beat|in time)\b/.test(text)) return reply('🧹 Cleaned up: notes on the beat, stray notes out, slips fixed.', { type: 'clean' })
  if (/\b(better|improve|pro|polish|heavier|punchier|bigger|fatter|groove|produce)\b/.test(text)) {
    const genre = findGenre(text) ?? (/\bheavier\b/.test(text) ? 'metal' : undefined)
    return reply('✨ Made it better. Here\'s what I changed:', { type: 'better', genre })
  }

  if (/\b(top|melody|tune) (line|only|notes?)\b|\bjust the (melody|tune|top)\b/.test(text)) return reply('🎵 Kept only the tune on top.', { type: 'line', which: 'top' })
  if (/\b(bass ?line|just the bass|bottom (line|notes?)|low notes only)\b/.test(text)) return reply('🎸 Kept only the bass line.', { type: 'line', which: 'bottom' })
  if (/\b(all|every) (the )?notes\b|\beverything\b/.test(text)) return reply('🎼 Showing every note again.', { type: 'line', which: 'all' })

  if (/\bhalf[- ]?time\b|\btoo fast\b.{0,20}\bcount/.test(text)) return reply('🐢 Counting it half as fast.', { type: 'regrid', factor: 0.5 })
  if (/\bdouble[- ]?time\b/.test(text)) return reply('🐇 Counting it twice as fast.', { type: 'regrid', factor: 2 })
  const tempo = findTempo(text)
  if (tempo) return reply(tempo.bpm ? `⏱ ${tempo.bpm} BPM.` : `⏱ ${tempo.delta! > 0 ? 'Faster' : 'Slower'}.`, { type: 'tempo', ...tempo })

  const key = findKey(text)
  if (key?.root !== undefined) return reply('🎹 Moved it to the new key.', { type: 'transpose', root: key.root })
  const steps = text.match(/\b(up|down)\s+(?:a |an |one )?(half step|semitone|whole step|tone|octave|(\d+) (?:semitones|half steps|frets?))\b/)
  if (steps) {
    const size = steps[2].startsWith('octave') ? 12 : steps[3] ? Number(steps[3]) : /whole|tone/.test(steps[2]) && !/semitone/.test(steps[2]) ? 2 : 1
    const semitones = steps[1] === 'up' ? size : -size
    return reply(`🎹 Moved it ${steps[1]} ${Math.abs(semitones)} ${Math.abs(semitones) === 1 ? 'semitone' : 'semitones'}.`, { type: 'transpose', semitones })
  }

  const tuning = TUNINGS.find((option) => {
    if (option.id === 'drop-d') return /\bdrop ?d\b/.test(text)
    if (option.id === 'drop-c') return /\bdrop ?c\b/.test(text)
    if (option.id === 'd-standard') return /\bd standard\b/.test(text)
    if (option.id === 'eb') return /\b(e ?flat|eb|half step down) (tuning|standard)?\b/.test(text) && /tun|tab/.test(text)
    if (option.id === 'seven-b') return /\b7[- ]?string\b|\bseven[- ]?string\b/.test(text)
    if (option.id === 'bass-five') return /\b5[- ]?string\b|\bfive[- ]?string\b/.test(text)
    if (option.id === 'bass') return /\bbass tabs?\b|\btab (it )?for bass\b/.test(text)
    if (option.id === 'standard') return /\bstandard tuning\b|\bguitar tabs?\b/.test(text)
    return false
  })
  if (tuning) return reply(`🎸 Tab is now for ${tuning.name.toLowerCase()}.`, { type: 'tuning', id: tuning.id })

  const instrument = INSTRUMENT_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? namedInstrument(text)?.id
  if (instrument) return reply('🎚️ Switched the preview sound.', { type: 'instrument', id: instrument })

  if (/\b(play|hear|listen|preview)\b/.test(text)) return reply('▶️ Playing it.', { type: 'play' })

  return reply('I can clean it up, make it better, give you variations, suggest a chorus, bridge or breakdown, change the tab tuning, or build a whole song around it. Try "make it heavier" or "what should I play after this?"')
}
