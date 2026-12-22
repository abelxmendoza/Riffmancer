import type { ArrangementPart } from '../beatmaker/arrangement/types'
import type { SynthPart } from '../beatmaker/engine/types'
import type { FretboardPlayMode, InstrumentView, TuningId } from '../beatmaker/fretboard'
import { GENRES, getGenre } from '../beatmaker/genres'
import { findPresets, presetCatalog, recommendComplementaryPresets } from '../beatmaker/presets/catalog'
import { NOTE_NAMES, SCALE_LABELS, type ScaleName } from '../beatmaker/theory'
import { isBeatRoute, type Route } from '../lib/route'
import { STEM_FOCUS_PRESETS } from '../practice/stemPresets'
import type { StemFocusPresetId } from '../practice/types'
import { findVocalFxPreset, type VocalFxRecipe } from '../practice/vocalFx'
import type { VocalGuideRegister, VocalGuideStyle, VocalGuideVowel } from '../practice/vocalGuide'
import type { CreateSubview } from '../workstation/types'
import type { BeatAction, BeatStatus, SynthTweak, WorkstationAction } from './bus'
import { ASSISTANT_NAME } from './persona'

export type Mood = 'idle' | 'listening' | 'thinking' | 'ready' | 'rocking' | 'confused'

export type FretSuggestion =
  | {
    kind: 'preset'
    part: SynthPart
    patchName: string
    summary: string
    tags: string[]
    reason: string
  }
  | {
    kind: 'stemPreset'
    presetId: StemFocusPresetId
    label: string
    description: string
  }
  | {
    kind: 'vocalFx'
    recipe: VocalFxRecipe
  }

export interface Reply {
  text: string
  /** Changes for the Beat Maker. */
  actions: BeatAction[]
  /** Changes for Practice & Mix workspaces (vocals, stems, speed, pitch). */
  workstationActions?: WorkstationAction[]
  /** Interactive one-click preset cards rendered inside Fret's reply. */
  suggestions?: FretSuggestion[]
  /** A page to open. */
  navigate?: Route
  /** Optional Create workspace subview to activate alongside navigation. */
  createSubview?: CreateSubview
  /** True when the built-in brain didn't understand; the live model may take over. */
  unknown: boolean
  mood: Mood
}

export interface EngineContext {
  route: Route
  beat: BeatStatus
}

const GENRE_ALIASES: [RegExp, string][] = [
  [/\bpost[\s-]?punk\b|\bgoth\b|\bcold ?wave\b|\bdark ?wave\b|\bjoy division\b/, 'post-punk'],
  [/\bdrum (?:and|&|n) bass\b|\bdnb\b|\bd&b\b|\bjungle\b|\bliquid\b|\bneurofunk\b/, 'drum-and-bass'],
  [/\breggaet[oó]n\b|\bdembow\b|\bperreo\b|\blatin\b/, 'reggaeton'],
  [/\bboom ?bap\b|\bhip ?hop\b|\brap\b/, 'boom-bap'],
  [/\bhouse\b|\bedm\b|\bdance\b|\btechno\b/, 'house'],
  [/\bmetal\b|\bthrash\b|\bdjent\b|\bmetalcore\b|\bheavy\b|\bdoom\b|\bbreakdown\b/, 'metal'],
  [/\bpunk\b|\bskate\b|\bhardcore\b|\bpop[\s-]?punk\b/, 'punk'],
]

const NOTE_LOOKUP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

function normalize(text: string) {
  return text.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9#&'\s-]/g, ' ').replace(/\s+/g, ' ').trim()
}

export function findGenre(text: string): string | undefined {
  // "post punk" must win over "punk", so aliases are checked in order and post punk first.
  for (const [pattern, id] of GENRE_ALIASES) if (pattern.test(text)) return id
  return undefined
}

