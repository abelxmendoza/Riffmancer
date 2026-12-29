import { findMood, moodEdit, MOODS } from '../song/moods'
import { STATUS_REQUEST, statusSummary } from '../lib/buildStatus'
import { parseEuclidAsk } from '../song/euclid'
import { parseGuitarAsk } from '../song/guitar'
import { parseBassRigAsk } from '../song/bassRig'
import { soundReply } from './soundChat'
import type { SoundPart } from '../song/sound'
import { DRUM_LABELS, getGenre, GENRES, isMetalGenre, isRiffGenre, METAL_KINDS, ROCK_KINDS } from '../beatmaker/genres'
import { kitReply, type SamplerTarget } from './kitBrain'
import { parseRemoveSamples, parseSampleRequest, sampleLabel } from '../song/samples'
import { DRUM_VOICES, type DrumVoice } from '../beatmaker/genres/types'
import { themeReply } from '../theme/themes'
import type { ScaleName } from '../beatmaker/theory'
import type { SongEdit, SoundDescriptions, Target } from '../song/edit'
import { describesSound, parseSoundRequests, type SoundRequest } from '../song/sound'
import { findStyle, getStyle, STYLE_VOCALS } from '../song/styles'
import { parseGuitarPlay } from '../song/guitar'
import { defaultPresetFor } from '../studio/presets'
import { describeVocal, vocalName } from '../studio/vocalSound'
import type { StudioAction } from './bus'
import { COPY_VOCAL, EXTRACT_CHOP } from './studioBrain'
import type { SectionKind, SectionParts, SongSpec } from '../song/spec'
import { findGenre, findKey, findSynthTweak, findTempo, normalize, type Mood } from './engine'
import { RIFF_LAB } from '../riff/riffBrain'
import { DESCRIBE_ASK, describeSection, describeWholeSong } from './describeSong'
import { ASSISTANT_NAME } from './persona'
import { LEARN } from '../learn/words'
import { INSTRUMENT_LIBRARY } from '../song/instruments'

const LOCAL_NAMES = INSTRUMENT_LIBRARY.filter((instrument) => instrument.local).map((instrument) => instrument.name.toLowerCase()).join(', ')

/**
 * Fret's offline brain for the Create screen: turns plain requests into song edits.
 * Runs with no network. Anything it doesn't understand is marked `unknown` so the live AI
 * (when the server has a key) can take over.
 */

export type PlayCommand = { type: 'play'; section?: number } | { type: 'stop' } | { type: 'loop'; section?: number }

export interface SongReply {
  text: string
  edits: SongEdit[]
  /** Moves through the version history instead of editing. */
  history?: 'undo' | 'redo'
  play?: PlayCommand
  /** Build the universal DAW export pack (mix + stems + MIDI + README) for this song. */
  exportDawPack?: boolean
  unknown: boolean
  mood: Mood
  /** Vocal changes for the Studio (held until the Studio opens). */
  studio?: StudioAction[]
  /** Bounce the song and open it in the Studio to record vocals over it. */
  sendToStudio?: boolean
  /** Change the app's colour theme. */
  theme?: { themeId?: string; follow?: boolean }
  /** Search Freesound for real drum hits and put the best one on each drum (next: the next result). */
  samples?: { voices: DrumVoice[]; description: string; next?: boolean }
  /** Open the listener: upload or record a song and make a new one like it (genre: the player's pick). */
  listen?: { genre?: string; fx?: boolean }
  /** Pack the song for BandLab (MIDI, stems, notes). */
  bandlab?: boolean
  /** true: open the sampler; a target: move the last sampler sound there. */
  sampler?: boolean | SamplerTarget
  /** Belongs in the Riff Lab (record or clean up a riff, tabs, notes): open it and pass the request on. */
  riffLab?: boolean
  /** Open Learn: the song's bass part on a fretboard, tab and piano roll. */
  learn?: boolean
  /** One instrument's sound changed: offer the next few choices for it as buttons. */
  soundOptions?: SoundPart
}


/** "Copy the guitar tone from this song", "mimic effects from other songs": the instruments, not the voice. */
export const COPY_FX = /^(?!.*\b(vocals?|voice|singer|singing)\b).*\b(copy|match|steal|clone|grab|recreate|borrow|mimic|use|get|take)\b.{0,50}\b(effects?|fx|tones?|sound|distortion|pedals?|chorus|reverb|delay)\b.{0,50}\b(songs?|tracks?|records?|tunes?|bands?)\b/

