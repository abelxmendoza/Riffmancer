import { trackMelody } from './melody'
import { hzToMidi, trackPitch } from './tune/pitch'
import type { VoiceNote } from './voiceNotes'
import type { VocalChain } from './presets'
import type { TuneAmount } from './tune/tune'

/**
 * Listens to a recorded take the way a producer would: is it loud enough, clean, on time, in tune?
 * Everything is measured from the samples, in the browser. Timing and pitch are compared with the
 * original singer's melody, which is itself an estimate, so octaves are ignored.
 */

export type VocalFix = 'timing' | 'tune' | 'noise' | 'harsh' | 'quiet'

export interface VocalReport {
  /** Nothing worth judging: silence, or a take with hardly any singing. */
  silent: boolean
  peakDb: number
  /** How many separate moments hit the ceiling. */
  clips: number
  /** How far the singing sits above the room, in dB. */
  clearance?: number
  noiseDb: number
  voiceDb: number
  /** Seconds the take sits behind the melody (negative: ahead). Missing when it couldn't tell. */
  late?: number
  /** Share of sung time close to the melody, 0-1. Missing when it couldn't follow the pitch. */
  inTune?: number
  /** Usual miss in semitones: below zero is flat. */
  lean?: number
  /** How strong the "s" sounds are next to the singing, in dB. */
  harshDb: number
  /** The line that strayed most, when one stands out. */
  weakLine?: number
  fixes: VocalFix[]
}

export const db = (value: number) => (value > 1e-9 ? 20 * Math.log10(value) : -180)
const at = (sorted: number[], share: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * share)))]
/** Distance to a note ignoring octaves, in semitones. */
export const miss = (midi: number, note: number) => ((((midi - note + 6) % 12) + 12) % 12) - 6

export const STEP = 0.02
const MAX_LAG = 0.4

/** What was heard in a recording, frame by frame. Slow to work out, so one listen serves every question about it. */
export interface Heard {
  /** Loudness, "s" energy and pitch (NaN where there's no note) for every STEP seconds. */
  level: Float32Array
  bright: Float32Array
  midi: Float32Array
  peakDb: number
  /** Seconds into the recording where it distorted. */
  clipAt: number[]
}

export function hearVoice(samples: Float32Array, sampleRate: number): Heard {
  const size = Math.round(STEP * sampleRate)
  const count = Math.floor(samples.length / size)
  const level = new Float32Array(count)
  const bright = new Float32Array(count)
  const clipAt: number[] = []
  let peak = 0
  let hot = 0
  let lastClip = -Infinity
  let low = 0
  const smooth = 1 - Math.exp((-2 * Math.PI * 5000) / sampleRate)
  for (let frame = 0; frame < count; frame++) {
    let sum = 0
    let high = 0
    for (let i = frame * size; i < (frame + 1) * size; i++) {
      const x = samples[i]
      const size1 = Math.abs(x)
      if (size1 > peak) peak = size1
      hot = size1 >= 0.985 ? hot + 1 : 0
      if (hot === 3 && i - lastClip > sampleRate * 0.1) { clipAt.push(i / sampleRate); lastClip = i }
      sum += x * x
      low += smooth * (x - low)
      high += (x - low) * (x - low)
    }
    level[frame] = Math.sqrt(sum / size)
    bright[frame] = Math.sqrt(high / size)
  }
  const peakDb = db(peak)
  // The melody tracker copes with grit and shouting; the finer tracker sharpens it where the voice is clean.
  const midi = new Float32Array(count).fill(NaN)
  const loudest = level.reduce((most, value) => Math.max(most, value), 0)
  if (peakDb >= -60) {
    for (const { seconds, midi: pitch } of trackMelody(samples, sampleRate)) {
      const index = Math.round(seconds / STEP)
      if (pitch !== undefined && index < count && level[index] > loudest * 0.02) midi[index] = pitch
    }
    for (const frame of trackPitch(samples, sampleRate).frames) {
      const index = Math.floor(frame.at / size)
      if (frame.hz <= 0 || index >= count || Number.isNaN(midi[index])) continue
      const off = miss(hzToMidi(frame.hz), midi[index])
      if (Math.abs(off) < 0.8) midi[index] += off
    }
  }
  return { level, bright, midi, peakDb, clipAt }
}