export function findKey(text: string): { root?: number; scale?: ScaleName } | undefined {
  const match = text.match(/\b(?:key of|in the key of|in|key)\s+([a-g])\s*(#|sharp|b|flat)?\s*(major|minor|maj|min|m)?\b/)
  if (!match) return undefined
  const [, letter, accidental, quality] = match
  // "in a" alone is too ambiguous ("in a minute"); require an accidental, a quality or the word "key".
  if (!accidental && !quality && !/\bkey\b/.test(text)) return undefined
  let root = NOTE_LOOKUP[letter]
  if (accidental === '#' || accidental === 'sharp') root = (root + 1) % 12
  if (accidental === 'b' || accidental === 'flat') root = (root + 11) % 12
  const scale: ScaleName | undefined = quality === 'major' || quality === 'maj' ? 'major' : quality ? 'minor' : undefined
  return { root, scale }
}

function findTempo(text: string): { bpm?: number; delta?: number } | undefined {
  const exact = text.match(/\b(\d{2,3})\s*(?:bpm|beats per minute)\b/) ?? (/\b(tempo|speed|bpm)\b/.test(text) ? text.match(/\b(\d{2,3})\b/) : null)
  if (exact) return { bpm: Number(exact[1]) }
  if (/\b(a lot|way|much) faster\b|\bdouble time\b/.test(text)) return { delta: 25 }
  if (/\b(a lot|way|much) slower\b|\bhalf time\b/.test(text)) return { delta: -25 }
  if (/\b(faster|speed (it )?up|quicker|more energy)\b/.test(text)) return { delta: 10 }
  if (/\b(slower|slow (it )?down|chill(er)?)\b/.test(text)) return { delta: -10 }
  return undefined
}

function detectTargetSynthPart(text: string): SynthPart | undefined {
  if (/\bbass\b/.test(text)) return 'bass'
  if (/\b(chords?|pad|pads|rhythm guitar)\b/.test(text)) return 'chords'
  if (/\b(lead|melody|keys)\b/.test(text)) return 'lead'
  return undefined
}

function findSynthTweak(text: string): { part?: SynthPart; tweak: SynthTweak } | undefined {
  if (!/\b(synth|sound|lead|tone|guitar|keys|bass|chords?)\b/.test(text)) return undefined
  // Don't hijack preset picker queries like "recommend a darker bass preset"
  if (/\b(preset|presets|patch|patches|recommend|suggest|pick|choose|load|try another|different)\b/.test(text)) return undefined
  const part = detectTargetSynthPart(text)
  const build = (tweak: SynthTweak) => (part ? { part, tweak } : { tweak })
  if (/\b(darker|warmer|duller|muffled)\b/.test(text)) return build('darker')
  if (/\b(brighter|sharper|crisper)\b/.test(text)) return build('brighter')
  if (/\b(heavier|dirtier|distort(ed|ion)?|crunch(y|ier)?|gnarl(y|ier))\b/.test(text)) return build('heavier')
  if (/\b(cleaner|clean)\b/.test(text)) return build('cleaner')
  if (/\b(reverb|spac(e|ier|ey)|echo|bigger|wetter)\b/.test(text)) return build('spacier')
  if (/\b(drier|dry|tighter)\b/.test(text)) return build('drier')
  if (/\b(chorus|wider|shimmer)\b/.test(text)) return build('wider')
  return undefined
}

const TWEAK_TEXT: Record<SynthTweak, string> = {
  darker: 'darker and warmer',
  brighter: 'brighter',
  heavier: 'way dirtier (more drive)',
  cleaner: 'clean',
  spacier: 'huge with more space and echo',
  drier: 'tight and dry',
  wider: 'wide and shimmery (more chorus)',
}

const PART_WORDS: [RegExp, 'drums' | 'bass' | 'chords'][] = [[/\bdrums?\b|\bbeat\b/, 'drums'], [/\bbass\b/, 'bass'], [/\bchords?\b|\bguitars?\b|\bpads?\b/, 'chords']]

/** Questions with fixed answers. Checked before commands only when the message is clearly a question. */
const ANSWERS: [RegExp, string][] = [
  [/\b(which|what) keys\b|\bcomputer (keys|keyboard)\b|\bkey ?map\b|\bkeyboard shortcuts\b|\bwithout a (midi )?keyboard\b/, 'No MIDI keyboard? Use your computer keys. 1–8 are drums (1 kick, 2 snare, 3 hi-hat, 4 open hat, 5 clap, 6 high tom, 7 floor tom, 8 crash). Z X C V B N M are chords 1–7 of the key, and the band follows them. The home row, A through the apostrophe, plays the synth up the scale.'],
  [/\b(chord )?progression\b|\bdegrees?\b|\bwhat do the numbers mean\b/, 'The numbers 1–7 are the chords built on each note of the key, and a progression is the order you play them in. Post Punk loves 1-6-3-7, Punk lives on 1-4-5. In Band mode the low keys pick the chord and the bass and drums follow you.'],
  [/\b(midi|plug (it )?in|connect).*\b(keyboard|controller)?|\bkeyboard (not|isn't|won't) work/, 'Plug your MIDI keyboard in with USB (or pair it over Bluetooth), open Riffmancer in Chrome or Edge, and click Allow when the browser asks about MIDI. The dot next to "Play your keyboard" turns green when I can hear it. Safari can\'t do MIDI, but your computer keys work everywhere: 1–8 drums, Z–M chords, A to \' synth, Space to play.'],
  [/\b(play|do|make|use) chords?\b|\bhow.*chords?\b/, 'Easy mode: in Band mode, every white key left of the split (C4 by default) is a whole chord that fits the song. Hit one and the bass and drums follow it. You can\'t pick a wrong one. On a computer keyboard, Z X C V B N M are chords 1 to 7.'],
  [/\bwrong notes?\b|\bscale lock\b|\bout of key\b/, '"No wrong notes" snaps every synth key to the nearest note in the song\'s key, so even random mashing sounds musical. Turn it off in the keyboard panel if you want every note exactly as pressed.'],
  [/\bcapture\b|\brecord (my|the) (drums|beat|hits)\b/, 'Turn on Capture, press play, and finger-drum on the pads. Every hit lands in the drum grid at the nearest step, and chords you play get written into the progression. Turn it off when you like the loop.'],
  [/\b(download|export|save|ingest|process).*(song|beat|track|audio|take)\b|\brecord(ing)? audio\b/, 'Use the Recorder dock (or say "start recording" / "record a vocal overdub") to capture the band or your mic. Every stop saves a take you can A/B compare, polish, download, or promote into Practice.'],
  [/\bdrum pads?\b|\bfinger drum/, 'The pads on the right (or keys 1–8) play drums any time. Switch the keyboard to "Drum pads" to turn every key into a drum. Pad controllers on MIDI channel 10 always play drums.'],
  [/\bwhat('s| is) (a )?(bpm|tempo)\b/, 'BPM is beats per minute, the speed of the song. Reggaeton sits around 95, punk around 180, drum & bass at 174. Say "faster", "slower" or "tempo 160".'],
  [/\bwhat('s| is) swing\b/, 'Swing delays every other 16th note a little so the groove bounces instead of marching. Hip hop loves it; metal and punk usually keep it at zero.'],
  [/\bwhat('s| is) (a )?chord\b/, 'A chord is a few notes played together. Here one key gives you the whole chord, already in key, so you just pick which one feels right.'],
  [/\bwhat('s| is) (a )?(key|scale)\b|\bwhat('s| is) (a )?mood\b/, 'The key is the home note of the song, and the scale (the "Mood" menu) is the set of notes that sound right with it. Minor feels dark, major feels bright, phrygian feels evil. Try "key of A minor" or "make it darker".'],
  [/\bsynth(esizer)?\b.*\b(how|what|work|use)\b|\b(how|what)\b.*\bsynth(esizer)?\b/, 'The Synthesizer panel shapes three sounds: your melody, the chords and the bass. Ask me for a vibe like "dreamy chords preset" or "gritty bass preset", or use the filter pills right inside the Synthesizer panel.'],
  [/\bstem ?lab\b|\bstems?\b|\bsplit (a )?song\b/, 'The Practice & Mix workspaces split a finished song into vocals, drums, bass and everything else so a band or singer can rehearse it locally. Say "open practice" or "karaoke mode".'],
  [/\bwhat genres\b|\bwhich genres\b|\blist (the )?genres\b|\bgenres\?/, `I can play ${GENRES.filter((genre) => genre.primary).map((genre) => genre.name).join(', ')}, plus ${GENRES.filter((genre) => !genre.primary).map((genre) => genre.name).join(' and ')}. Just say one, like "make it reggaeton".`],
  [/\bwho are you\b|\bwhat are you\b|\byour name\b/, `I'm ${ASSISTANT_NAME}, Riffmancer's roadie. Bone head, headstock hair, piano-key teeth. I set up the band, pick presets by vibe, set up vocal rehearsal, and keep you out of music-theory homework.`],
  [/\bfretboard\b|\bguitar neck\b|\bbass neck\b|\bdrop [dc]\b|\bpower chord mode\b/, 'Switch Panel 2 between Keyboard, Guitar (6-string), and Bass (4- or 5-string). Click any fret or drag along a string to slide, use Power Chords for one-click power chords that guide the band, or tap Strum on the right edge. Your computer keyboard rows (1–0, Q–P, A–;, Z–/) also play the 4 lowest strings fret-by-fret.'],
  [/\bwhat (is|does) riffmancer\b|\bwhat can (you|i) do\b|\bhelp\b|\bhow (does this|do i start|does it work)\b/, `Pick a genre, press play, and jam — or import a song in Practice for stems, lyrics, vocal pitch guide, and overdubs. Ask me things like "dreamy chords preset", "recommend a bass preset", "karaoke mode", "drop 2 semitones for vocals", "make a punk beat at 190", or "start recording".`],
]

const isQuestion = (text: string) => /\?$|^(how|what|why|where|when|can|does|do|is|which|who)\b/.test(text)

/** A genre's facts, read straight from the preset the Beat Maker plays. */
export function genreDescription(id: string) {
  const genre = getGenre(id)
  const key = `${NOTE_NAMES[genre.key.root]} ${SCALE_LABELS[genre.key.scale].toLowerCase()}`
  const swing = genre.swing > 0.2 ? ', with a swung groove' : ''
  const tip = genre.tips[0] ? ` Tip: ${genre.tips[0]}` : ''
  return `${genre.name}: ${genre.tagline} It runs ${genre.bpm.min}–${genre.bpm.max} BPM (the preset starts at ${genre.bpm.default})${swing}, in ${key}, with chords on degrees ${genre.progression.join('-')}.${tip}`
}

/** Tips for the genre that's loaded right now. */
function genreTips(id: string) {
  const genre = getGenre(id)
  return `For ${genre.name}: ${genre.tips.join(' ')}`
}

function stemSuggestion(presetId: StemFocusPresetId): FretSuggestion {
  const preset = STEM_FOCUS_PRESETS.find((item) => item.id === presetId) ?? STEM_FOCUS_PRESETS[0]
  return {
    kind: 'stemPreset',
    presetId: preset.id,
    label: preset.label,
    description: preset.description,
  }
}

/** Handles Practice/Mix vocal & stem rehearsal commands offline. */
function matchVocalOrPracticeCommand(text: string, context: EngineContext): Reply | undefined {
  const workstationActions: WorkstationAction[] = []
  const suggestions: FretSuggestion[] = []
  const said: string[] = []

  if (/\b(karaoke|mute vocals?|no vocals?|remove vocals?|instrumental( mix| mode)?)\b/.test(text)) {
    workstationActions.push({ type: 'stemPreset', presetId: 'mute-vocals' })
    said.push('switched stems to Karaoke (vocals muted)')
    suggestions.push(stemSuggestion('vocals-down'), stemSuggestion('solo-vocals'))
  } else if (/\b(guide vocals?|vocals? down|lower vocals?|quieter vocals?|turn vocals? down)\b/.test(text)) {
    workstationActions.push({ type: 'stemPreset', presetId: 'vocals-down' })
    said.push('set Guide vocals (35%) so you can hear the melody while singing')
    suggestions.push(stemSuggestion('mute-vocals'), stemSuggestion('vocal-boost'))
  } else if (/\b(solo vocals?|isolate vocals?|just vocals?|vocals? only)\b/.test(text)) {
    workstationActions.push({ type: 'stemPreset', presetId: 'solo-vocals' })
    said.push('soloed the vocals stem')
    suggestions.push(stemSuggestion('vocals-down'), stemSuggestion('full-mix'))
  } else if (/\b(vocal boost|boost vocals?|louder vocals?|bring vocals? up)\b/.test(text)) {
    workstationActions.push({ type: 'stemPreset', presetId: 'vocal-boost' })
    said.push('applied Vocal boost (vocals forward over a 70% backing mix)')
    suggestions.push(stemSuggestion('solo-vocals'), stemSuggestion('full-mix'))
  } else if (/\b(vocal rehearsal|help me sing|practice singing|sing along|vocal setup)\b/.test(text)) {
    workstationActions.push({ type: 'stemPreset', presetId: 'vocals-down' }, { type: 'openVocalTuner' })
    said.push('set up vocal rehearsal: Guide vocals (35%) and Vocal Pitch Guide ready')
    suggestions.push(stemSuggestion('mute-vocals'), stemSuggestion('solo-vocals'), stemSuggestion('vocal-boost'))
  }

  // Vocal pitch transpose ("drop 2 semitones", "pitch down 3", "raise key 2 semitones")
  const pitchMatch = text.match(/\b(drop|lower|down|transpose down|pitch down|raise|higher|up|transpose up|pitch up)\b.*?\b([1-6])\s*(?:semitones?|st|half[\s-]?steps?)?\b/)
  if (pitchMatch && /\b(semitones?|st|half[\s-]?steps?|pitch|voice|vocals?|sing|song)\b/.test(text)) {
    const amount = Number(pitchMatch[2])
    const down = /^(drop|lower|down|transpose down|pitch down)$/.test(pitchMatch[1])
    const delta = down ? -amount : amount
    workstationActions.push({ type: 'pitchShift', delta })
    said.push(`${down ? 'lowered' : 'raised'} song pitch by ${amount} semitone${amount > 1 ? 's' : ''}`)
  } else if (/\breset pitch\b|\boriginal pitch\b/.test(text)) {
    workstationActions.push({ type: 'pitchShift', semitones: 0 })
    said.push('reset song pitch to original (0 st)')
  }

  // Practice speed ("slow the song to 80%", "practice at 75%")
  const speedPct = text.match(/\b(slow|practice|song|speed|playback)\b.*?\b(?:to|at)\s+(50|55|60|65|70|75|80|85|90|95|100|110|120|125)\b/)
  if (speedPct) {
    const rate = Number(speedPct[2]) / 100
    workstationActions.push({ type: 'speed', rate })
    said.push(`set practice speed to ${speedPct[2]}%`)
  }

  // Lyrics extraction
  if (/\b(extract|transcribe|get|detect|generate)\b.*\blyrics?\b|\blyrics? (mode|prompter)\b/.test(text)) {
    workstationActions.push({ type: 'extractLyrics' })
    said.push('started local lyrics extraction on the active song')
  }

  // Vocal pitch guide / vocal tuner
  if (/\b(vocal (tuner|pitch|guide)|check my pitch|sing in key)\b/.test(text)) {
    workstationActions.push({ type: 'openVocalTuner' })
    said.push('switched the tuner to Vocal Pitch Guide mode')
  }

  // Synchronized vocal overdub
  if (/\b(record|start)\b.*\b(vocal overdub|vocals?|singing)\b|\boverdub vocals?\b/.test(text)) {
    workstationActions.push({ type: 'startVocalOverdub' })
    said.push('triggered synchronized vocal overdub recording against the active track')
  }

  // Bass & guitar chart transcription / interactive tab
  if (
    /\b(transcribe|tab out)\b.*\b(bass|guitar)\b/.test(text)
    || /\b(bass|guitar)\s+(tab|tablature|chart|transcription)\b/.test(text)
    || /\b(make|generate|create|build)\b.*\b(tab|tablature|chart)\b.*\b(bass|guitar)\b/.test(text)
  ) {
    const chartTarget = /\bguitar\b/.test(text) ? 'guitar' : 'bass'
    workstationActions.push({ type: 'transcribeChart', target: chartTarget })
    said.push(`started local ${chartTarget} transcription into editable tablature`)
  }

  // Sound out a local melodic vocal guide phrase
  if (
    /\b(sound out|hum|sing)\b.*\b(vocal|melody|chorus|verse|hook|idea|part|line)\b/.test(text)
    || /\b(vocal guide|guide voice|melody guide|sing something)\b/.test(text)
  ) {
    const style: VocalGuideStyle | undefined = /\bpost[\s-]?punk\b/.test(text)
      ? 'post-punk'
      : /\b(ballad|slow)\b/.test(text)
        ? 'ballad'
        : /\b(anthem|chorus|big)\b/.test(text)
          ? 'anthem'
          : /\bhook\b/.test(text)
            ? 'hook'
            : undefined
    const register: VocalGuideRegister | undefined = /\bbaritone\b/.test(text)
      ? 'baritone'
      : /\btenor\b/.test(text)
        ? 'tenor'
        : /\balto\b/.test(text)
          ? 'alto'
          : /\bsoprano\b/.test(text)
            ? 'soprano'
            : undefined
    const vowel: VocalGuideVowel | undefined = /\b(hum|mmm)\b/.test(text)
      ? 'mmm'
      : /\baah\b/.test(text)
        ? 'aah'
        : /\booh\b/.test(text)
          ? 'ooh'
          : undefined
    workstationActions.push({ type: 'soundOutVocal', style, register, vowel })
    said.push('sounding out an editable melodic vocal guide idea in your key')
  }

  // Analyze recorded vocal take (pitch, tone, delivery, phrasing + custom FX recommendations)
  if (
    /\b(analyze|listen to|check|critique|review|coach|rate)\b.*\b(vocals?|voice|singing|take)\b/.test(text)
    || /\bhow (did|do) my (vocals?|voice|singing|take) sound\b/.test(text)
    || /\b(suggest|recommend)\b.*\b(vocal (fx|effects?|chain|tone)|effects? for my (vocals?|voice))\b/.test(text)
    || /\bvocal coach\b/.test(text)
  ) {
    workstationActions.push({ type: 'analyzeVocalTake' })
    said.push('listening to your latest vocal take locally for pitch, tone, delivery, and FX tips')
  }

  // Direct vocal FX recipe commands
  const fxCard = (id: string): FretSuggestion => ({ kind: 'vocalFx', recipe: findVocalFxPreset(id) })
  if (/\b(post[\s-]?punk vocals?|slapback( vocals?| echo)?|add slapback)\b/.test(text)) {
    const recipe = findVocalFxPreset('post-punk-slap')
    workstationActions.push({ type: 'applyVocalFx', recipe })
    said.push(`applied ${recipe.label} to your vocal playback chain`)
    suggestions.push(fxCard('post-punk-slap'), fxCard('grit-punch'), fxCard('dreamy-wash'))
  } else if (/\b(muddy vocals?|boxy vocals?|de-?mud vocals?|fix (the )?mud(dy)? vocals?|clearer vocals?)\b/.test(text)) {
    const recipe = findVocalFxPreset('de-mud-presence')
    workstationActions.push({ type: 'applyVocalFx', recipe })
    said.push(`applied ${recipe.label} to clean up 320 Hz boxiness`)
    suggestions.push(fxCard('de-mud-presence'), fxCard('clean'), fxCard('post-punk-slap'))
  } else if (/\b(sibilance|de-?ess(er)? vocals?|harsh vocals?|smooth vocals?)\b/.test(text)) {
    const recipe = findVocalFxPreset('de-ess-smooth')
    workstationActions.push({ type: 'applyVocalFx', recipe })
    said.push(`applied ${recipe.label} to tame 7 kHz sibilance`)
    suggestions.push(fxCard('de-ess-smooth'), fxCard('clean'), fxCard('room'))
  } else if (/\b(gritty vocals?|metal vocals?|punk vocals?|vocal grit|vocal saturation|vocal drive)\b/.test(text)) {
    const recipe = findVocalFxPreset('grit-punch')
    workstationActions.push({ type: 'applyVocalFx', recipe })
    said.push(`applied ${recipe.label} for tight vocal punch and subtle saturation`)
    suggestions.push(fxCard('grit-punch'), fxCard('post-punk-slap'), fxCard('clean'))
  } else if (/\b(dreamy vocals?|vocal reverb|spacious vocals?|shoegaze vocals?)\b/.test(text)) {
    const recipe = findVocalFxPreset('dreamy-wash')
    workstationActions.push({ type: 'applyVocalFx', recipe })
    said.push(`applied ${recipe.label} for spacious vocal ambience`)
    suggestions.push(fxCard('dreamy-wash'), fxCard('room'), fxCard('post-punk-slap'))
  } else if (/\b(raw vocals?|dry vocals?|reset vocal (fx|effects?|chain))\b/.test(text)) {
    const recipe = findVocalFxPreset('raw')
    workstationActions.push({ type: 'applyVocalFx', recipe })
    said.push('reset vocal playback FX to Raw / Dry')
    suggestions.push(fxCard('clean'), fxCard('room'))
  }

  if (workstationActions.length === 0) return undefined
  const onPractice = context.route === 'practice' || context.route === 'stems'
  return {
    text: `${said.join(', ').replace(/^./, (ch) => ch.toUpperCase())}.`,
    actions: [],
    workstationActions,
    suggestions: suggestions.length > 0 ? suggestions : undefined,
    navigate: onPractice ? undefined : 'practice',
    unknown: false,
    mood: 'ready',
  }
}

/** Handles Beat Maker preset picking, vibe discovery, cycling, and undo offline. */
function matchPresetCommand(text: string, context: EngineContext): Reply | undefined {
  // Undo last preset swap
  if (/\b(undo|revert|go back)\b.*\b(preset|patch|sound)\b|\bprevious (sound|patch)\b/.test(text)) {
    const part = detectTargetSynthPart(text)
    return {
      text: `Restored the previous ${part ?? 'synth'} preset.`,
      actions: [{ type: 'undoPreset', part }],
      navigate: isBeatRoute(context.route) ? undefined : 'create',
      unknown: false,
      mood: 'ready',
    }
  }

  // Cycle next / another preset
  if (/\b(next|another|different|new|cycle|prev(ious)?)\b.*\b(preset|patch|sound)\b/.test(text)) {
    const part: SynthPart = detectTargetSynthPart(text) ?? 'lead'
    const direction: 1 | -1 = /\bprev(ious)?\b/.test(text) ? -1 : 1
    const genre = getGenre(context.beat.genreId)
    const recs = recommendComplementaryPresets(part, {
      bass: genre.sounds.bass,
      chords: genre.sounds.chords,
      lead: genre.sounds.lead,
    }, genre.id, 3)
    return {
      text: `Switched to the ${direction === 1 ? 'next' : 'previous'} ${part} preset. Here are a few other ${part} picks you can audition in one click:`,
      actions: [{ type: 'cyclePreset', part, direction }],
      suggestions: recs.map((match) => ({
        kind: 'preset',
        part,
        patchName: match.preset.name,
        summary: match.preset.summary,
        tags: match.preset.tags.slice(0, 4),
        reason: match.reason,
      })),
      navigate: isBeatRoute(context.route) ? undefined : 'create',
      unknown: false,
      mood: 'ready',
    }
  }

  // Mix-aware recommendation ("what lead fits this?", "recommend a bass preset", "pick a synth sound")
  const wantsRecommendation = /\b(recommend|suggest|pick|choose|give me|find)\b.*\b(preset|presets|patch|sound|lead|bass|chords?)\b/.test(text)
    || /\bwhat\b.*\b(preset|patch|sound|lead|bass|chords?)\b.*\b(fits?|goes?|works?)\b/.test(text)
    || /\b(preset|patch)\b/.test(text)

  // Also check if user mentioned an exact catalog preset name directly ("load Acid squelch", "use Warm pad")
  const exactCatalogHit = presetCatalog().find((preset) => text.includes(preset.name.toLowerCase()))

  if (!wantsRecommendation && !exactCatalogHit) return undefined
  // Don't hijack "make a metal beat" or "what is a synth"
  if (/\bmake (a|me a) /.test(text) && !/\b(preset|patch|sound)\b/.test(text) && !exactCatalogHit) return undefined

  const explicitPart = detectTargetSynthPart(text)
  const targetPart: SynthPart = explicitPart ?? exactCatalogHit?.roles[0] ?? 'lead'
  const currentPatchName = context.beat.patches?.[targetPart]

  const matches = exactCatalogHit
    ? [
      { preset: exactCatalogHit, score: 100, reason: 'exact preset match' },
      ...findPresets(exactCatalogHit.tags.slice(0, 4).join(' '), {
        part: targetPart,
        genreId: context.beat.genreId,
        currentPatchName: exactCatalogHit.name,
        limit: 2,
      }),
    ]
    : findPresets(text, { part: targetPart, genreId: context.beat.genreId, currentPatchName, limit: 3 })

  const genre = getGenre(context.beat.genreId)
  const finalMatches = matches.length > 0
    ? matches
    : recommendComplementaryPresets(targetPart, {
      bass: genre.sounds.bass,
      chords: genre.sounds.chords,
      lead: genre.sounds.lead,
    }, genre.id, 3)

  if (finalMatches.length === 0) return undefined

  const top = finalMatches[0]
  const applyImmediately = Boolean(exactCatalogHit) || /\b(load|use|put|switch|apply|give me|set)\b/.test(text)
  const actions: BeatAction[] = applyImmediately
    ? [{ type: 'preset', part: targetPart, patchName: top.preset.name }]
    : []

  const intro = applyImmediately
    ? `Loaded **${top.preset.name}** on ${targetPart} (${top.preset.summary}). Try the runners-up below or hit Undo anytime:`
    : `Here are my top ${targetPart} preset picks for that vibe — click Apply on any card to audition:`

  return {
    text: intro,
    actions,
    suggestions: finalMatches.map((match) => ({
      kind: 'preset',
      part: targetPart,
      patchName: match.preset.name,
      summary: match.preset.summary,
      tags: match.preset.tags.filter((t) => !['lead', 'bass', 'chords'].includes(t)).slice(0, 3),
      reason: match.reason,
    })),
    navigate: isBeatRoute(context.route) ? undefined : 'create',
    unknown: false,
    mood: 'ready',
  }
}

function matchArrangementCommand(text: string, context: EngineContext): Reply | undefined {
  const nav = isBeatRoute(context.route) ? undefined : 'create' as const

  if (/\b(apply|accept|keep|commit)\b.*\b(variation|arrangement|preview)\b/.test(text)) {
    return {
      text: 'Applied the previewed variation to your active arrangement (saved the previous version in Undo history).',
      actions: [{ type: 'applyArrangement' }],
      navigate: nav,
      createSubview: 'arrangement',
      unknown: false,
      mood: 'ready',
    }
  }

  if (/\b(discard|cancel|reject|drop)\b.*\b(variation|arrangement|preview)\b/.test(text)) {
    return {
      text: 'Discarded the variation preview — your active arrangement is unchanged.',
      actions: [{ type: 'discardArrangement' }],
      navigate: nav,
      createSubview: 'arrangement',
      unknown: false,
      mood: 'ready',
    }
  }

  if (/\b(undo|previous|revert)\b.*\b(arrangement|variation|song sections?)\b/.test(text)) {
    return {
      text: 'Restored the previous arrangement from Undo history.',
      actions: [{ type: 'undoArrangement' }],
      navigate: nav,
      createSubview: 'arrangement',
      unknown: false,
      mood: 'ready',
    }
  }

  if (
    /\b(generate|new|next|try another|preview)\b.*\b(song variation|arrangement|song sections?)\b/.test(text)
    || /\bnew song variation\b/.test(text)
  ) {
    return {
      text: 'Staged a new section-aware song variation preview in Arrangement — audition it or click Apply variation when ready.',
      actions: [{ type: 'previewArrangement', scope: 'song' }],
      navigate: nav,
      createSubview: 'arrangement',
      unknown: false,
      mood: 'ready',
    }
  }

  const explicitPartArrangement = /\b(vary)\b.*\b(drums?|bass|riff|chords?)\b/.test(text)
    || /\b(drums?|bass|riff|chords?)\s+(variation|arrangement)\b/.test(text)
  if (explicitPartArrangement) {
    const rawPart = (text.match(/\b(drums?|bass|riff|chords?)\b/)?.[1] ?? 'bass')
    const scope: ArrangementPart = rawPart.startsWith('drum')
      ? 'drums'
      : rawPart.startsWith('chord')
        ? 'chords'
        : rawPart === 'riff'
          ? 'riff'
          : 'bass'
    return {
      text: `Staged a ${scope} variation preview in Arrangement — audition it before applying.`,
      actions: [{ type: 'previewArrangement', scope }],
      navigate: nav,
      createSubview: 'arrangement',
      unknown: false,
      mood: 'ready',
    }
  }

  if (/\b(go|take me|open|show|switch)\b.*\b(arrangement|song sections?)\b/.test(text)) {
    return {
      text: 'Opening the Arrangement editor.',
      actions: [],
      navigate: nav,
      createSubview: 'arrangement',
      unknown: false,
      mood: 'ready',
    }
  }

  return undefined
}

/**
 * Riffmancer's built-in brain. Understands requests offline and turns them into Beat Maker
 * and Practice/Mix actions, so the mascot works with no server and no AI key.
 */
export function respond(input: string, context: EngineContext): Reply {
  const text = normalize(input)
  const reply = (body: string, extra: Partial<Reply> = {}): Reply => ({ text: body, actions: [], unknown: false, mood: 'ready', ...extra })

  if (!text) return reply('Say something and I\'ll make some noise.', { mood: 'confused' })
  if (/^(hi|hey|hello|yo|sup|hola|what's up|whats up)\b/.test(text) && text.split(' ').length <= 4) {
    return reply(`Hey! I'm ${ASSISTANT_NAME}. Tell me a genre, ask for a synth preset vibe ("dreamy chords preset"), or say "karaoke mode" for vocal rehearsal.`)
  }
  if (/^(thanks|thank you|thx|ty|cheers|nice|awesome|sick|rad)\b/.test(text)) return reply('🤘 Anytime. Keep it loud.')

  const genreAsked = findGenre(text)
  if (genreAsked && /\b(what is|what's|tell me about|describe|explain)\b/.test(text)) return reply(genreDescription(genreAsked))

  if (/\b(tips?|advice)\b/.test(text) && !genreAsked) return reply(genreTips(context.beat.genreId))
  if (genreAsked && /\b(tips?|advice)\b/.test(text)) return reply(genreTips(genreAsked))

  // Check vocal/practice commands before generic questions so "help me sing" & "karaoke mode" trigger immediately.
  const vocalReply = matchVocalOrPracticeCommand(text, context)
  if (vocalReply) return vocalReply

  // Check smart preset picker commands before generic Q&A so "what lead preset fits?" gives real preset cards.
  const presetReply = matchPresetCommand(text, context)
  if (presetReply) return presetReply

  if (isQuestion(text)) {
    for (const [pattern, answer] of ANSWERS) if (pattern.test(text)) return reply(answer)
  }

  // Check section-aware arrangement commands (always preview before applying).
  const arrangementReply = matchArrangementCommand(text, context)
  if (arrangementReply) return arrangementReply

  // Navigation.
  if (/\b(go|take me|open|show|switch)\b.*\bstem ?lab\b/.test(text)) return reply('Opening the Stem Lab.', { navigate: 'stems' })
  if (/\b(go|take me|open|show|switch)\b.*\bpractice\b/.test(text)) return reply('Opening Practice.', { navigate: 'practice' })
  if (/\b(go|take me|open|show|switch)\b.*\bmix(er)?\b/.test(text)) return reply('Opening Mix & Export.', { navigate: 'mix' })
  if (/\b(go|take me|open|show|switch)\b.*\b(tools?|suno)\b/.test(text)) return reply('Opening Tools & Integrations.', { navigate: 'tools' })
  if (/\b(go|take me|back)\b.*\bhome\b|\blanding page\b/.test(text)) return reply('Heading home.', { navigate: 'home' })
  const wantsBeatMaker = /\b(go|take me|open|show)\b.*\b(beat ?maker|studio|create)\b/.test(text)

  const actions: BeatAction[] = []
  const said: string[] = []

  if (genreAsked && genreAsked !== context.beat.genreId) {
    actions.push({ type: 'genre', id: genreAsked })
    said.push(`loaded ${getGenre(genreAsked).name}`)
  } else if (genreAsked) {
    said.push(`we're already in ${getGenre(genreAsked).name}`)
  }

  const tempo = findTempo(text)
  if (tempo?.bpm !== undefined) {
    const bpm = Math.max(60, Math.min(240, tempo.bpm))
    actions.push({ type: 'tempo', bpm })
    said.push(`tempo set to ${bpm} BPM`)
  } else if (tempo?.delta) {
    actions.push({ type: 'tempo', delta: tempo.delta })
    said.push(tempo.delta > 0 ? `sped up ${tempo.delta} BPM` : `slowed down ${-tempo.delta} BPM`)
  }

  const key = findKey(text)
  if (key) {
    actions.push({ type: 'key', ...key })
    said.push(`key set to ${key.root !== undefined ? NOTE_NAMES[key.root] : ''}${key.scale ? ` ${key.scale}` : ''}`.trim())
  }

  const tweak = findSynthTweak(text)
  if (tweak) {
    actions.push(tweak.part ? { type: 'synth', part: tweak.part, tweak: tweak.tweak } : { type: 'synth', tweak: tweak.tweak })
    said.push(`made the ${tweak.part ?? 'synth'} ${TWEAK_TEXT[tweak.tweak]}`)
  } else if (!key) {
    if (/\b(darker|sadder|evil|sinister|scarier|creepier)\b/.test(text)) {
      const scale: ScaleName = /\b(evil|sinister|scarier|creepier)\b/.test(text) ? 'phrygian' : 'minor'
      actions.push({ type: 'key', scale })
      said.push(`switched the mood to ${SCALE_LABELS[scale].toLowerCase()}`)
    } else if (/\b(happier|brighter|uplifting|happy)\b/.test(text)) {
      actions.push({ type: 'key', scale: 'major' })
      said.push('switched the mood to major (bright)')
    }
  }

  if (/\b(fill|drum roll|roll)\b/.test(text)) { actions.push({ type: 'fill' }); said.push('a fill is coming on the next bar') }
  if (/\bbeat b\b|\balt(ernate)? beat\b|\bother beat\b/.test(text)) { actions.push({ type: 'variation', which: 'alt' }); said.push('switched to beat B') }
  else if (/\bbeat a\b|\bmain beat\b/.test(text)) { actions.push({ type: 'variation', which: 'main' }); said.push('back to beat A') }
  else if (/\b(switch|change) (the )?(beat|groove)\b/.test(text)) { actions.push({ type: 'variation', which: 'toggle' }); said.push('flipped to the other groove') }
  if (/\b(mutate|surprise me|remix|shake (it )?up|randomi[sz]e|variation)\b/.test(text)) { actions.push({ type: 'mutate' }); said.push('mutated the drums') }
  if (/\b(reset|start over|default)\b/.test(text)) { actions.push({ type: 'reset' }); said.push('reset to the genre preset') }

  const partText = text.replace(/\bdrop [dc]\b|\bpower chords?( mode)?\b/g, '')
  for (const [pattern, part] of PART_WORDS) {
    if (!pattern.test(partText)) continue
    if (/\b(no|mute|drop|kill|remove|without|turn off|lose)\b/.test(partText)) { actions.push({ type: 'part', part, on: false }); said.push(`muted the ${part}`) }
    else if (/\b(bring back|unmute|add|turn on|with)\b/.test(partText) && !/\badd (a )?fill\b/.test(partText)) { actions.push({ type: 'part', part, on: true }); said.push(`${part} are back`) }
  }

  if (/\bdrum pads? mode\b|\bkeys? (as|are) drums\b|\bevery key (a|is a) drum\b/.test(text)) { actions.push({ type: 'keyboardMode', mode: 'drums' }); said.push('every key is a drum now') }
  else if (/\bsynth only\b|\bmelody mode\b/.test(text)) { actions.push({ type: 'keyboardMode', mode: 'synth' }); said.push('every key plays the synth now') }
  else if (/\bband mode\b/.test(text)) { actions.push({ type: 'keyboardMode', mode: 'band' }); said.push('back to Band mode') }

  let instrumentView: InstrumentView | undefined
  let tuning: TuningId | undefined
  let playMode: FretboardPlayMode | undefined
  if (/\b(5[\s-]?string|five[\s-]?string)\s+bass\b/.test(text)) { instrumentView = 'bass'; tuning = 'bass-5-string' }
  else if (/\bdrop d\s+bass\b|\bbass\s+(in\s+)?drop d\b/.test(text)) { instrumentView = 'bass'; tuning = 'bass-drop-d' }
  else if (/\bdrop c\b/.test(text)) { instrumentView = 'guitar'; tuning = 'guitar-drop-c' }
  else if (/\bdrop d\b/.test(text)) { instrumentView = 'guitar'; tuning = 'guitar-drop-d' }
  else if (/\b(bass (fretboard|neck|view)|switch to bass|show (the )?bass( fretboard| neck)?|use bass)\b/.test(text)) { instrumentView = 'bass' }
  else if (/\b(guitar (fretboard|neck|view)|switch to guitar|show (the )?guitar( fretboard| neck)?|use guitar|fretboard)\b/.test(text)) { instrumentView = 'guitar' }
  else if (/\b(switch to (the )?(keyboard|piano)|show (the )?(keyboard|piano)|(keyboard|piano) view)\b/.test(text)) { instrumentView = 'keyboard' }

  if (/\bpower chords?( mode)?\b/.test(text)) playMode = 'power'
  else if (/\b(riff mode|single notes? mode)\b/.test(text)) playMode = 'notes'

  if (instrumentView || tuning || playMode) {
    actions.push({ type: 'instrument', view: instrumentView, tuning, playMode })
    const partsSaid: string[] = []
    if (instrumentView === 'guitar') partsSaid.push('switched to the guitar fretboard')
    else if (instrumentView === 'bass') partsSaid.push('switched to the bass fretboard')
    else if (instrumentView === 'keyboard') partsSaid.push('switched back to the keyboard')
    if (tuning === 'guitar-drop-d' || tuning === 'bass-drop-d') partsSaid.push('tuned to Drop D')
    else if (tuning === 'guitar-drop-c') partsSaid.push('tuned to Drop C')
    else if (tuning === 'bass-5-string') partsSaid.push('loaded the 5-string bass')
    if (playMode === 'power') partsSaid.push('turned on Power Chords mode')
    else if (playMode === 'notes') partsSaid.push('switched to Riff / Notes mode')
    said.push(partsSaid.join(', '))
  }

  if (/\b(start|begin) recording\b|^record\b|\brecord (a take|this|it)\b/.test(text)) { actions.push({ type: 'record', on: true }); said.push('recording') }
  else if (/\bstop recording\b/.test(text)) { actions.push({ type: 'record', on: false }); said.push('stopped recording; your take is saved in the recorder dock') }

  if (/\b(split|separate)\b.*\btake\b|\b(ingest|process|send)\b.*\btake\b.*\b(stems\b|separate|split)\b/.test(text)) {
    actions.push({ type: 'ingestTake', separate: true })
    said.push('sending your latest take through the ingestion pipeline and queueing stem separation')
  } else if (/\b(ingest|process)\b.*\btake\b|\b(send|save|push)\b.*\btake\b.*\b(stem ?lab|pipeline|library|ingest)\b/.test(text)) {
    actions.push({ type: 'ingestTake', separate: false })
    said.push('sending your latest take into the ingestion pipeline')
  }

  const transportText = text.replace(/\b(start|stop) recording\b/g, '')
  const wantsStop = /\b(stop|pause|silence|shut up|quiet)\b/.test(transportText)
  const wantsPlay = /\b(play|start|go|hit it|drop it|jam|let's go|lets go|rock|make (a|me a|some)? ?(beat|song|track|instrumental))\b/.test(transportText) && !wantsStop
  if (wantsStop) { actions.push({ type: 'stop' }); said.push('band stopped') }
  else if (wantsPlay && !context.beat.playing) { actions.push({ type: 'play' }); said.push('band is playing') }
  else if (genreAsked && !context.beat.playing && !wantsStop) { actions.push({ type: 'play' }); said.push('band is playing') }

  const needsBeatMaker = actions.some((action) => action.type !== 'ingestTake') && !isBeatRoute(context.route)
  if (actions.length) {
    const sentence = said.join(', ')
    const lead = actions.some((action) => action.type === 'genre') ? '🤘 ' : ''
    const tip = actions.find((action) => action.type === 'genre') ? ` ${getGenre((actions.find((action) => action.type === 'genre') as { id: string }).id).tips[0]}` : ''
    return reply(`${lead}${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.${tip}`, { actions, navigate: needsBeatMaker ? 'beats' : undefined, mood: actions.some((action) => action.type === 'play') ? 'rocking' : 'ready' })
  }
  if (wantsBeatMaker) return reply('Opening the Beat Maker. Pick a genre and hit play.', { navigate: 'beats' })
  if (genreAsked) return reply(genreDescription(genreAsked))

  for (const [pattern, answer] of ANSWERS) if (pattern.test(text)) return reply(answer)

  return reply(`Hmm, that one's not in my setlist. Try "dreamy chords preset", "recommend a bass preset", "karaoke mode", "drop 2 semitones for vocals", "make a metal beat", or "make the synth darker".`, { unknown: true, mood: 'confused' })
}

/** Suggestion chips that fit the page the player is on. */
export function chipsFor(route: Route, beat: BeatStatus): string[] {
  if (isBeatRoute(route)) {
    return [
      'Recommend a lead preset',
      'Dreamy chords preset',
      'Next bass preset',
      beat.recording ? 'Stop recording' : 'Record a take',
      beat.playing ? 'Add a fill' : 'Play',
      beat.playing ? 'Faster' : 'Make a metal beat',
      'Make the synth heavier',
      'Undo preset',
    ]
  }
  if (route === 'stems' || route === 'practice' || route === 'mix') {
    return [
      'Sound out a vocal melody',
      'Analyze my vocal take',
      'Post punk vocals',
      'Vocal rehearsal setup',
      'Karaoke mode',
      'Extract lyrics',
    ]
  }
  return ['Make a post punk beat', 'Recommend a bass preset', 'Vocal rehearsal setup', 'What genres can you play?', 'What can you do?']
}
