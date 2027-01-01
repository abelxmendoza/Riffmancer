import { STATUS_REQUEST, statusSummary } from '../lib/buildStatus'
import { GENRES, getGenre } from '../beatmaker/genres'
import { NOTE_NAMES, SCALE_LABELS, type ScaleName } from '../beatmaker/theory'
import type { Route } from '../lib/route'
import type { BeatAction, BeatStatus, StudioAction, StudioStatus, SynthTweak } from './bus'
import { respondStudio } from './studioBrain'
import { LEARN } from '../learn/words'
import type { JamRequest } from '../jam/bus'
import { jamReplyText, parseJamAsk } from '../jam/words'
import type { PlayerAction } from '../player/bus'
import type { LiveAction } from '../live/bus'
import type { WorkstationAction } from '../workstation/bus'
import { WORKSTATION_PRESETS } from '../workstation/presets'
import type { StemName } from '../types'
import { THEMES } from '../player/themes'
import { themeReply } from '../theme/themes'
import { ASSISTANT_NAME } from './persona'

export type Mood = 'idle' | 'listening' | 'thinking' | 'ready' | 'rocking' | 'confused'

export interface Reply {
  text: string
  /** Changes for the Beat Maker. */
  actions: BeatAction[]
  /** Changes for the Studio. */
  studioActions?: StudioAction[]
  /** Changes for the music Player. */
  playerActions?: PlayerAction[]
  /** Changes for Live Mode rehearsal. */
  liveActions?: LiveAction[]
  /** Changes for the Virtual Workstation. */
  workstationActions?: WorkstationAction[]
  /** A page to open. */
  navigate?: Route
  /** Starts, restarts or stops a jam on the Riff Lab. */
  jam?: JamRequest
  /** True when the built-in brain didn't understand; the live model may take over. */
  unknown: boolean
  mood: Mood
  /** Change the app's colour theme. */
  theme?: { themeId?: string; follow?: boolean }
}

export interface EngineContext {
  route: Route
  beat: BeatStatus
  studio?: StudioStatus
}

const GENRE_ALIASES: [RegExp, string][] = [
  // Metal and rock kinds whose names contain other genres' words come first.
  [/\bgoth(?:ic)? metal\b/, 'metal-doom'],
  [/\bindustrial metal\b|\brammstein\b|\bministry\b/, 'metal-industrial'],
  [/\bfolk metal\b|\bviking metal\b|\bsymphonic( metal)?\b|\bepic metal\b/, 'metal-power'],
  [/\bglam (rock|metal)\b|\bhair metal\b|\barena rock\b|\bhard rock\b|\bac ?dc\b/, 'rock-hard'],
  [/\bstoner rock\b|\bdesert rock\b|\bkyuss\b/, 'rock-stoner'],
  [/\bdark ?wave\b|\bgoth(?:ic)?\b|\bbatcave\b|\bmareux\b/, 'darkwave'],
  [/\bebm\b|\bindustrial\b|\bfront 242\b|\bnitzer ebb\b/, 'ebm'],
  [/\bdark ?synth\b|\bsynth ?wave\b|\boutrun\b|\bkarl casey\b/, 'darksynth'],
  [/\bpost[\s-]?punk\b|\bcold ?wave\b|\bjoy division\b/, 'post-punk'],
  [/\bdrum (?:and|&|n) bass\b|\bdnb\b|\bd&b\b|\bjungle\b|\bliquid\b|\bneurofunk\b/, 'drum-and-bass'],
  [/\breggaet[oó]n\b|\bdembow\b|\bperreo\b|\blatin\b/, 'reggaeton'],
  [/\bphonk\b|\bmemphis\b|\bcowbell\b|\bdrift\b/, 'phonk'],
  [/\bnorte[nñ]o\b|\bbajo sexto\b|\btuba\b|\bpolka\b|\baccordion\b/, 'norteno'],
  [/\bshoe ?gaze\b|\bmy bloody valentine\b|\bmbv\b|\bguitar wall\b/, 'shoegaze'],
  [/\bboom ?bap\b|\bhip ?hop\b|\brap\b/, 'boom-bap'],
  [/\bhouse\b|\bdance\b|\btechno\b/, 'house'],
  [/\bthrash( metal)?\b|\bslayer\b|\bmegadeth\b|\bspeed metal\b|\bcrossover\b/, 'metal-thrash'],
  [/\bmelodic death( metal)?\b|\bmelodeath\b|\bgothenburg\b|\bin flames\b|\bat the gates\b/, 'metal-melodeath'],
  [/\bdeathcore\b|\bslam\b/, 'metal-deathcore'],
  [/\bgrind ?core\b|\bgrind\b|\bgoregrind\b|\bnapalm death\b/, 'metal-grind'],
  [/\bsludge( metal)?\b|\bpost[\s-]?metal\b|\bmelvins\b|\beyehategod\b/, 'metal-sludge'],
  [/\bdeath metal\b/, 'metal-death'],
  [/\bblack ?metal\b|\bblackgaze\b/, 'metal-black'],
  [/\bdoom( metal)?\b|\bstoner metal\b/, 'metal-doom'],
  [/\bmetalcore\b/, 'metal-metalcore'],
  [/\bdjent\b|\bprog(ressive)? metal\b/, 'metal-djent'],
  [/\bnu[\s-]?metal\b/, 'metal-nu'],
  [/\bgroove metal\b/, 'metal-groove'],
  [/\bheavy metal\b|\bnwobhm\b/, 'metal-heavy'],
  [/\bpower metal\b/, 'metal-power'],
  [/\bmetal\b|\bheavy\b|\bbreakdown\b/, 'metal'],
  [/\bpunk\b|\bskate\b|\bhardcore\b|\bpop[\s-]?punk\b/, 'punk'],
  [/\bclassic rock\b|\b(60s|70s|seventies|sixties) rock\b|\bboogie\b|\bled zeppelin\b/, 'rock-classic'],
  [/\bblues( rock)?\b|\b12[\s-]?bar\b|\btwelve[\s-]?bar\b|\bshuffle\b/, 'rock-blues'],
  [/\bgrunge\b|\bseattle\b|\bnirvana\b|\bsoundgarden\b/, 'rock-grunge'],
  [/\balt(ernative)?[\s-]?rock\b|\balternative\b|\b90s rock\b|\bpost[\s-]?grunge\b/, 'rock-alt'],
  [/\bgarage rock\b|\bgarage band\b/, 'rock-garage'],
  [/\bsouthern rock\b|\bcountry rock\b|\blynyrd\b/, 'rock-southern'],
  [/\bacoustic (song|track|ballad|tune|guitar song)\b|\bfolk( song| rock| tune)?\b|\bcampfire( song)?\b|\bsinger[\s-]?songwriter\b/, 'acoustic'],
  [/\brock\b|\brock ?n ?roll\b/, 'rock'],
]