export interface VocalCheckInput {
  samples: Float32Array
  sampleRate: number
  /** Where the first sample sits in the song. */
  start: number
  notes?: readonly VoiceNote[]
  lineTimes?: readonly number[]
  /** What hearVoice already found in these samples. */
  heard?: Heard
}

export function checkVocal({ samples, sampleRate, start, notes = [], lineTimes = [], heard = hearVoice(samples, sampleRate) }: VocalCheckInput): VocalReport {
  const { level, bright, midi, peakDb } = heard
  const clips = heard.clipAt.length
  const count = level.length
  const sung = [...level.keys()].filter((frame) => !Number.isNaN(midi[frame]))
  const voiceDb = sung.length ? db(Math.sqrt(sung.reduce((sum, frame) => sum + level[frame] ** 2, 0) / sung.length)) : -180
  const quietest = [...level].sort((a, b) => a - b)
  let noiseDb = quietest.length ? db(at(quietest, 0.05)) : -180
  const silent = peakDb < -45 || sung.length * STEP < 0.6
  const loudEss = [...bright].sort((a, b) => a - b)
  const harshDb = loudEss.length ? db(at(loudEss, 0.985)) - voiceDb : -180
  const report: VocalReport = { silent, peakDb, clips, noiseDb, voiceDb, harshDb, fixes: [] }
  if (silent) return report
  // The melody on the same frames, with room to slide either way.
  const pad = Math.round(MAX_LAG / STEP)
  const wide = count + pad * 2
  const melody = new Float32Array(wide).fill(NaN)
  for (const [from, to, note] of notes) {
    const first = Math.max(0, Math.round((from - start) / STEP) + pad)
    const last = Math.min(wide, Math.round((to - start) / STEP) + pad)
    for (let frame = first; frame < last; frame++) melody[frame] = note
  }
  // Only the rests say anything about the room: well clear of the singing, so tails and breaths don't count.
  const gap = Math.round(0.4 / STEP)
  const rests: number[] = []
  let since = 0
  for (let frame = 0; frame < count; frame++) {
    since = !Number.isNaN(midi[frame]) || !Number.isNaN(melody[frame + pad]) ? 0 : since + 1
    if (since > gap) rests.push(level[frame])
  }
  if (rests.length * STEP >= 0.5) {
    noiseDb = db(at(rests.sort((a, b) => a - b), 0.3))
    report.noiseDb = noiseDb
    report.clearance = voiceDb - noiseDb
  }
  const score = (lag: number) => {
    let total = 0
    for (let frame = 0; frame < count; frame++) {
      const note = melody[frame + pad - lag]
      const voiced = !Number.isNaN(midi[frame])
      if (Number.isNaN(note)) { if (voiced) total -= 0.5; continue }
      total += voiced ? (Math.abs(miss(midi[frame], note)) < 0.7 ? 1 : 0.25) : 0
    }
    return total
  }
  const expected = melody.slice(pad, pad + count).filter((note) => !Number.isNaN(note)).length
  if (expected * STEP >= 1.5) {
    let best = 0
    let bestScore = score(0)
    const here = bestScore
    for (let lag = -pad; lag <= pad; lag++) { const value = score(lag); if (value > bestScore) { bestScore = value; best = lag } }
    const edge = Math.abs(best) === pad
    const sure = !edge && bestScore > expected * 0.3 && (best === 0 || bestScore - here > expected * 0.03)
    if (sure) report.late = Math.round(best * STEP * 100) / 100
    const lag = sure ? best : 0

    const line = (seconds: number) => { let index = -1; while (index + 1 < lineTimes.length && lineTimes[index + 1] <= seconds + 0.1) index++; return index }
    const lines = new Map<number, { good: number; all: number }>()
    const near: number[] = []
    let good = 0
    let judged = 0
    for (let frame = 0; frame < count; frame++) {
      const note = melody[frame + pad - lag]
      if (Number.isNaN(note) || Number.isNaN(midi[frame])) continue
      const off = miss(midi[frame], note)
      judged++
      const hit = Math.abs(off) < 0.6
      if (hit) good++
      if (Math.abs(off) < 1.5) near.push(off)
      const index = line(start + (frame - lag) * STEP)
      if (index < 0) continue
      const seen = lines.get(index) ?? { good: 0, all: 0 }
      seen.all++
      if (hit) seen.good++
      lines.set(index, seen)
    }
    // Below this it's spoken, screamed or a harmony: say so rather than call it out of tune.
    if (judged * STEP >= 1 && near.length > judged * 0.45) {
      report.inTune = good / judged
      near.sort((a, b) => a - b)
      report.lean = Math.round(at(near, 0.5) * 100) / 100
      const worst = [...lines].filter(([, seen]) => seen.all * STEP >= 0.4).map(([index, seen]) => ({ index, share: seen.good / seen.all })).sort((a, b) => a.share - b.share)[0]
      if (worst && worst.share < 0.5 && worst.share < report.inTune - 0.15) report.weakLine = worst.index
    }
  }

  if (report.late !== undefined && Math.abs(report.late) >= 0.05) report.fixes.push('timing')
  if (report.inTune !== undefined && report.inTune < 0.85) report.fixes.push('tune')
  if (report.clearance !== undefined && report.clearance < 32) report.fixes.push('noise')
  if (harshDb > -3) report.fixes.push('harsh')
  if (peakDb < -15) report.fixes.push('quiet')
  return report
}