/** "Make something like a song I like", "record the radio", "listen to this song". */
export const LISTEN = /\b(record|upload|listen to|hear|analy[sz]e|drop in|import)\b.{0,30}\b(a |the |this |that |my |some )?(song|track|tune|radio|record|beat|instrumental|mp3|file)\b|\b(something|one|a song|a track|a beat|an instrumental|a tune|music)( that sounds| that's)? (just )?like (a |the |this |that |my |some )?(song|track|tune|record|beat|one|radio)\b|\bsounds? like (this|that) (song|track)\b/

const VOCAL_TALK = /\b(vocals?|voice|singing|sing|vocal preset|mic)\b/
const TO_STUDIO = /\b(send|take|bring|move|open|put|export)\b.*\b(studio|vocal booth)\b|\b(record|sing|add|lay down|cut|put)\b (my |some |the |a )?(vocals?|singing|voice)\b|\bsing over\b|\brecord (over|on top of) (it|this|the song)\b/

/**
 * The vocal preset that fits a song: its style's usual vocal, the genre's lead preset, then
 * whatever the person described on top. Returns the Studio action and the words used.
 */
export function vocalPresetForSong(song: SongSpec, request = ''): { action: Extract<StudioAction, { type: 'customPreset' }>; words: string[]; missing: string[] } {
  const style = getStyle(song.style)
  const base = defaultPresetFor(song.genreId).chain
  const styled = style ? describeVocal(STYLE_VOCALS[style.id] ?? '', base) : { chain: base, words: [] as string[], missing: [] as string[] }
  const asked = request ? describeVocal(request, styled.chain) : { chain: styled.chain, words: [] as string[], missing: [] as string[] }
  const words = asked.words.length ? asked.words : styled.words
  const label = asked.words.length ? vocalName(asked.words) : `${style?.name ?? getGenre(song.genreId).name} vocal`
  const name = `${label} · ${song.title}`.slice(0, 40)
  return { action: { type: 'customPreset', name, chain: asked.chain, description: `For "${song.title}"${words.length ? `: ${words.join(', ')}` : ''}.` }, words, missing: asked.missing }
}

const KIND_WORDS: [RegExp, SectionKind][] = [
  [/\bintros?\b/, 'intro'],
  [/\bverses?\b/, 'verse'],
  [/\bbuild ?ups?\b|\bbuilds?\b|\briser\b/, 'build'],
  [/\bchorus(es)?\b|\bhooks?\b|\brefrain\b/, 'chorus'],
  [/\bdrops?\b/, 'drop'],
  [/\bbridges?\b|\bmiddle 8\b/, 'bridge'],
  [/\bbreakdowns?\b/, 'breakdown'],
  [/\bbreaks?\b(?! it)/, 'break'],
  [/\bsolos?\b/, 'solo'],
  [/\boutros?\b|\bending\b/, 'outro'],
]

const ORDINALS: Record<string, number> = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, last: -1, final: -1 }

/** "the chorus" → every chorus; "verse 2", "second verse", "last chorus" → one section. */
export function findTarget(text: string, song: SongSpec | undefined, focus?: number): Target | undefined {
  // "this section", "here": the section open on screen.
  if (focus !== undefined && song && focus < song.sections.length && /\b(this|the current|the selected) (section|part|bit|one)\b|\b(in |right )here\b|\bthese chords\b/.test(text)) return { section: focus + 1 }
  for (const [pattern, kind] of KIND_WORDS) {
    const match = text.match(pattern)
    if (!match) continue
    const after = text.slice((match.index ?? 0) + match[0].length).match(/^\s*(\d)\b/)
    const before = text.slice(0, match.index).match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|last|final)\s*$/)
    const number = after ? Number(after[1]) : before ? ORDINALS[before[1]] : undefined
    if (number === undefined || !song) return { kind }
    const indexes = song.sections.flatMap((section, index) => (section.kind === kind ? [index] : []))
    const chosen = number === -1 ? indexes.at(-1) : indexes[number - 1]
    return chosen === undefined ? { kind } : { section: chosen + 1 }
  }
  const position = text.match(/\b(?:section|part) (\d{1,2})\b/)
  if (position) return { section: Number(position[1]) }
  return undefined
}

const PART_WORDS: [RegExp, keyof SectionParts][] = [
  [/\bdrums?\b|\bbeat\b|\bpercussion\b/, 'drums'],
  [/\bbass(line)?\b/, 'bass'],
  [/\bchords?\b|\bguitars?\b|\bpads?\b|\bkeys\b/, 'chords'],
  [/\bmelody\b|\blead\b|\briff\b|\bhook line\b/, 'lead'],
]

function partsIn(text: string): (keyof SectionParts)[] {
  return PART_WORDS.filter(([pattern]) => pattern.test(text)).map(([, part]) => part)
}