const NOTE_LOOKUP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }

export function normalize(text: string) {
  return text.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9#&'.:\s-]/g, ' ').replace(/(?<!\d)[.:]|[.:](?!\d)/g, ' ').replace(/\s+/g, ' ').trim()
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

export function findTempo(text: string): { bpm?: number; delta?: number } | undefined {
  const exact = text.match(/\b(\d{2,3})\s*(?:bpm|beats per minute)\b/) ?? (/\b(tempo|speed|bpm)\b/.test(text) ? text.match(/\b(\d{2,3})\b/) : null)
  if (exact) return { bpm: Number(exact[1]) }
  if (/\b(a lot|way|much) faster\b|\bdouble time\b/.test(text)) return { delta: 25 }
  if (/\b(a lot|way|much) slower\b|\bhalf time\b/.test(text)) return { delta: -25 }
  if (/\b(faster|speed (it )?up|quicker|more energy)\b/.test(text)) return { delta: 10 }
  if (/\b(slower|slow (it )?down|chill(er)?)\b/.test(text)) return { delta: -10 }
  return undefined
}

export function findSynthTweak(text: string): SynthTweak | undefined {
  if (!/\b(synth|sound|lead|tone|guitar|keys)\b/.test(text)) return undefined
  if (/\b(darker|warmer|duller|muffled)\b/.test(text)) return 'darker'
  if (/\b(brighter|sharper|crisper)\b/.test(text)) return 'brighter'
  if (/\b(heavier|dirtier|distort(ed|ion)?|crunch(y|ier)?|gnarl(y|ier))\b/.test(text)) return 'heavier'
  if (/\b(cleaner|clean)\b/.test(text)) return 'cleaner'
  if (/\b(reverb|spac(e|ier|ey)|echo|bigger|wetter)\b/.test(text)) return 'spacier'
  if (/\b(drier|dry|tighter)\b/.test(text)) return 'drier'
  if (/\b(chorus|wider|shimmer)\b/.test(text)) return 'wider'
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
  [/\b(which|what) keys\b|\bcomputer (keys|keyboard)\b|\bkey ?map\b|\bkeyboard shortcuts\b|\bwithout a (midi )?keyboard\b/, 'No MIDI keyboard? Use your computer keys. On Create, open Make → Instruments → Keys → "Play along": the home row, A through the apostrophe, plays up the song\'s scale. In the Player, Space plays and N skips.'],
  [/\b(chord )?progression\b|\bdegrees?\b|\bwhat do the numbers mean\b/, 'The numbers 1–7 are the chords built on each note of the key, and a progression is the order you play them in. Post Punk loves 1-6-3-7, Punk lives on 1-4-5. In Band mode the low keys pick the chord and the bass and drums follow you.'],
  [/\b(midi|plug (it )?in|connect).*\b(keyboard|controller)?|\bkeyboard (not|isn't|won't) work/, 'Plug your MIDI keyboard in with USB (or pair it over Bluetooth) and open Riffmancer in Chrome or Edge. Make a song on Create, then open Make → Instruments → Keys → "Play along", then click Allow when the browser asks about MIDI. You play the song\'s own sounds, locked to its key. Safari can\'t do MIDI, but the computer keys A to \' work everywhere.'],
  [/\b(play|do|make|use) chords?\b|\bhow.*chords?\b/, 'The band plays the chords for you: on Create just ask "darker chords", "piano chords" or "change the chords". To play along yourself, open Make → Instruments → Keys → "Play along". Every key is locked to the song\'s key (the lit white keys are the notes that fit), so you can\'t hit a wrong one.'],
  [/\bwrong notes?\b|\bscale lock\b|\bout of key\b/, '"No wrong notes" snaps every synth key to the nearest note in the song\'s key, so even random mashing sounds musical. Turn it off in the keyboard panel if you want every note exactly as pressed.'],
  [/\b(download|export|save).*(song|beat|track|audio|take)\b|\brecord(ing)? audio\b/, 'On Create, "Sing over it" records your song into the Studio. The Studio exports a WAV mix or a zip of stems. Riffs from the Riff Lab download as MIDI. Everything also saves in this browser by itself.'],
  [/\bwhat('s| is) (a )?(bpm|tempo)\b/, 'BPM is beats per minute, the speed of the song. Reggaeton sits around 95, punk around 180, drum & bass at 174. Say "faster", "slower" or "tempo 160".'],
  [/\bwhat('s| is) swing\b/, 'Swing delays every other 16th note a little so the groove bounces instead of marching. Hip hop loves it; metal and punk usually keep it at zero.'],
  [/\bwhat('s| is) (a )?chord\b/, 'A chord is a few notes played together. Here one key gives you the whole chord, already in key, so you just pick which one feels right.'],
  [/\bwhat('s| is) (a )?(key|scale)\b|\bwhat('s| is) (a )?mood\b/, 'The key is the home note of the song, and the scale (the "Mood" menu) is the set of notes that sound right with it. Minor feels dark, major feels bright, phrygian feels evil. Try "key of A minor" or "make it darker".'],
  [/\bsynth(esizer)?\b.*\b(how|what|work|use)\b|\b(how|what)\b.*\bsynth(esizer)?\b/, 'The Synthesizer panel shapes three sounds: your melody, the chords and the bass. Pick a preset, then play with Brightness (dark to bright), Pluck (the "wah" at the start), Drive (distortion), Chorus, Echo and Space. Or just tell me "make the synth heavier".'],
  [/\b(music )?player\b|\bvisuals?\b|\bvisuali[sz](er|ation)s?\b|\bmilk ?drop\b/, 'The Player plays your own songs with visuals that react to the music: Skull Pulse (the emblem headbangs to your kick), Spectrum, Hyperspace, Inferno, Oscilloscope and MilkDrop with 100 trippy presets. Drop your files on the page, and they stay on your computer. Say "open the player" to go there.'],
  [/\bstem ?lab\b|\bstems?\b|\bsplit (a )?song\b/, 'Splitting a finished song into vocals, drums, bass and the rest now lives in the Player, under "Split into stems". It needs the Riffmancer server running on your computer, and shows up when it is. Or hit "+ Add audio" and pick "Split into stems".'],
  [/\bwhat genres\b|\bwhich genres\b|\blist (the )?genres\b|\bgenres\?/, `I can play ${GENRES.filter((genre) => genre.primary).map((genre) => genre.name).join(', ')}, plus ${GENRES.filter((genre) => !genre.primary).map((genre) => genre.name).join(' and ')}. Just say one, like "make it reggaeton".`],
  [/\bwho are you\b|\bwhat are you\b|\byour name\b/, `I'm ${ASSISTANT_NAME}, Riffmancer's roadie. Bone head, headstock hair, piano-key teeth. I set up the band, explain the buttons, and keep you out of music-theory homework.`],
  [/\bwhat (is|does) riffmancer\b|\bwhat can (you|i) do\b|\bhelp\b|\bhow (does this|do i start|does it work)\b/, `Four places, one me. Create writes whole songs ("make a punk song at 190", then "heavier chorus"). The Riff Lab turns your playing into notes and tabs and gives you ideas. The Studio records your vocals with genre presets. The Player plays your songs with visuals. Got audio? Hit "+ Add audio" and I'll ask what to do with it.`],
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

const VISUAL_WORDS: [RegExp, string][] = [
  [/\bmilk ?drop\b|\btrippy\b|\bpsychedelic\b|\bwinamp\b/, 'milkdrop'],
  [/\bskull\b/, 'skull'],
  [/\bspectrum\b|\bbars\b|\beq\b/, 'spectrum'],
  [/\bhyperspace\b|\bwarp\b|\bstars?\b|\btunnel\b/, 'warp'],
  [/\binferno\b|\bfire\b|\bflames?\b|\bembers?\b/, 'inferno'],
  [/\boscilloscope\b|\bscope\b|\bwave ?form\b/, 'scope'],
]

const THEME_WORDS: [RegExp, string][] = [
  [/\bblood\b|\bred\b/, 'blood'],
  [/\bcold ?wave\b|\bblack and white\b|\bmono(chrome)?\b|\bgr[ae]y\b/, 'coldwave'],
  [/\bneon\b|\brave\b|\bpurple\b|\bblue\b/, 'neon'],
  [/\bfuego\b|\borange\b|\bpink\b/, 'fuego'],
  [/\briot\b|\byellow\b/, 'riot'],
  [/\btoxic\b|\bgreen\b|\blime\b|\bdefault\b/, 'toxic'],
]

/** Requests Fret understands while the Player is open. */
export function playerCommand(text: string): { actions: PlayerAction[]; said: string } | undefined {
  if (/\bdemo\b/.test(text)) return { actions: [{ type: 'demo' }], said: 'Summoning the demo track. Turn it up.' }
  if (/\bfull ?screen\b|\bbig(ger)?\b/.test(text)) return { actions: [{ type: 'fullscreen' }], said: 'Full screen. Press Esc to come back.' }
  if (/\b(next|skip)\b.*\b(song|track|tune)\b|^skip$|^next$/.test(text)) return { actions: [{ type: 'next' }], said: 'Next song.' }
  if (/\b(previous|last|back)\b.*\b(song|track|tune)\b/.test(text)) return { actions: [{ type: 'previous' }], said: 'Going back a song.' }
  const isQuestionLike = /\?$|^(what|which|how)\b/.test(text)
  if (!isQuestionLike) {
    for (const [pattern, id] of VISUAL_WORDS) if (pattern.test(text)) return { actions: [{ type: 'visual', id }], said: id === 'milkdrop' ? 'MilkDrop on. Say "next visual" for a new trip.' : 'Visual switched.' }
    if (/\b(next|another|different|change)\b.*\b(visual|look|effect|trip|preset|scene)s?\b/.test(text)) return { actions: [{ type: 'visual' }], said: 'New look coming up.' }
    for (const [pattern, id] of THEME_WORDS) if (pattern.test(text) && /\b(make|colou?rs?|theme|turn|go|switch|it)\b/.test(text)) return { actions: [{ type: 'theme', id }], said: `Colours set to ${THEMES.find((theme) => theme.id === id)?.name}.` }
  }
  if (/\b(pause|stop|silence|shut up|quiet)\b/.test(text)) return { actions: [{ type: 'pause' }], said: 'Paused.' }
  if (/^(play|resume|go|hit it|start)\b|\bplay (it|music|something)\b/.test(text)) return { actions: [{ type: 'play' }], said: 'Playing. Watch the skull.' }
  return undefined
}


const LIVE_STEM_WORDS: [RegExp, StemName][] = [
  [/\bvocals?\b|\bsinging\b/, 'vocals'],
  [/\bdrums?\b/, 'drums'],
  [/\bbass\b/, 'bass'],
  [/\bother\b|\bguitars?\b|\bkeys\b/, 'other'],
]

/** Requests Fret understands while Live Mode is open (garage rehearsal). */
export function liveCommand(text: string): { actions: LiveAction[]; said: string } | undefined {
  const pedal = text.match(/\b(phantom|demon|cyberpunk|darkwave|industrial|clean)\b.*\b(preset|pedal|voice|vocal)\b|\b(preset|pedal|voice|vocal)\b.*\b(phantom|demon|cyberpunk|darkwave|industrial|clean)\b/)
  if (pedal) {
    const id = pedal[1] ?? pedal[4]
    return { actions: [{ type: 'pedalboard', presetId: id }], said: `${id[0].toUpperCase()}${id.slice(1)} pedal on. Stomp it loud.` }
  }
  if (/\b(next|skip)\b.*\b(song|track|tune)\b|^skip$|^next$/.test(text)) return { actions: [{ type: 'next' }], said: 'Next song in the set.' }
  if (/\b(previous|last|back)\b.*\b(song|track|tune)\b/.test(text)) return { actions: [{ type: 'previous' }], said: 'Back a song.' }
  if (/\b(loop|drill|repeat (this|that|the) (section|part))\b/.test(text)) {
    const on = /\b(off|stop|end|kill)\b/.test(text) ? false : /\b(on|start|begin)\b/.test(text) ? true : undefined
    return { actions: [{ type: 'loop', on }], said: on === false ? 'Loop off. Play through.' : 'Looping this section. Drill it.' }
  }
  if (/\bclick( track)?\b|\bmetronome\b/.test(text)) {
    const on = /\b(off|stop|kill|no)\b/.test(text) ? false : /\b(on|start|with)\b/.test(text) ? true : undefined
    return { actions: [{ type: 'click', on }], said: on === false ? 'Click off.' : 'Click on. Stay on the grid.' }
  }
  const countIn = text.match(/\bcount ?in\b.*\b(\d{1,2})\b|\b(\d{1,2})\b.*\bcount ?in\b/)
  if (countIn) {
    const beats = Math.min(16, Number(countIn[1] ?? countIn[2]))
    return { actions: [{ type: 'countIn', beats }], said: `Count-in set to ${beats} beats.` }
  }
  if (/\b(karaoke|vocal (viewer|chart|highway|lane)|lyrics? (viewer|on screen)|i('ll| will| wanna| want to)? sing|let me sing|sing along)\b/.test(text)) {
    const on = !/\b(hide|off|close|no more|stop)\b/.test(text)
    return { actions: [{ type: 'vocals', on }], said: on ? 'Vocal viewer up. Sing the notes as they hit the line, any octave.' : 'Vocal viewer closed.' }
  }
  for (const [pattern, stem] of LIVE_STEM_WORDS) {
    if (!pattern.test(text)) continue
    if (/\b(mute|drop|kill|remove|without|i('ll| will)? play|my part)\b/.test(text)) {
      return { actions: [{ type: 'muteStem', stem, muted: true }], said: `${stem[0].toUpperCase()}${stem.slice(1)} muted — that's your part now.` }
    }
    if (/\b(unmute|bring back|add back|with)\b/.test(text)) {
      return { actions: [{ type: 'muteStem', stem, muted: false }], said: `${stem[0].toUpperCase()}${stem.slice(1)} back in the band.` }
    }
  }
  if (/\b(pause|stop|silence|quiet)\b/.test(text)) return { actions: [{ type: 'pause' }], said: 'Paused. Take a breath.' }
  if (/^(play|resume|go|hit it|start|count me in)\b|\bplay (it|the song|the set)\b/.test(text)) return { actions: [{ type: 'play' }], said: 'Counting you in…' }
  return undefined
}

/** Requests Fret understands while the Workstation is open. */
export function workstationCommand(text: string): { actions: WorkstationAction[]; said: string } | undefined {
  if (/\b(next|another)\b.*\b(preset|sound|patch)\b/.test(text)) return { actions: [{ type: 'presetStep', delta: 1 }], said: 'Next sound.' }
  if (/\b(previous|last|back)\b.*\b(preset|sound|patch)\b/.test(text)) return { actions: [{ type: 'presetStep', delta: -1 }], said: 'Previous sound.' }
  for (const preset of WORKSTATION_PRESETS) {
    const words = preset.name.toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter((word) => word.length > 3)
    if (words.length && words.every((word) => text.includes(word))) {
      return { actions: [{ type: 'preset', id: preset.id }], said: `Loaded ${preset.name}.` }
    }
  }
  if (/\b(arp|arpeggiator|arpeggio)\b/.test(text)) {
    const pattern = /up.?down/.test(text) ? 'up-down' : /\bdown\b/.test(text) ? 'down' : /random/.test(text) ? 'random' : /\bup\b/.test(text) ? 'up' : undefined
    const on = /\b(off|stop|kill)\b/.test(text) ? false : true
    return { actions: [{ type: 'arp', on, pattern }], said: on ? `Arp on${pattern ? `, ${pattern}` : ''}. Hold a chord.` : 'Arp off.' }
  }
  if (/octave (up|higher)/.test(text)) return { actions: [{ type: 'octave', shift: 1 }], said: 'Octave up.' }
  if (/octave (down|lower)/.test(text)) return { actions: [{ type: 'octave', shift: -1 }], said: 'Octave down.' }
  const split = text.match(/split (?:at|on) ([a-g])(#| sharp)?(\d)?/)
  if (split) {
    const base: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }
    const note = 12 * (Number(split[3] ?? 4) + 1) + base[split[1]] + (split[2] ? 1 : 0)
    return { actions: [{ type: 'split', note }], said: `Split moved to ${split[1].toUpperCase()}${split[2] ? '#' : ''}${split[3] ?? 4}.` }
  }
  if (/\b(start|play)\b.*\b(band|style|accompaniment)\b|^play$/.test(text)) return { actions: [{ type: 'band', on: true }], said: 'Band in. Left hand picks the chord.' }
  if (/\b(stop|kill)\b.*\b(band|style|accompaniment)\b|^stop$/.test(text)) return { actions: [{ type: 'band', on: false }], said: 'Band out.' }
  return undefined
}

/**
 * Riffmancer's built-in brain. Understands requests offline and turns them into Beat Maker actions,
 * so the mascot works with no server and no AI key.
 */
export function respond(input: string, context: EngineContext): Reply {
  const text = normalize(input)
  const reply = (body: string, extra: Partial<Reply> = {}): Reply => ({ text: body, actions: [], unknown: false, mood: 'ready', ...extra })

  if (!text) return reply('Say something and I\'ll make some noise.', { mood: 'confused' })
  if (/^(hi|hey|hello|yo|sup|hola|what's up|whats up)\b/.test(text) && text.split(' ').length <= 4) {
    return reply(`Hey! I'm ${ASSISTANT_NAME}. What are we making today: post punk, metal, punk, drum & bass or reggaeton?`)
  }
  if (/^(thanks|thank you|thx|ty|cheers|nice|awesome|sick|rad)\b/.test(text)) return reply('🤘 Anytime. Keep it loud.')

  if (STATUS_REQUEST.test(text)) return reply(statusSummary(), { navigate: 'status' })

  const genreAsked = findGenre(text)
  if (genreAsked && /\b(what is|what's|tell me about|describe|explain)\b/.test(text)) return reply(genreDescription(genreAsked))

  if (/\b(tips?|advice)\b/.test(text) && !genreAsked) return reply(genreTips(context.beat.genreId))
  if (genreAsked && /\b(tips?|advice)\b/.test(text)) return reply(genreTips(genreAsked))

  const look = themeReply(text)
  if (look) return reply(look.text, { theme: look.theme })

  if (LEARN.test(text) && !/\b(my|recorded) (riff|recording|playing)\b/.test(text)) return reply('🎸 Opening Learn. Drop in a Suno song’s stems and pick your instrument, or learn the bass of the last song I wrote. Slow it down or loop a section.', { navigate: 'learn' })

  if (!isQuestion(text) && /\b(live band|rock ?band|play (it |this |my song )?live|band mode)\b/.test(text)) {
    const sing = /\b(sing|vocals?|karaoke)\b/.test(text)
    return reply(sing ? "Opening Live with my band and the vocal viewer. Pick what you play and I'll count you in." : "Opening Live with my band. Pick what you play and I'll count you in.", { navigate: 'live', liveActions: sing ? [{ type: 'vocals', on: true }] : [] })
  }
  const jam = isQuestion(text.replace(/^(can|could|will|would) you /, '')) ? undefined : parseJamAsk(text)
  if (jam) return reply(jamReplyText(jam), { navigate: 'riff', jam, mood: 'rocking' })

  const studio = respondStudio(text, context)
  if (studio) return reply(studio.text, { ...studio, actions: studio.actions ?? [] })

  if (isQuestion(text)) {
    for (const [pattern, answer] of ANSWERS) if (pattern.test(text)) return reply(answer)
  }

  // Navigation.
  if (/\b(go|take me|open|show|switch)\b.*\b(music player|player|visuali[sz]ers?)\b/.test(text)) return reply('Opening the Player. Drop in some songs or hit "Play a demo".', { navigate: 'player' })
  // On the Player page, plain transport words drive the player, unless they ask for a beat or a genre.
  if (context.route === 'player' && !findGenre(text) && !/\b(beat|groove|drums|bpm|tempo)\b/.test(text)) {
    const player = playerCommand(text)
    if (player) return reply(player.said, { playerActions: player.actions, mood: player.actions.some((action) => action.type === 'play' || action.type === 'demo') ? 'rocking' : 'ready' })
  }
  if (/\bsuno\b.*\b(sing|karaoke|vocals?|import|bring)\b|\b(sing over|swap|replace)\b.*\b(ai|suno)\b.*\b(singer|vocals?|song)\b/.test(text)) {
    return reply('Opening Practice. "Sing over a song" walks you through it: import your Suno song, I split the singer out and mute them, paste the lyrics so they light up as it plays, then record your own vocal over the band.', { navigate: 'practice' })
  }
  if (/\b(go|take me|open|show|switch)\b.*\bpractice\b/.test(text)) return reply('Opening Practice: loop the hard part, slow it down, tune up and sing over a real song.', { navigate: 'practice' })
  if (/\b(go|take me|open|show|switch)\b.*\b(live mode|rehearsal|garage|setlist)\b/.test(text)) return reply('Opening Live Mode. Mute your part and I will count you in.', { navigate: 'live' })
  // On the Live page, transport words drive the rehearsal, unless they ask for a beat or a genre.
  if (context.route === 'live' && !findGenre(text) && !/\b(beat|groove|bpm|tempo)\b/.test(text)) {
    const live = liveCommand(text)
    if (live) return reply(live.said, { liveActions: live.actions, mood: live.actions.some((action) => action.type === 'play') ? 'rocking' : 'ready' })
  }
  if (/\b(go|take me|open|show|switch)\b.*\b(instruments?|bass rigs?|guitar rigs?|rigs?|amps?)\b/.test(text)) return reply('Opening Instruments: pick the sound, play it over your song, then use it.', { navigate: 'instruments' })
  if (/\b(go|take me|open|show|switch)\b.*\b(workstation|keyboard|keys|piano)\b/.test(text)) return reply('Opening Instruments. The Keys tab has the workstation: left hand drives the band.', { navigate: 'instruments' })
  if (context.route === 'instruments' && !findGenre(text)) {
    const workstation = workstationCommand(text)
    if (workstation) return reply(workstation.said, { workstationActions: workstation.actions, mood: 'ready' })
  }
  if (/\b(go|take me|open|show|switch)\b.*\bstem ?lab\b/.test(text)) return reply('Opening the Stem Lab.', { navigate: 'stems' })
  if (/\b(go|take me|back)\b.*\bhome\b|\blanding page\b/.test(text)) return reply('Heading home.', { navigate: 'home' })
  const wantsBeatMaker = /\b(go|take me|open|show)\b.*\bbeat ?maker\b/.test(text)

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
    actions.push({ type: 'synth', tweak })
    said.push(`made the synth ${TWEAK_TEXT[tweak]}`)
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

  if (/^(next( song)?|another song|different song|new song|skip)$/.test(text) || /\b(next|another|different)\b.*\b(song|track|tune)\b/.test(text)) { actions.push({ type: 'nextSong' }); said.push('next song — completely different') }
  if (/\b(shred(ding)?|guitar solo|solo)\b/.test(text) && !/\bsynth only\b/.test(text)) { actions.push({ type: 'solo' }); said.push('guitar solo coming on the next bar — shredding') }
  if (/\b(fill|drum roll|roll)\b/.test(text)) { actions.push({ type: 'fill' }); said.push('a fill is coming on the next bar') }
  if (/\bbeat b\b|\balt(ernate)? beat\b|\bother beat\b/.test(text)) { actions.push({ type: 'variation', which: 'alt' }); said.push('switched to beat B') }
  else if (/\bbeat a\b|\bmain beat\b/.test(text)) { actions.push({ type: 'variation', which: 'main' }); said.push('back to beat A') }
  else if (/\b(switch|change) (the )?(beat|groove)\b/.test(text)) { actions.push({ type: 'variation', which: 'toggle' }); said.push('flipped to the other groove') }
  if (/\b(mutate|surprise me|remix|shake (it )?up|randomi[sz]e|variation)\b/.test(text)) { actions.push({ type: 'mutate' }); said.push('mutated the drums') }
  if (/\b(reset|start over|default)\b/.test(text)) { actions.push({ type: 'reset' }); said.push('reset to the genre preset') }

  for (const [pattern, part] of PART_WORDS) {
    if (!pattern.test(text)) continue
    if (/\b(no|mute|drop|kill|remove|without|turn off|lose)\b/.test(text)) { actions.push({ type: 'part', part, on: false }); said.push(`muted the ${part}`) }
    else if (/\b(bring back|unmute|add|turn on|with)\b/.test(text) && !/\badd (a )?fill\b/.test(text)) { actions.push({ type: 'part', part, on: true }); said.push(`${part} are back`) }
  }

  if (/\bdrum pads? mode\b|\bkeys? (as|are) drums\b|\bevery key (a|is a) drum\b/.test(text)) { actions.push({ type: 'keyboardMode', mode: 'drums' }); said.push('every key is a drum now') }
  else if (/\bsynth only\b|\bmelody mode\b/.test(text)) { actions.push({ type: 'keyboardMode', mode: 'synth' }); said.push('every key plays the synth now') }
  else if (/\bband mode\b/.test(text)) { actions.push({ type: 'keyboardMode', mode: 'band' }); said.push('back to Band mode') }

  if (/\b(start|begin) recording\b|^record\b|\brecord (a take|this|it)\b/.test(text)) { actions.push({ type: 'record', on: true }); said.push('recording') }
  else if (/\bstop recording\b/.test(text)) { actions.push({ type: 'record', on: false }); said.push('stopped recording; grab your take from "Download take"') }

  const wantsStop = /\b(stop|pause|silence|shut up|quiet)\b/.test(text) && !/\bstop recording\b/.test(text)
  const wantsPlay = /\b(play|start|go|hit it|drop it|jam|let's go|lets go|rock|make (a|me a|some)? ?(beat|song|track|instrumental))\b/.test(text) && !wantsStop
  if (wantsStop) { actions.push({ type: 'stop' }); said.push('band stopped') }
  else if (wantsPlay && !context.beat.playing) { actions.push({ type: 'play' }); said.push('band is playing') }
  else if (genreAsked && !context.beat.playing && !wantsStop) { actions.push({ type: 'play' }); said.push('band is playing') }

  const needsBeatMaker = actions.length > 0 && context.route !== 'beats'
  if (actions.length) {
    const sentence = said.join(', ')
    const lead = actions.some((action) => action.type === 'genre') ? '🤘 ' : ''
    const tip = actions.find((action) => action.type === 'genre') ? ` ${getGenre((actions.find((action) => action.type === 'genre') as { id: string }).id).tips[0]}` : ''
    return reply(`${lead}${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.${tip}`, { actions, navigate: needsBeatMaker ? 'beats' : undefined, mood: actions.some((action) => action.type === 'play') ? 'rocking' : 'ready' })
  }
  if (wantsBeatMaker) return reply('The beat maker is part of Create now. Ask me for a song there, and open Make → Instruments → Keys → "Play along" to jam on your keyboard.', { navigate: 'create' })
  if (genreAsked) return reply(genreDescription(genreAsked))

  for (const [pattern, answer] of ANSWERS) if (pattern.test(text)) return reply(answer)

  return reply(`Hmm, that one's not in my setlist. Try "make a metal beat", "faster", "add a fill", "key of D minor", "make the synth darker", or ask "how do I play chords?".`, { unknown: true, mood: 'confused' })
}

/** Suggestion chips that fit the page the player is on. */
export function chipsFor(route: Route, _beat?: BeatStatus): string[] {
  if (route === 'studio') return ['Mute the song\'s vocals', 'Pick my presets', 'Record a take', 'Write lyrics for this beat', 'Help with my lyrics', 'Karaoke on', 'Rhymes for fire', 'Play', 'Use the scream preset', 'Add a double track', 'Make the vocals reggaeton', 'Turn the click off', 'Export the mix', 'How do I fix latency?']
  if (route === 'lyrics') return ['Write the chorus', 'Find my hook', 'Check my lyrics', 'Rhymes for night', 'Map the story', 'Make my lyrics darker']
  if (route === 'player') return ['Play a demo', 'Next visual', 'Switch to MilkDrop', 'Make it blood red', 'Next song', 'Full screen', 'What visuals are there?']
  if (route === 'stems') return ['What is the Stem Lab?', 'Take me to the Beat Maker', 'Make a punk beat']
  if (route === 'live') return ['Play', 'Next song', 'Loop this section', 'Mute the bass', 'Click on', 'Count in 8']
  if (route === 'instruments') return ['Start the band', 'Next preset', 'Arp on up-down', 'Load the acid lead', 'Octave up', 'Stop the band']
  return ['Make a post punk song', 'Take the wheel: make a metal song, then sing over it', 'Tab my guitar riff', 'Open the studio', 'Help me write lyrics', 'Tell me about metal', 'What genres can you play?', 'How do I connect my MIDI keyboard?', 'What can you do?']
}