export const tuneFor = (report: VocalReport): TuneAmount => ((report.inTune ?? 1) < 0.6 ? 'natural' : 'subtle')

/** The effect changes a fix makes. Timing, tuning, noise and level change the track or the take instead. */
export function chainFix(chain: VocalChain, fix: VocalFix): Partial<VocalChain> {
  if (fix === 'harsh') return { deess: Math.min(1, Math.round((chain.deess + 0.3) * 100) / 100) }
  return {}
}

/** Decibels to turn a quiet take up by, on top of where its fader already sits. */
export const boostFor = (report: VocalReport, volume = 0) => Math.max(0, Math.min(9, Math.round(-9 - report.peakDb - volume)))

/** The fixes a take still needs. The recording never changes, so one already made must not be made twice. */
export function fixesLeft(report: VocalReport, track: { chain?: VocalChain | null; volume: number; tune?: unknown }, cleaned = false): VocalFix[] {
  return report.fixes.filter((fix) => {
    if (fix === 'quiet') return report.peakDb + track.volume < -15
    if (fix === 'tune') return !track.tune
    if (fix === 'noise') return !cleaned
    if (fix === 'harsh') return (track.chain?.deess ?? 0) < 0.6
    return true
  })
}

const FIX_LABELS: Record<VocalFix, string> = { timing: 'Fix the timing', tune: 'Tune it', noise: 'Cut the noise', harsh: 'Soften the S sounds', quiet: 'Turn me up' }
export const fixLabel = (fix: VocalFix) => FIX_LABELS[fix]

/** What Fret says about a take: one line for the headline, then what he measured. */
export function describeReport(report: VocalReport, lines: readonly string[] = []): { text: string; list: string[] } {
  if (report.silent) {
    return report.peakDb < -45
      ? { text: 'I barely heard anything on that take. Check the cable and the gain, and that your browser is using the right mic. A condenser mic also needs 48V switched on.', list: [] }
      : { text: "I heard sound but hardly any singing. Sing a full line and I'll tell you how it went.", list: [] }
  }
  const list: string[] = []
  if (report.clips) list.push(`Too loud in ${report.clips} ${report.clips === 1 ? 'spot' : 'spots'}: it distorted going in, and I can't undo that. Turn the mic gain down and sing it again.`)
  else if (report.peakDb < -15) list.push('Level: a bit quiet. Turn the mic gain up for the next take.')
  else list.push('Level: good.')
  if (report.clearance !== undefined) list.push(report.clearance < 32 ? 'Background: I can hear the room or the headphones between lines.' : 'Background: clean.')
  if (report.late === undefined) list.push('Timing (estimate): I couldn’t tell on this one.')
  else if (Math.abs(report.late) < 0.05) list.push('Timing (estimate): right on it.')
  else list.push(`Timing (estimate): about ${Math.round(Math.abs(report.late) * 1000)} ms ${report.late > 0 ? 'late' : 'early'}.`)
  if (report.inTune === undefined) list.push('Pitch (estimate): I couldn’t match it to the melody. That’s normal for screams, spoken lines and harmonies.')
  else list.push(`Pitch (estimate): ${report.inTune >= 0.85 ? 'in tune' : report.inTune >= 0.6 ? 'mostly in tune' : 'wandering off the melody'}${(report.lean ?? 0) <= -0.2 ? ', leaning flat' : (report.lean ?? 0) >= 0.2 ? ', leaning sharp' : ''}.`)
  if (report.fixes.includes('harsh')) list.push('The S sounds are sharp.')
  if (report.weakLine !== undefined && lines[report.weakLine]) list.push(`Weakest line (estimate): “${lines[report.weakLine]}”`)
  const text = report.clips ? 'That one distorted going in. Worth another take with less gain.'
    : report.late === undefined && report.inTune === undefined ? 'I heard you, but couldn’t follow the melody well enough to judge it. Listen back and trust your ears.'
    : !report.fixes.length ? 'That’s a keeper. I wouldn’t change anything.'
      : report.fixes.length === 1 ? 'Good take. One thing I’d fix.' : `I like it. ${report.fixes.length} things I’d clean up.`
  return { text, list }
}