/** "Next", "something totally different", "I don't like it": a fresh song in the same genre. */
const NEXT_SONG = /^(nah,? |nope,? |ugh,? )?(next|skip|skip (it|this|this one)|next (one|song|beat|track|please)|another one|try (again|another one|another)|give me (another one|something else|something different)|something (else|different|totally different|completely different|new)|(i )?(don'?t|do not) (like|love|dig) (it|this|that|this one|the sound|how it sounds)|not feeling (it|this)|(totally|completely) different( one| song| sound| vibe)?|different (one|song|vibe|sound|instrumental|beat))(,? (please|pls|man|dude|bro|fret))?[\s!.?]*$/

/** "What instruments do you have?" */
const LIST_INSTRUMENTS = /\b(what|which|list|show)\b.*\b(instruments?|sounds)\b.*\b(have|got|there|available|can|use|know)\b|\binstrument list\b/

const wantsNewSong = (text: string) =>
  /\b(make|create|write|generate|give|build|start|cook up|compose|produce|need|want)\b( me| us)? (a|an|some|another|new|one more)\b.*\b(song|track|beat|instrumental|tune|banger|jam)\b/.test(text)
  || /\b(new|fresh|different) (song|track|instrumental)\b/.test(text)
  || /^(a |an )?[a-z&' -]+ (song|track|instrumental)$/.test(text)

function bpmInRange(genreId: string, text: string): number | undefined {
  const tempo = findTempo(text)
  if (tempo?.bpm) return tempo.bpm
  const at = text.match(/\bat (\d{2,3})\b/)
  if (at) return Number(at[1])
  const genre = getGenre(genreId)
  if (tempo?.delta) return genre.bpm.default + tempo.delta
  return undefined
}

/** Turns "no distortion" into "clean" and the like, so describing words aren't read backwards. */
function soundText(text: string): string {
  return text
    .replace(/\b(no|less|without|zero|not so much|lose the) (distortion|fuzz|grit|drive)\b/g, 'clean')
    .replace(/\bnot (distorted|fuzzy|gritty)\b/g, 'clean')
    .replace(/\b(no|less|without|zero|lose the) (reverb|echo|delay|space)\b/g, 'dry')
    .replace(/\bless (bright|harsh)\b/g, 'dark')
    .replace(/\bless (dark|muddy|muffled)\b/g, 'bright')
    // Genre names that would read as instruments ("drum and bass", "metal guitars").
    .replace(/\bdrum (and|&|n) bass\b|\bd&b\b/g, 'dnb')
}

function descriptions(requests: SoundRequest[]): SoundDescriptions | undefined {
  if (!requests.length) return undefined
  return Object.fromEntries(requests.map((request) => [request.part, request.text]))
}

const GENERIC = new Set(['a', 'an', 'new', 'some', 'my', 'me', 'us', 'cool', 'sick', 'good', 'nice', 'dope', 'fire', 'banger', 'fast', 'slow', 'quick', 'short', 'long', 'one', 'more', 'another', 'different', 'fresh', 'random', 'whole', 'full', 'real', 'great', 'little', 'big'])

/** The words between "a" and "song" that aren't Fret's genre words ("make a polka song" → "polka"). */
function namedGenre(text: string): string | undefined {
  const match = text.match(/\b(?:a|an|some|new|another)\s+([a-z&' -]{2,40}?)\s+(?:song|track|beat|instrumental|tune|banger|jam)\b/)
  if (!match) return undefined
  const words = match[1].split(/\s+/).filter((word) => !GENERIC.has(word) && !parseSoundRequests(word).length && !/^(dark|darker|happy|sad|heavy|evil|chill|angry|moody|dreamy|bright|loud|soft|epic|weird)$/.test(word))
  return words.length ? words.join(' ') : undefined
}

function capitalize(sentence: string) {
  return sentence.charAt(0).toUpperCase() + sentence.slice(1)
}

export function respondSong(input: string, song: SongSpec | undefined, options?: { hasSound?: boolean; focus?: number }): SongReply {
  const text = normalize(input)
  const reply = (body: string, extra: Partial<SongReply> = {}): SongReply => ({ text: body, edits: [], unknown: false, mood: 'ready', ...extra })

  if (!text) return reply("Tell me what you want to hear and I'll write it.", { mood: 'confused' })
  if (/^(hi|hey|hello|yo|sup|hola|what's up|whats up)\b/.test(text) && text.split(' ').length <= 4) {
    return reply(song ? `Hey! "${song.title}" is loaded. Want it heavier, faster, or a whole new song?` : `Hey, I'm ${ASSISTANT_NAME}. What are we making: post punk, metal, punk, drum & bass or reggaeton?`)
  }
  if (/^(thanks|thank you|thx|ty|cheers|nice|awesome|sick|rad|love it|perfect)\b/.test(text)) return reply('🤘 Anytime. Keep it loud.')

  if (STATUS_REQUEST.test(text)) return reply(`${statusSummary()} (Tap the Beta badge at the top to open it.)`)

  // "Back to synth drums" before "back" means undo.
  const removeSamples = song?.samples ? parseRemoveSamples(text) : undefined
  if (song && removeSamples) {
    const voices = (removeSamples === 'all' ? DRUM_VOICES : removeSamples).filter((voice) => song.samples?.[voice])
    if (voices.length) return reply('', { edits: voices.map((voice) => ({ type: 'set_sample', voice }) satisfies SongEdit), mood: 'ready' })
  }

  // Before undo, because "nah, next" starts with "nah".
  if (song && NEXT_SONG.test(text) && !findGenre(text) && !findStyle(soundText(text))) {
    return reply('', { edits: [{ type: 'next_song' }], play: { type: 'play' }, mood: 'rocking' })
  }
  if (LIST_INSTRUMENTS.test(text)) {
    return reply(`Real recorded: ${LOCAL_NAMES}, plus every General MIDI instrument (banjo, harp, sitar, tuba…). Real drum kits: acoustic and TR-808. Synths: 808 and sub bass, reese, acid, pads, supersaw leads, bells. Say "make the lead a banjo" or "acoustic drums", or hit Next for a whole new band.`)
  }
  // "go back to the bass from before" is one instrument's sound (soundReply below), not a whole undo.
  if ((/^(undo|go back|back|nah|revert|previous version|take that back)\b|\bundo (that|it)\b/.test(text)) && !/^(go )?back to (the |my )?(old |previous |earlier )?(drums?|kit|bass|guitars?|chords?|keys|piano|lead|melody|synth)\b/.test(text)) return reply('Undone. Back to the version before.', { history: 'undo' })
  if (/^redo\b/.test(text)) return reply('Redone.', { history: 'redo' })

  if (/\b(suno|udio)\b/.test(text)) {
    return reply('Got a Suno song? Download it (WAV or MP3, vocals and all) and say "sing over my Suno song": Practice splits the AI singer out, mutes them, lines up the lyrics and records your own vocal over the band. You can also rehearse it in Live with your part muted or turn the stems into MIDI. No Suno song? Tell me a genre and I\'ll write one here. Only import songs you have the rights to use; your Suno plan terms govern commercial use.')
  }
  if (song && /\b(export|bounce|render|download|send|open|take|put)\b/.test(text) && /\bableton\b|\bfl studio\b|\bfruity ?loops\b|\baudacity\b|\bgarage ?band\b|\breaper\b|\blogic\b|\bcubase\b|\bstudio one\b|\bbitwig\b|\bcakewalk\b|\bdaw\b|\bstems?\b|\bmidi\b|\bwav\b|\bpack\b/.test(text)) {
    return reply('📦 Building your DAW export pack: mix WAV, per-part stems that line up at bar 1, MIDI for drums/bass/chords/lead, and a README with tempo, key, sections and import steps for Ableton, FL Studio, Audacity, GarageBand, Reaper and every other DAW.', { exportDawPack: true, mood: 'rocking' })
  }
  if (song && (/^next( song)?$/.test(text) || (/\b(next|another|different)\b[^.]*\b(song|track|tune)\b/.test(text) && !findGenre(text)))) {
    return reply('⏭ Next song — completely different.', { edits: [{ type: 'next_song' }], play: { type: 'play' }, mood: 'rocking' })
  }
  const look = themeReply(text)
  if (look) return reply(look.text, { theme: look.theme })

  // Feelings and moments ("something for driving at night", "I'm heartbroken") for people who don't know genre names.
  const feeling = !findGenre(text) && !findStyle(soundText(text)) ? findMood(text, Boolean(song)) : undefined
  if (feeling) return reply(`${feeling.emoji} ${feeling.label}: ${feeling.pitch}.`, { edits: [moodEdit(feeling)], play: { type: 'play' }, mood: 'rocking' })

  const kit = kitReply(text, song, findGenre(text), options?.hasSound)
  if (kit) return reply(kit.text, { edits: kit.edits, bandlab: kit.bandlab, sampler: kit.sampler, play: kit.edits.length ? { type: 'play' } : undefined, mood: kit.bandlab ? 'ready' : 'rocking' })

  // Vocals: presets for this song, described vocal sounds, and sending the song to the Studio.
  if (EXTRACT_CHOP.test(text)) {
    return reply(`✂️ Opening the Studio: upload the song or vocal stem and I'll extract the chop/stutter pattern — repeats and spacing only, no audio or words copied — then re-play it on your own vocal so you can A/B dry against chopped. It's an estimate, so trust your ears.`, { studio: [{ type: 'matchReference' }] })
  }
  if (COPY_VOCAL.test(text)) {
    return reply(`🎯 Opening the Studio: upload the song you like or play it near your mic, and I'll estimate its vocal effects and save them as a preset for your voice. It's an estimate, so trust your ears.`, { studio: [{ type: 'matchReference' }] })
  }
  if (COPY_FX.test(text)) {
    return reply(`🎛️ Upload the song, or play it near your mic (20 to 30 seconds is plenty). I'll listen to its guitars, bass and drums and estimate their distortion, chorus, echo and room, then put those effects on ${song ? 'your song' : 'a new song like it'}. Only the effects carry over, never the notes. If the Riffmancer server runs on your computer, I'll also split it into stems for a closer listen.`, { listen: { fx: true }, mood: 'thinking' })
  }
  if (song?.riff && /\b(take|remove|drop|lose|get rid of)\b.{0,15}\bmy riff\b|\bwithout my riff\b/.test(text)) {
    return reply('Took your riff out. The written part is back.', { edits: [{ type: 'set_riff' }] })
  }
  if (LEARN.test(text) && !/\b(my|recorded) (riff|recording|playing)\b/.test(text)) {
    return reply(song ? `🎸 Opening Learn for "${song.title}": the green dot on the neck is the note to play, with the finger number. Slow it down, loop a section, or mute the bass and play it yourself.` : '🎸 Make a song first, then say "teach me the bass" and I\'ll show you how to play it.', song ? { learn: true, mood: 'ready' } : { mood: 'ready' })
  }
  if (RIFF_LAB.test(text)) {
    return reply('🎸 Opening the Riff Lab: record or upload your playing (or a song) and I\'ll turn it into notes and tabs, clean it up, and give you ideas for what comes next.', { riffLab: true, mood: 'ready' })
  }
  if (LISTEN.test(text) && !VOCAL_TALK.test(text) && !/\b(studio|record (vocals?|my voice))\b/.test(text)) {
    const genre = findGenre(text)
    const as = genre ? ` and make it ${getGenre(genre).name}` : ''
    return reply(`🎧 Upload the song, or hit record and play it near your mic (20 to 30 seconds is plenty). I'll listen for its tempo, key, energy and sound${as}, then write a brand-new song in that spirit. Nothing is uploaded anywhere and no part of it gets copied.`, { listen: { genre }, mood: 'thinking' })
  }
  if (song && VOCAL_TALK.test(text) && !/\b(no|mute|remove|without)\b.*\bvocals?\b/.test(text)) {
    const toStudio = TO_STUDIO.test(text)
    const vocal = vocalPresetForSong(song, text)
    const style = getStyle(song.style)
    const missing = vocal.missing.length ? ` The Studio can't do ${vocal.missing.join(' or ')} yet, so I left that out.` : ''
    const studio: StudioAction[] = [{ type: 'genre', id: song.genreId }, { type: 'tempo', bpm: song.bpm }, vocal.action]
    const sound = vocal.words.length ? ` (${vocal.words.join(', ')})` : ''
    if (toStudio) {
      return reply(`🎤 Recording "${song.title}" into the Studio. It plays through once in real time, then the Studio opens with a ${style?.name ?? getGenre(song.genreId).name} vocal preset${sound} on your track.${missing}`, { studio, sendToStudio: true, mood: 'rocking' })
    }
    if (/\b(preset|effects?|chain|sound|reverb|delay|echo|distort|dreamy|wide|bright|dark|deep|doubled|dry|telephone|megaphone|auto ?tune|what should|how should)\b/.test(text)) {
      return reply(`Made the vocal preset "${vocal.action.name}"${sound} and saved it under Your presets in the Studio.${missing} Say "record vocals over this" to take the song there and sing.`, { studio })
    }
  }

  // One instrument at a time: "different drums", "deeper kick", "save these drums", "go back to the bass from before".
  const sound = soundReply(text, song)
  if (sound) {
    if (sound.listenFx) return reply(sound.text, { listen: { fx: true }, mood: 'thinking' })
    return reply(sound.text, { edits: sound.edits, soundOptions: sound.options ? sound.part : undefined, play: sound.edits.length ? { type: 'play' } : undefined, mood: sound.edits.length ? 'rocking' : 'ready' })
  }

  // Real recorded drums from Freesound.
  const sampleAsk = parseSampleRequest(text)
  const anotherSample = song?.samples && /\b(another|different|next|other)\b/.test(text) ? DRUM_VOICES.filter((voice) => song.samples?.[voice] && new RegExp(`\\b${sampleLabel(voice).split(' ').pop()}s?\\b`).test(text)) : []
  if (sampleAsk || anotherSample.length) {
    if (!song) return reply(`Let's make a song first, then I'll dig up real drums for it. Try "make a punk song".`, { mood: 'confused' })
    const voices = anotherSample.length ? anotherSample : sampleAsk!.voices
    const names = voices.map(sampleLabel).join(', ')
    return reply(`🔎 Digging through Freesound for ${anotherSample.length ? 'another ' : 'a real '}${names}…`, { samples: { voices, description: anotherSample.length ? '' : sampleAsk!.description, next: anotherSample.length > 0 }, mood: 'thinking' })
  }

  const genreAsked = findGenre(text)
  const styleAsked = findStyle(soundText(text))
  const target = findTarget(text, song, options?.focus)
  // Reading the song back: "what's in the chorus?", "describe this section", "walk me through the song".
  if (song && DESCRIBE_ASK.test(text) && !/\b(make|change|add|write|turn|give|put)\b/.test(text)) {
    if (target?.section !== undefined) return reply(describeSection(song, target.section - 1))
    if (target?.kind) {
      const indexes = song.sections.flatMap((section, index) => (section.kind === target.kind ? [index] : []))
      if (indexes.length) return reply(indexes.slice(0, 3).map((index) => describeSection(song, index)).join('\n\n'))
    }
    if (/\b(song|track|it all|everything|whole thing)\b/.test(text) || options?.focus === undefined) return reply(describeWholeSong(song))
    return reply(describeSection(song, options.focus))
  }
  // "The guitar" is the chords part, unless the song's guitar plays the lead (the song kit's answer).
  const leadGuitar = song && /guitar/i.test(song.sounds.lead.name) && !/guitar/i.test(song.sounds.chords.name)
  const soundRequests = parseSoundRequests(soundText(text)).map((request) =>
    leadGuitar && request.part === 'chords' && /\bguitars?\b/.test(request.text) && !/\b(chords?|rhythm|strum|power chords?)\b/.test(request.text) ? { ...request, part: 'lead' as const } : request)

  // Brand-new song.
  const surprise = /\b(surprise me|anything|whatever|random)\b/.test(text)
  const namesNewSong = Boolean(styleAsked || genreAsked) && /^(a |an )?([a-z0-9&' -]+ )?(song|track|beat|instrumental|tune)\b/.test(text) && !/^(make|turn|change|switch) (it|this)\b/.test(text) && !/^(re)?tun(e|ing)\b/.test(text)
  if (!song || wantsNewSong(text) || namesNewSong) {
    if (!song && !genreAsked && !styleAsked && !surprise && !wantsNewSong(text)) {
      return reply(`Let's make something. Pick a sound, like "make a metal song", "drum and bass track at 174" or "reggaeton beat in A minor", or say "surprise me".`, { unknown: true, mood: 'confused' })
    }
    const primary = GENRES.filter((genre) => genre.primary)
    const key = findKey(text)
    // "dark trap beat with a gliding 808": the words before "beat" are the style, the rest are sounds.
    const sounds = descriptions(parseSoundRequests(soundText(text).replace(/^.*?\b(song|track|beat|instrumental|tune|banger|jam)\b/, '')))
    const newGuitar = parseGuitarAsk(text)
    const withSounds = sounds || newGuitar ? ' with the sounds you described' : ''
    const plus = (edit: SongEdit): SongEdit[] => (newGuitar ? [edit, { type: 'guitar', ...newGuitar }] : [edit])
    if (styleAsked && !(genreAsked && isRiffGenre(genreAsked) && genreAsked !== 'metal' && genreAsked !== 'rock')) {
      const at = findTempo(text)?.bpm ?? text.match(/\bat (\d{2,3})\b/)?.[1]
      const edit: SongEdit = { type: 'new_song', style: styleAsked.id, sounds, bpm: at ? Number(at) : undefined, root: key?.root, scale: key?.scale ?? darkScale(text) }
      return reply(`🤘 Fresh ${styleAsked.name} song coming up${withSounds}. Tell me what to change: "fuzzier guitars", "deeper 808", "heavier chorus", "faster".`, { edits: plus(edit), play: { type: 'play' }, mood: 'rocking' })
    }
    const unheard = !genreAsked && !surprise ? namedGenre(text) : undefined
    const genreId = genreAsked ?? (song && !surprise && !unheard ? song.genreId : primary[Math.floor(Math.random() * primary.length)].id)
    const edit: SongEdit = { type: 'new_song', genre: genreId, sounds, bpm: bpmInRange(genreId, text), root: key?.root, scale: key?.scale ?? darkScale(text) }
    if (unheard) {
      return reply(`I don't know "${unheard}" yet, so I started a ${getGenre(genreId).name} song${withSounds}. Describe how it should sound, like "fuzzy guitars, deep 808, roomy drums", and I'll reshape it.`, { edits: plus(edit), play: { type: 'play' }, unknown: true, mood: 'ready' })
    }
    return reply(`🤘 Fresh ${getGenre(genreId).name} song coming up${withSounds}. Tell me what to change: "heavier chorus", "new drums", "faster", "add a bridge".`, { edits: plus(edit), play: { type: 'play' }, mood: 'rocking' })
  }
  if (!song) return reply('Say "make a metal song" (or any genre) and I\'ll write one.', { unknown: true, mood: 'confused' })

  const edits: SongEdit[] = []
  let play: PlayCommand | undefined
  const said: string[] = []

  // Playback.
  if (/\b(stop|pause|silence|shut up|quiet down)\b/.test(text)) { play = { type: 'stop' }; said.push('stopped') }
  else if (/\bloop\b/.test(text)) { play = { type: 'loop', section: target?.section ?? (target?.kind ? song.sections.findIndex((section) => section.kind === target.kind) + 1 : undefined) }; said.push('looping it') }
  else if (/^(play|hit it|let's hear|lets hear|from the top|play it)\b/.test(text)) {
    const section = target?.section ?? (target?.kind ? song.sections.findIndex((section) => section.kind === target.kind) + 1 : undefined)
    play = { type: 'play', section }
    said.push(section ? 'playing from there' : 'playing from the top')
  }

  const restyle = /\b(make it|turn it|switch|change|convert|as|into|more like|sound like|in the style of)\b/.test(text)
  if (styleAsked && restyle && styleAsked.name !== song.style) {
    edits.push({ type: 'change_genre', style: styleAsked.id })
  } else if (genreAsked && restyle && (genreAsked !== song.genreId || song.style)) {
    edits.push({ type: 'change_genre', genre: genreAsked })
  }
  const restyled = edits.some((edit) => edit.type === 'change_genre')

  const feelWord = /\b(half|double)[ -]?time\b/.test(text)
  const tempo = findTempo(text)
  if (tempo && !(feelWord && tempo.bpm === undefined)) edits.push({ type: 'set_tempo', ...tempo })

  const key = findKey(text)
  if (key) edits.push({ type: 'set_key', ...key })

  const heavyWords = /\b(heavier|harder|hit harder|more aggressive|more energy|bigger|louder|angrier|more intense|crazier|go off)\b/.test(text)
  const softWords = /\b(softer|calmer|chill(er)?|less busy|quieter|mellow(er)?|smoother|relax(ed)?|tone it down|less intense|emptier)\b/.test(text)
  // Electric guitar: "drop C", "7-string djent", "high gain amp on the guitar".
  const guitarAsk = restyled ? undefined : parseGuitarAsk(text)
  if (guitarAsk) edits.push({ type: 'guitar', ...guitarAsk })
  // Bass rigs: "P bass through an SVT", "darkglass on the bass", "5-string".
  const bassRigAsk = restyled ? undefined : parseBassRigAsk(text)
  if (bassRigAsk) edits.push({ type: 'bass_rig', ...bassRigAsk })
  // Acoustic: "fingerpick it", "strum the chords", "make it acoustic", "nylon guitar, fingerstyle".
  const playAsk = restyled ? undefined : parseGuitarPlay(text)
  if (playAsk) edits.push({ type: 'guitar_play', ...playAsk })
  // "make the bass an 808", "fuzzier guitars", "roomy drums": describe the sound, Suno-style.
  const designs = restyled ? [] : soundRequests.filter((request) => {
    if ((guitarAsk || playAsk) && request.part === 'chords') return false
    if (bassRigAsk && request.part === 'bass') return false
    if (request.instrument) return true
    if (!describesSound(soundText(text)) || target) return false
    return !((heavyWords || softWords) && request.part === 'drums')
  })
  for (const request of designs) edits.push({ type: 'design_sound', part: request.part, description: request.text })
  const designed = designs.length > 0 || Boolean(guitarAsk) || Boolean(bassRigAsk)

  const tweak = designed ? undefined : findSynthTweak(text)
  // Energy words describe the song unless they were about an instrument's sound.
  const heavy = heavyWords && !(designed && !target)
  const soft = softWords && !(designed && !target)
  if (heavy) {
    edits.push({ type: 'energy', direction: 'up', ...target })
    if (/\bheavier|harder|aggressive|angrier\b/.test(text)) edits.push({ type: 'tone', tweak: 'heavier', part: 'chords' })
  } else if (soft && !tempo && !designed) {
    edits.push({ type: 'energy', direction: 'down', ...target })
  }
  if (tweak && !(heavy && tweak === 'heavier')) {
    const parts = partsIn(text).filter((part) => part !== 'drums')
    edits.push({ type: 'tone', tweak, part: parts.length === 1 ? (parts[0] as 'bass' | 'chords' | 'lead') : 'all' })
  } else if (!key && !tweak && !designed && !restyled) {
    const scale = darkScale(text)
    if (scale) edits.push({ type: 'set_key', scale })
    else if (/\b(happier|brighter|uplifting|happy|major)\b/.test(text)) edits.push({ type: 'set_key', scale: 'major' })
  }

  if (/\bhalf[ -]?time\b/.test(text)) edits.push({ type: 'feel', feel: 'half', ...target })
  else if (/\bdouble[ -]?time\b/.test(text)) edits.push({ type: 'feel', feel: 'double', ...target })
  else if (/\bnormal (time|groove|feel)\b/.test(text)) edits.push({ type: 'feel', feel: 'normal', ...target })

  const fresh = /\b(new|different|another|change( the)?|other|fresh|rewrite|redo|regenerate|swap)\b/
  if (fresh.test(text) && !/\b(add|another) (a |an )?(intro|verse|chorus|bridge|breakdown|drop|build|break|outro)\b/.test(text)) {
    if (/\b(drums?|beat|groove)\b/.test(text)) edits.push({ type: 'regenerate', what: 'drums', ...target })
    if (/\b(chords?|progression|changes)\b/.test(text)) edits.push({ type: 'regenerate', what: 'progression', ...target })
    if (/\b(melody|lead|riff|hook line)\b/.test(text)) edits.push({ type: 'regenerate', what: 'lead', ...target })
    if (/\bbass ?(line)?\b/.test(text) && !/\bsound\b/.test(text)) edits.push({ type: 'regenerate', what: 'bass', ...target })
  }
  if (/\b(surprise me|remix|shake (it )?up|randomi[sz]e|mutate|switch it up)\b/.test(text)) edits.push({ type: 'regenerate', what: 'all', ...target })

  // Even spreads (Euclidean rhythms): "5 kicks spread evenly", "tresillo kick", "euclidean 7 on the hats".
  const spread = parseEuclidAsk(text)
  if (spread) {
    edits.push({ type: 'euclid', voice: spread.voice, hits: spread.hits, rotate: spread.rotate, cycle: spread.cycle, ...target })
    said.push(spread.name ? `${spread.name.toLowerCase()} on the ${DRUM_LABELS[spread.voice].toLowerCase()}` : `${spread.hits} ${DRUM_LABELS[spread.voice].toLowerCase()} hits spread evenly${spread.rotate ? `, shifted ${spread.rotate}` : ''}`)
  }

  // Swing: "more swing", "swing it 30%", "straight groove", "less shuffle".
  const swingTo = text.match(/\b(?:swing|shuffle)(?: it)?(?: to| at| of)? (\d{1,2})\b(?! bars?)|\b(\d{1,2}) ?(?:percent )?(?:swing|shuffle)\b/)
  if (swingTo) edits.push({ type: 'set_swing', swing: Number(swingTo[1] ?? swingTo[2]) / 100 })
  else if (/\b(no swing|straight (groove|feel|beat|it)|make it straight|unswing|quantize it straight)\b/.test(text)) edits.push({ type: 'set_swing', swing: 0 })
  else if (/\b(more|add|add some|add a little|give it|heavier) (swing|shuffle)\b|\bswing it\b|\bmake it swing\b|\bswingier\b/.test(text)) edits.push({ type: 'set_swing', delta: 0.1 })
  else if (/\b(less|lose the|lighter) (swing|shuffle)\b/.test(text)) edits.push({ type: 'set_swing', delta: -0.1 })

  // Notes written by hand: "move the bass in the chorus up an octave", "put the written melody back".
  const notePart = (word: string): 'bass' | 'lead' => (/bass/.test(word) ? 'bass' : 'lead')
  const shift = text.match(/\b(bass(?: ?line)?|lead|melody)\b.*?\b(up|down|higher|lower)\b(?: by)? ?(an?|one|two|three|\d{1,2})? ?(octaves?|semitones?|half[ -]?steps?|steps?)\b/)
  if (shift) {
    const count = { a: 1, an: 1, one: 1, two: 2, three: 3 }[shift[3] as 'a'] ?? (shift[3] ? Number(shift[3]) : 1)
    const size = /octave/.test(shift[4]) ? 12 : 1
    const semitones = Math.min(24, count * size) * (/up|higher/.test(shift[2]) ? 1 : -1)
    edits.push({ type: 'shift_notes', part: notePart(shift[1]), semitones, ...target })
  }
  const back = text.match(/\b(?:back to|put back|bring back|restore|reset)\b.*\b(?:written|original|old|generated)\b.*\b(bass|melody|lead)\b|\b(?:put|bring)\b.*\b(?:written|original|old)\b.*\b(bass|melody|lead)\b.*\bback\b|\b(?:clear|drop|undo|forget)\b.*\bmy\b.*\b(bass|melody|lead)\b.*\bnotes\b/)
  if (back) edits.push({ type: 'clear_notes', part: notePart(back[1] ?? back[2] ?? back[3]), ...target })

  // Arrangement.
  if (/\b(shred(ding)?|guitar solo)\b/.test(text) && !song.sections.some((section) => section.kind === 'solo')) {
    edits.push({ type: 'add_section', kind: 'solo', bars: 8 })
    said.push('added a guitar solo section')
  }
  const add = text.match(/\b(?:add|another|one more|extra|put in|insert)\b(?: an?| one more| another)? (intro|verse|chorus|bridge|breakdown|drop|build|break|solo|outro)/)
  if (add) edits.push({ type: 'add_section', kind: add[1] as SectionKind })
  if (/\b(remove|delete|cut|drop|lose|get rid of|skip)\b/.test(text) && target?.section !== undefined && !partsIn(text).length) edits.push({ type: 'remove_section', section: target.section })
  else if (/\b(remove|delete|cut|get rid of|skip)\b/.test(text) && target?.kind && !partsIn(text).length) {
    const last = song.sections.map((section) => section.kind).lastIndexOf(target.kind)
    if (last >= 0) edits.push({ type: 'remove_section', section: last + 1 })
  }
  if (target && /\b(longer|extend|double the length)\b/.test(text)) {
    const first = song.sections.find((section, index) => (target.section ? index === target.section - 1 : section.kind === target.kind))
    if (first) edits.push({ type: 'set_bars', bars: Math.min(32, first.bars * 2), ...target })
  } else if (target && /\b(shorter|trim|half the length)\b/.test(text)) {
    const first = song.sections.find((section, index) => (target.section ? index === target.section - 1 : section.kind === target.kind))
    if (first) edits.push({ type: 'set_bars', bars: Math.max(1, Math.floor(first.bars / 2)), ...target })
  }
  if (/\b(no|remove|take off|drop|without|kill)\b.*\blift\b|\bunlift\b/.test(text)) edits.push({ type: 'set_lift', on: false, ...target })
  else if (/\blift\b|\bopen (it|the chorus|the last chorus) up\b|\bbigger (last|final) chorus\b/.test(text)) edits.push({ type: 'set_lift', on: true, ...target })
  if (/\b(add|put|throw in|more)\b.*\bfills?\b/.test(text)) edits.push({ type: 'set_fill', on: true, ...target })
  else if (/\b(no|remove|without|kill)\b.*\bfills?\b/.test(text)) edits.push({ type: 'set_fill', on: false, ...target })

  for (const part of partsIn(text)) {
    const soundFor = (name: string) => edits.some((edit) => (edit.type === 'design_sound' && edit.part === name) || (edit.type === 'guitar' && name === 'chords'))
    if (edits.some((edit) => edit.type === 'regenerate' || edit.type === 'tone') || soundFor(part) || (leadGuitar && part === 'chords' && soundFor('lead'))) {
      if (/\b(bring in|add|put in)\b/.test(text)) edits.push({ type: 'parts', part, on: true, ...target })
      continue
    }
    if (/\b(no|mute|kill|remove|without|turn off|lose|take out|drop the)\b/.test(text)) edits.push({ type: 'parts', part, on: false, ...target })
    else if (/\b(bring back|unmute|bring in|add|turn on|with|put in)\b/.test(text) && !/\badd (a |an )?(fill|intro|verse|chorus|bridge|breakdown|drop|build|break|outro)\b/.test(text)) edits.push({ type: 'parts', part, on: true, ...target })
  }

  const rename = input.match(/\b(?:call it|name it|rename it(?: to)?|title it)\s+["“]?([^"”]{1,60})["”]?\s*$/i)
  if (rename) edits.push({ type: 'set_title', title: rename[1].trim() })

  if (edits.length || play) {
    const lead = edits.some((edit) => edit.type === 'energy' && edit.direction === 'up') ? '🤘 ' : ''
    if (!play && edits.length) play = { type: 'play', section: target?.section ?? (target?.kind ? song.sections.findIndex((section) => section.kind === target.kind) + 1 : undefined) }
    return reply(`${lead}${capitalize(said.join(', ') || 'on it')}.`, { edits, play, mood: lead ? 'rocking' : 'ready' })
  }

  if (styleAsked && styleAsked.name !== song.style) return reply(`Want me to turn "${song.title}" into ${styleAsked.name}? Say "make it ${styleAsked.name.toLowerCase()}", or "new ${styleAsked.name.toLowerCase()} song" to start fresh.`)
  if (genreAsked) return reply(`Want me to turn "${song.title}" into ${getGenre(genreAsked).name}? Say "make it ${getGenre(genreAsked).name.toLowerCase()}", or "new ${getGenre(genreAsked).name.toLowerCase()} song" to start fresh.`)
  if (/\b(what|which) (can|do) (you|i)\b|\bhelp\b|\bwhat can you do\b/.test(text)) return reply(HELP)
  return reply(`Hmm, that one's not in my setlist yet. Try "heavier chorus", "new drums in the verse", "add a bridge", "half-time breakdown", "faster", "make it darker" or "undo".`, { unknown: true, mood: 'confused' })
}

function darkScale(text: string): ScaleName | undefined {
  if (/\b(evil|sinister|scarier|creepier|demonic|haunted)\b/.test(text)) return 'phrygian'
  if (/\b(darker|sadder|moodier|gloomier|dark)\b/.test(text) && !/\b(synth|sound|tone|guitar|keys|bass sound)\b/.test(text)) return 'minor'
  return undefined
}

export const HELP = `I write whole songs and change them when you ask. Try:
• "make a post punk song" or "drum and bass at 174 in F minor"
• "heavier chorus", "chill the verse out", "half-time bridge"
• "new drums", "new chords for the chorus", "new melody"
• "Fix my mix": balances the levels, carves out clashes and sets streaming loudness
• Fresh grooves: "5 kicks spread evenly", "tresillo kick", "euclidean 7 on the hats, shifted 2"
• Guitar: "drop C", "tune to DADGAD", "7-string", "high gain amp", "djent", "fuzz", "shoegaze wall", "clean jangly guitar"
• "add a breakdown", "cut the last chorus", "make the intro longer"
• "faster", "key of D minor", "make it darker", "brighter synth"
• Any style: "shoegaze song with fuzzy wide guitars", "trap beat with a deep gliding 808", "make it synthwave"
• Any sound: "make the bass an 808", "piano chords", "glassy bells for the melody", "roomy live drums"
• "play the chorus", "loop the bridge", "stop", "undo"
• Vocals: "vocal preset for this song", "dreamy vocals with lots of reverb", "record vocals over this"`

/** Summary line used after edits, e.g. "Made every chorus heavier and set the tempo to 160 BPM." */
export function describeOutcome(summaries: string[], errors: string[]): string {
  const done = summaries.length ? `${capitalize(summaries.join(', '))}.` : ''
  const failed = errors.length ? ` Couldn't do everything: ${errors.join('; ')}.` : ''
  return (done + failed).trim()
}

/** Mood and moment buttons for the start screen. */
export function moodButtons(): { id: string; label: string; prompt: string }[] {
  return MOODS.map((mood) => ({ id: mood.id, label: `${mood.emoji} ${mood.label}`, prompt: `Make me something for this feeling: ${mood.label.toLowerCase()}` }))
}

export function genreButtons(): { id: string; label: string; prompt: string }[] {
  return GENRES.filter((genre) => genre.primary).map((genre) => ({ id: genre.id, label: genre.name, prompt: `Make a ${genre.name.toLowerCase()} song` }))
}

/** The ten metal kinds as picker pills (tuning + amp ride along for the label). */
export function metalKindButtons(): { id: string; label: string; detail: string; prompt: string }[] {
  return METAL_KINDS.map((genre) => ({
    id: genre.id,
    label: genre.name,
    detail: [genre.tuning?.label, genre.amp].filter(Boolean).join(' · '),
    prompt: `Make a ${genre.name.toLowerCase()} song`,
  }))
}

/** The rock kinds as picker pills. */
export function rockKindButtons(): { id: string; label: string; detail: string; prompt: string }[] {
  return [...ROCK_KINDS, getGenre('acoustic')].map((genre) => ({
    id: genre.id,
    label: genre.name,
    detail: [genre.tuning?.label, genre.amp].filter(Boolean).join(' · '),
    prompt: genre.id === 'acoustic' ? 'Make an acoustic song' : `Make a ${genre.name.toLowerCase()} song`,
  }))
}

export { isMetalGenre }
export { isRockGenre } from '../beatmaker/genres'