export type VocalAsk =
  | { kind: 'listen' }
  | { kind: 'produce' }
  | { kind: 'fix'; fix: VocalFix | 'all' }
  | { kind: 'sound'; what: 'reverb' | 'echo' | 'grit' | 'width' | 'bright' | 'level'; up: boolean; off?: boolean }
  | { kind: 'match' }
  | { kind: 'sections' }
  | { kind: 'suggest-fx' }
  | { kind: 'clone-chorus' }
  | { kind: 'polish-choruses' }
  /** One finished vocal made from the picked lines. */
  | { kind: 'finish'; amount?: 'light' | 'medium' | 'tight' | 'singer' }
  | { kind: 'undo' }
  /** Your takes as you sang them, with the sound from before any fixes. */
  | { kind: 'original' }
  /** Sing one line again: the one you're on when none is named. */
  | { kind: 'redo'; line?: number }
  /** Pick the best take of every line. */
  | { kind: 'best' }
  /** Show every line with its takes. */
  | { kind: 'lines' }
  /** New words for one line: `to` when they said them, otherwise Fret suggests some. */
  | { kind: 'words'; line?: number; find?: string; to?: string; seed?: number }

const SOUNDS: [Extract<VocalAsk, { kind: 'sound' }>['what'], RegExp][] = [
  ['reverb', /\b(reverb|room(y)?|space|spacious|wet(ter)?)\b/],
  ['echo', /\b(echo|delay)\b/],
  ['grit', /\b(grit(ty)?|distort(ion|ed)?|dirt(y)?|crunch(y)?|drive)\b/],
  ['width', /\b(wid(e|er|th)|doubl(e|ed|ing)|thick(er)?)\b/],
  ['bright', /\b(bright(er|ness)?|crisp(er)?|treble)\b/],
  ['level', /\b(loud(er)?|volume|turn (me|my \w+) up)\b/],
]

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']

/** Requests about one line: other words, singing it again, or picking its best take. */
function parseLineAsk(input: string): VocalAsk | undefined {
  const said = input.trim().replace(/[’‘]/g, "'")
  const text = said.toLowerCase()
  if (/\b(pick|use|choose|find|keep|put together)\b.*\b(best|good)\b.*\b(takes?|lines?|parts?|bits?)\b|\bbest takes?\b/.test(text)) return { kind: 'best' }
  if (/\b(show|see|open|pick|choose|swap|compare)\b.*\b(my |the |all |every )?(takes|lines)\b/.test(text)) return { kind: 'lines' }
  const number = text.match(/\bline (?:number )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/)?.[1]
  const line = number ? (NUMBERS.indexOf(number) + 1 || Number(number)) - 1 : undefined
  const where = line === undefined || line < 0 ? {} : { line }
  if (/\b(sing|redo|record|do|try|retake)\b.*\b(line|part|bit|that|this)\b.*\b(again|over|once more)\b|\b(redo|retake|re-?record)\b.*\bline\b/.test(text)) return { kind: 'redo', ...where }
  // The words in quotes say which line, or are the new ones after "to".
  const quoted = [...said.matchAll(/["“]([^"”]+)["”]/g)].map((match) => match[1].trim())
  const change = /\b(change|rewrite|reword|replace|swap|edit|fix|rephrase)\b/.test(text)
  const aboutLine = number !== undefined || /\b(this|that|the|current) line\b|\ba (different|better|new) line\b/.test(text)
  if ((change && (aboutLine || quoted.length)) || (aboutLine && /\b(don'?t|do not|hate|dislike|not) (like|feeling|into)?\b|\bhate\b|\b(ideas?|options|suggest\w*|different|better|other) \b|\bwords\b/.test(text))) {
    const to = said.match(/\b(?:to|with|into|as)[: ]\s*["“]?(.+?)["”]?\s*$/i)?.[1]?.trim()
    const says = to && !/^(something|some|sound|be|a |fit|rhyme|make|make it|it)\b/i.test(to) ? to : undefined
    const find = quoted.find((words) => words !== says && !says?.includes(words))
    return { kind: 'words', ...where, ...(find ? { find } : {}), ...(says ? { to: says } : {}) }
  }
  if (/\b(change|rewrite|edit|fix|reword)\b.*\b(lyrics|words)\b/.test(text) && !/\b(darker|brighter|shorter|rhyme|metal|goth|hook)\b/.test(text)) return { kind: 'words' }
  return undefined
}

/** Requests about the voice you just recorded, in sing mode. */
/** A combined request needs the full finish workflow, including the guide sound. */
export function parseProductionAsk(input: string): Extract<VocalAsk, { kind: 'produce' }> | undefined {
  const text = input.toLowerCase().trim()
  if (/^(how|why|what|where|does|is)\b/.test(text)) return undefined
  const cleanup = /\b(clean( up)?|polish|finish|fix|improve|tune)\b/.test(text)
  const takes = /\b(takes?|vocals?|voice|recordings?|singing)\b/.test(text)
  const reference = /\b(ai|original|guide|reference)\b/.test(text) && /\b(singer|vocals?|voice|effects?|sound|fx)\b/.test(text)
  return cleanup && takes && reference ? { kind: 'produce' } : undefined
}

export function parseVocalAsk(input: string): VocalAsk | undefined {
  const text = input.toLowerCase().trim()
  const production = parseProductionAsk(input)
  if (production) return production
  if (/\b(back to|restore|bring back|give me back|go back to|reset( to)?|revert( to)?|return to)\b.*\b(my |the )?(original|unfixed|unfinished|raw|real|own|old) ?(vocals?|voice|takes?|sound|singing|version|recording)?\b|\b(undo|remove|drop|lose|get rid of|turn off)\b.*\b(all )?(the |my )?(fix(es)?|finish(ed)?|clean ?up|matching)\b.*\b(vocals?|voice|takes?|sound|version)?|\bhow i (actually )?sang it\b/.test(text) && !/\bmatch (it |me |my )?(to|like)\b|\b(singer|guide|ai)\b/.test(text)) return { kind: 'original' }
  if (/^(undo|put (it|that) back|go back|revert)\b/.test(text)) return { kind: 'undo' }
  if (/\b(finish|polish|perfect)\b.*\b(vocals?|voice|singing|takes?|recording)\b|\bmake (it|them|my takes?|my vocals?|the lines) (all )?(fit|sound finished|sound professional)\b/.test(text)) {
    const amount = /\b(light(ly)?|subtle|gentle|a little|natural)\b/.test(text) ? 'light' : /\b(tight(ly)?|perfect|hard|as close)\b/.test(text) ? 'tight' : undefined
    return amount ? { kind: 'finish', amount } : { kind: 'finish' }
  }
  if (/\b(build|polish|smooth|balance|comp|fuse|combine)\b.*\b(chorus|choruses|hooks?)\b/.test(text)) return { kind: 'polish-choruses' }
  if (/\b(clone|duplicate|copy|repeat)\b.*\b(chorus|choruses|hook|refrain)\b/.test(text)) return { kind: 'clone-chorus' }
  if (/\b(suggest|recommend|optimi[sz]e|find|try)\b.*\b(fx|effects?|vocal chain|vocal sound)\b/.test(text)) return { kind: 'suggest-fx' }
  if (/\b(match|copy|analy[sz]e|apply)\b.*\b(fx|effects?|sound)\b.*\b(by|per|each|every) (section|verse|chorus)\b/.test(text)) return { kind: 'sections' }
  const line = parseLineAsk(input)
  if (line) return line
  if (/\bhow (did|do|was|were|is|does)\b.*\b(i|my|that|it|take|vocals?|voice)\b/.test(text) && !/\bfix\b|\blatency\b/.test(text)) return { kind: 'listen' }
  if (/^(how|what|why|where|when|which)\b/.test(text)) return undefined
  if (/\b(listen to|check|review|analy[sz]e|rate|judge|critique|feedback)\b/.test(text) && !/\bmy mic\b/.test(text)) return { kind: 'listen' }
  if (/\blisten\b/.test(text) && !/\blisten back\b|\blet me\b/.test(text)) return { kind: 'listen' }
  // "Match my vocal to the AI singer" is the full Finish, not only the tone copy.
  if (/\b(match|mimic|copy|imitate|clone|like|closer to|similar to)\b.*\b(ai|guide|suno) (singer|guide|vocals?|voice)\b|\b(ai|guide) (singer|vocals?)'?s? (effects?|sound|tone|reverb)\b/.test(text)) return { kind: 'finish', amount: 'singer' }
  if (/\b(match|mimic|copy|imitate|clone)\b.*\b(singer|original|vocals?|voice|effects?|sound|preset|ai)\b|\b(sound|make me sound) (more )?like\b.*\b(singer|original|ai|song)\b|\bsame (effects?|sound|preset)s?\b/.test(text)) return { kind: 'match' }
  const quieter = /\b(quieter|softer|turn (me|my \w+) down|lower my (voice|vocals?))\b/.test(text)
  if (quieter) return { kind: 'sound', what: 'level', up: false }
  const off = /\b(no|remove|without|kill|turn off)\b/.test(text)
  const down = off || /\b(less|reduce|lower|cut|dr(y|ier)|too (much|loud|bright|wet|roomy))\b/.test(text)
  const up = /\b(more|add|increase|bigger|louder|wider|thicker|brighter|crisper|up)\b/.test(text)
  if (/\bdr(y|ier)\b/.test(text)) return { kind: 'sound', what: 'reverb', up: false }
  if (up || down) { const sound = SOUNDS.find(([, pattern]) => pattern.test(text)); if (sound) return { kind: 'sound', what: sound[0], up: !down, off: off || undefined } }
  const asks = /\b(fix|clean|edit|improve|polish|help|sort|tidy|soften|cut|remove|reduce|less|correct|line up|align)\b/.test(text)
  if (!asks) return undefined
  if (/\b(timing|time|late|early|sync|behind|ahead|off ?beat|line up|align)\b/.test(text)) return { kind: 'fix', fix: 'timing' }
  if (/\b(noise|noisy|hiss|background|room|bleed|hum)\b/.test(text)) return { kind: 'fix', fix: 'noise' }
  if (/\b(s sounds?|esses|sibilan\w+|harsh\w*|de-?ess)\b/.test(text)) return { kind: 'fix', fix: 'harsh' }
  if (/\b(pitch|tune|notes?)\b/.test(text)) return { kind: 'fix', fix: 'tune' }
  if (/\b(vocals?|voice|singing|take|recording|it|that|this)\b|\bclean ?up\b/.test(text)) return { kind: 'fix', fix: 'all' }
  return undefined
}

/** The effect change for "less reverb", "more grit" and so on. */
export function soundChange(chain: VocalChain, ask: Extract<VocalAsk, { kind: 'sound' }>): Partial<VocalChain> {
  const move = (value: number, by: number) => (ask.off ? 0 : Math.round(Math.max(0, Math.min(1, value + (ask.up ? by : -by))) * 100) / 100)
  switch (ask.what) {
    case 'reverb': return { reverbMix: move(chain.reverbMix, 0.12) }
    case 'echo': return { delayMix: move(chain.delayMix, 0.1), delayFeedback: ask.up ? Math.max(chain.delayFeedback, 0.3) : chain.delayFeedback }
    case 'grit': return { drive: move(chain.drive, 0.15), driveMix: ask.up ? Math.max(chain.driveMix, 0.3) : chain.driveMix }
    case 'width': return { doubler: move(chain.doubler, 0.2), chorus: move(chain.chorus, 0.1) }
    case 'bright': return { high: Math.max(-8, Math.min(8, chain.high + (ask.up ? 2 : -2))) }
    case 'level': return {}
  }
}
