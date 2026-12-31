import { fft } from '../analysis/vocalMatch'
import { scoreLine, type LineWindow } from '../bestLines'
import { denoise } from '../denoise'
import { hearVoice, STEP, type Heard } from '../vocalCheck'
import type { VoiceNote } from '../voiceNotes'
import { ALIGN_STEP, soundPrints, warped, warpMap, type Prints, type WarpPoint } from './align'
import { sharpenPitch } from './overtones'
import { stretchVoice } from './wsola'

/**
 * "Finish my vocal": takes the lines picked from your takes and makes them one performance, using the
 * song's own singer as the guide. Noise out, takes evened to one tone, timing lined up, notes nudged to
 * the melody, loudness following the original. It's still your voice: nothing is generated, and your
 * takes are never touched. Pure: samples in, samples out.
 */

export type FinishAmount = 'light' | 'medium' | 'tight' | 'singer'

export const FINISH: Record<FinishAmount, { label: string; about: string; timing: number; pitch: number; /** Semitones: further off than this was sung on purpose. */ limit: number; level: number }> = {
  light: { label: 'Light', about: 'A touch-up. Sounds like a really good take.', timing: 0.5, pitch: 0.45, limit: 1.2, level: 0.45 },
  medium: { label: 'Medium', about: 'Clearly tighter, still natural.', timing: 0.85, pitch: 0.75, limit: 1.6, level: 0.75 },
  tight: { label: 'Tight', about: 'As close to the original as it gets.', timing: 1, pitch: 0.95, limit: 2.4, level: 0.95 },
  singer: { label: 'Like the AI singer', about: 'Your pitch and timing follow the AI singer note for note, breaths and room sound between lines go quiet, S sounds get softer, and a tight double sits under you.', timing: 1, pitch: 1, limit: 3, level: 1 },
}

/** A stretch of one take, placed in the song. */
export interface Piece { takeId: string; samples: Float32Array; start: number; offset: number; length: number; fadeIn?: number; fadeOut?: number }

export interface FinishInput {
  pieces: readonly Piece[]
  sampleRate: number
  duration: number
  amount: FinishAmount
  /** The original singer, from the start of the song. */
  guide?: Float32Array
  guideRate?: number
  notes?: readonly VoiceNote[]
  windows?: readonly LineWindow[]
}

export interface FinishReport {
  /** Average distance from the original singer's timing, in ms. */
  timing?: { before: number; after: number }
  /** How much of the singing is on the melody, 0-1. */
  pitch?: { before: number; after: number }
  /** Widest loudness correction, in dB. */
  level: number
  cleaned: boolean
  /** Takes whose tone was matched to the main one. */
  matched: number
  /** Lines that sounded better left alone, by index. */
  kept: number[]
  /** Seconds between lines turned down because the AI singer was silent there (breaths, room, headphones). */
  quieted?: number
}

const rms = (db: number) => 10 ** (db / 20)

/** How a take sounds: loudness in 8 bands while someone's singing, in dB. */
const EDGES = [0, 180, 350, 700, 1400, 2800, 5000, 8500, 24000]
function colour(samples: Float32Array, sampleRate: number): Float64Array | undefined {
  const SIZE = 2048
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE)
  const sums = new Float64Array(8)
  const loud: { sum: number; at: number }[] = []
  for (let at = 0; at + SIZE < samples.length; at += SIZE * 2) { let sum = 0; for (let i = 0; i < SIZE; i += 4) sum += samples[at + i] ** 2; loud.push({ sum, at }) }
  loud.sort((a, b) => b.sum - a.sum)
  const used = loud.slice(0, Math.min(200, Math.floor(loud.length * 0.4))).filter(({ sum }) => sum > 1e-5)
  if (used.length < 8) return undefined
  for (const { at } of used) {
    for (let i = 0; i < SIZE; i++) { re[i] = samples[at + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE)); im[i] = 0 }
    fft(re, im)
    for (let b = 0; b < 8; b++) for (let k = Math.ceil((EDGES[b] * SIZE) / sampleRate); k < Math.min(SIZE / 2, (EDGES[b + 1] * SIZE) / sampleRate); k++) sums[b] += re[k] ** 2 + im[k] ** 2
  }
  return sums.map((sum) => 10 * Math.log10(sum / used.length + 1e-9))
}

/** Turns each band up or down, gliding between them. */
function recolour(samples: Float32Array, sampleRate: number, gains: ArrayLike<number>): Float32Array {
  const SIZE = 1024, HOP = SIZE / 4
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE)
  const out = new Float32Array(samples.length)
  const window = Float64Array.from({ length: SIZE }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / SIZE))
  const centres = Array.from({ length: 8 }, (_, b) => (b ? Math.log2(Math.sqrt(EDGES[b] * EDGES[b + 1])) : Math.log2(110)))
  const curve = Float64Array.from({ length: SIZE / 2 + 1 }, (_, k) => {
    const at = Math.log2(Math.max(40, (k * sampleRate) / SIZE))
    const b = centres.findIndex((centre) => centre > at)
    const db = b === -1 ? gains[7] : b === 0 ? gains[0] : gains[b - 1] + ((gains[b] - gains[b - 1]) * (at - centres[b - 1])) / (centres[b] - centres[b - 1])
    return rms(db)
  })
  for (let at = -SIZE + HOP; at < samples.length; at += HOP) {
    for (let i = 0; i < SIZE; i++) { re[i] = (samples[at + i] ?? 0) * window[i]; im[i] = 0 }
    fft(re, im)
    for (let k = 0; k < SIZE; k++) { const g = curve[k <= SIZE / 2 ? k : SIZE - k]; re[k] *= g; im[k] *= -g }
    fft(re, im)
    // Four overlapping sine-squared windows add up to 2.
    for (let i = Math.max(0, -at); i < SIZE && at + i < out.length; i++) out[at + i] += (re[i] / SIZE / 2) * window[i]
  }
  return out
}

/** Lays the pieces into one recording, with their fades. */
function layDown(pieces: readonly Piece[], sampleRate: number, length: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(length)
  for (const piece of pieces) {
    const to = Math.round(piece.start * sampleRate)
    const from = Math.round(piece.offset * sampleRate)
    const count = Math.min(Math.round(piece.length * sampleRate), piece.samples.length - from, length - to)
    const fadeIn = Math.max(1, Math.round(Math.max(0.004, piece.fadeIn ?? 0) * sampleRate))
    const fadeOut = Math.max(1, Math.round(Math.max(0.004, piece.fadeOut ?? 0) * sampleRate))
    for (let i = Math.max(0, -to); i < count; i++) out[to + i] += piece.samples[from + i] * Math.min(1, i / fadeIn, (count - i) / fadeOut)
  }
  return out
}

/**
 * How far to move the pitch at each moment (in semitones, every STEP seconds) to bring each sung note
 * to the melody's. Slides and vibrato stay, and so do whole notes that miss on purpose.
 */
export function melodyCurve(midi: Float32Array, notes: readonly VoiceNote[], strength: number, limit: number): { curve: Float32Array; judged: number } {
  const curve = new Float32Array(midi.length)
  const index = (seconds: number) => Math.round(seconds / STEP)
  const reach = Math.round(0.12 / STEP)
  let judged = 0
  for (const [from, to, note] of notes) {
    const a = Math.max(0, index(from)), b = Math.min(midi.length, index(to))
    // The melody in whichever octave you're singing it. The trackers can slip an octave, so each moment finds its own.
    const off = midi.slice(a, b).map((sung) => { const gap = note - sung; return gap - 12 * Math.round(gap / 12) })
    const sung = [...off].filter((gap) => !Number.isNaN(gap))
    if (sung.length * STEP < 0.06) continue
    const middle = median(sung)
    if (Math.abs(middle) > limit) continue
    for (let i = 0; i < off.length; i++) {
      const near = [...off.subarray(Math.max(0, i - reach), i + reach + 1)].filter((gap) => Math.abs(gap - middle) < 1.5)
      // A slide into the note is part of the singing, so it only moves as far as the note itself was off.
      const steady = near.length > 2 ? median(near) : middle
      curve[a + i] = strength * Math.max(-limit, Math.min(limit, steady))
      if (!Number.isNaN(off[i])) judged++
    }
  }
  // Glide between corrections, so notes run into each other the way they were sung.
  const smooth = curve.map((_, i) => ((curve[i - 2] ?? 0) + 2 * (curve[i - 1] ?? 0) + 3 * curve[i] + 2 * (curve[i + 1] ?? 0) + (curve[i + 2] ?? 0)) / 9)
  return { curve: smooth, judged }
}

/** The pitch change to make at a moment, as a speed. */
export const speedAt = (curve: Float32Array) => (seconds: number) => {
  const place = Math.max(0, Math.min(curve.length - 1, seconds / STEP - 0.5))
  const low = Math.floor(place), high = Math.min(curve.length - 1, low + 1)
  return 2 ** ((curve[low] + (curve[high] - curve[low]) * (place - low)) / 12)
}

/** The loudness of a line while it's being sung, in dB. */
function lineLevel(prints: Prints, line: LineWindow): number | undefined {
  const levels = [...prints.level.subarray(Math.max(0, Math.round(line.from / ALIGN_STEP)), Math.round(line.to / ALIGN_STEP))].sort((a, b) => b - a)
  const loud = levels.slice(0, Math.ceil(levels.length * 0.6)).filter((level) => level > -58)
  return loud.length < 5 ? undefined : loud.reduce((sum, level) => sum + level, 0) / loud.length
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]

/** Evens the lines out so they rise and fall the way the original does, and turns down the room between them. */
function evenOut(samples: Float32Array, sampleRate: number, windows: readonly LineWindow[], guide: Prints | undefined, strength: number): { samples: Float32Array; most: number } {
  const mine = soundPrints(samples, sampleRate)
  const levels = windows.map((line) => ({ line, mine: lineLevel(mine, line), theirs: guide && lineLevel(guide, line) })).filter((entry) => entry.mine !== undefined)
  if (levels.length < 2) return { samples, most: 0 }
  const usual = median(levels.map((entry) => entry.mine!))
  const heard = levels.filter((entry) => entry.theirs !== undefined).map((entry) => entry.theirs!)
  const theirUsual = heard.length ? median(heard) : 0
  const points: { at: number; db: number }[] = []
  let most = 0
  for (const { line, mine: level, theirs } of levels) {
    const shape = theirs === undefined ? 0 : Math.max(-6, Math.min(6, theirs - theirUsual))
    const db = strength * Math.max(-9, Math.min(9, usual + shape - level!))
    most = Math.max(most, Math.abs(db))
    points.push({ at: line.from - 0.12, db }, { at: line.to + 0.12, db })
  }
  const out = new Float32Array(samples.length)
  // Between lines, anything well below the voice is room, not singing.
  const top = median(levels.map((entry) => entry.mine!))
  let gate = 0
  let p = 0
  const hop = Math.round(ALIGN_STEP * sampleRate)
  let last = rms(points[0].db)
  for (let f = 0; f * hop < samples.length; f++) {
    const at = f * ALIGN_STEP
    while (p < points.length && points[p].at <= at) p++
    const a = points[p - 1], b = points[p]
    const db = !a ? b.db : !b ? a.db : a.db + ((b.db - a.db) * (at - a.at)) / Math.max(1e-6, b.at - a.at)
    const between = p % 2 === 0 && (!a || at - a.at > 0.35) && (!b || b.at - at > 0.35)
    const wanted = between && (mine.level[f] ?? -90) < top - 24 ? -14 * strength : 0
    gate += (wanted - gate) * 0.15
    const gain = rms(db + gate)
    for (let i = 0; i < hop && f * hop + i < samples.length; i++) out[f * hop + i] = samples[f * hop + i] * (last + ((gain - last) * i) / hop)
    last = gain
  }
  return { samples: out, most }
}

/**
 * Fills in pitch correction where the melody notes don't reach, from the AI singer's own pitch at each
 * moment: in your octave, never further than `limit` semitones. Changes `curve` in place and returns how
 * many moments it filled.
 */
export function followSinger(curve: Float32Array, sung: Float32Array, singer: Float32Array, strength: number, limit: number): number {
  const add = new Float32Array(curve.length)
  let filled = 0
  for (let i = 0; i < curve.length; i++) {
    if (curve[i] !== 0) continue
    const gaps: number[] = []
    for (let j = Math.max(0, i - 3); j <= Math.min(curve.length - 1, i + 3); j++) {
      const mine = sung[j], theirs = singer[j]
      if (mine === undefined || theirs === undefined || Number.isNaN(mine) || Number.isNaN(theirs)) continue
      const gap = theirs - mine
      gaps.push(gap - 12 * Math.round(gap / 12))
    }
    if (gaps.length < 3) continue
    const middle = median(gaps)
    if (Math.abs(middle) > limit) continue
    add[i] = strength * middle
    filled++
  }
  for (let i = 0; i < curve.length; i++) {
    if (curve[i] !== 0) continue
    curve[i] = ((add[i - 2] ?? 0) + 2 * (add[i - 1] ?? 0) + 3 * add[i] + 2 * (add[i + 1] ?? 0) + (add[i + 2] ?? 0)) / 9
  }
  return filled
}

/**
 * Turns down what's between your lines (breaths, the room, headphone spill) wherever the AI singer is
 * silent and you're quiet too. Loud singing there is kept: you may have meant it. Returns the new samples
 * and how many seconds were turned down.
 */
export function quietBetween(voice: Float32Array, sampleRate: number, mine: Float32Array, singer: Float32Array, cut = -18): { samples: Float32Array<ArrayBuffer>; seconds: number } {
  const frames = Math.min(mine.length, singer.length)
  const top = (levels: Float32Array) => [...levels.subarray(0, frames)].sort((a, b) => a - b)[Math.floor(frames * 0.95)] ?? 0
  const myTop = top(mine), theirTop = top(singer)
  const quiet = new Uint8Array(frames)
  for (let f = 0; f < frames; f++) quiet[f] = singer[f] < theirTop * 0.03 && mine[f] < myTop * 0.1 ? 1 : 0
  // Only stretches of at least 0.16 s, and not their edges, so the ends of words aren't clipped.
  const down = new Uint8Array(frames)
  let seconds = 0
  for (let f = 0; f < frames;) {
    if (!quiet[f]) { f++; continue }
    let end = f
    while (end < frames && quiet[end]) end++
    if (end - f >= 8) { down.fill(1, f + 1, end - 1); seconds += (end - f - 2) * STEP }
    f = end
  }
  const out = new Float32Array(voice.length)
  const low = 10 ** (cut / 20)
  const ease = 1 - Math.exp(-1 / (0.01 * sampleRate))
  const size = STEP * sampleRate
  let gain = 1
  for (let i = 0; i < voice.length; i++) {
    const want = down[Math.floor(i / size)] ? low : 1
    gain += (want - gain) * ease
    out[i] = voice[i] * gain
  }
  return { samples: out, seconds }
}

/** Runs the whole finish. `onStage` says what's happening and gives the page a moment to draw. */
export async function finishVocal(input: FinishInput, onStage: (text: string) => Promise<void> = async () => undefined): Promise<{ samples: Float32Array<ArrayBuffer>; report: FinishReport }> {
  const { sampleRate, amount, notes = [], windows = [] } = input
  const style = FINISH[amount]
  const length = Math.round(input.duration * sampleRate)
  const report: FinishReport = { level: 0, cleaned: false, matched: 0, kept: [] }

  await onStage('Cleaning up the noise…')
  const takes = new Map<string, Float32Array>()
  for (const piece of input.pieces) {
    if (takes.has(piece.takeId)) continue
    const sizes: number[] = []
    for (let at = 0; at + 960 < piece.samples.length; at += 960) { let sum = 0; for (let i = 0; i < 960; i += 4) sum += piece.samples[at + i] ** 2; if (sum > 1e-9) sizes.push(sum) }
    sizes.sort((a, b) => a - b)
    const clear = 10 * Math.log10((sizes[Math.floor(sizes.length * 0.95)] ?? 1) / (sizes[Math.floor(sizes.length * 0.08)] ?? 1))
    const noisy = sizes.length > 60 && clear < 42
    if (noisy) report.cleaned = true
    takes.set(piece.takeId, noisy ? denoise(piece.samples, sampleRate) : piece.samples)
  }

  // The take that sings the most sets the tone for the others.
  const share = new Map<string, number>()
  for (const piece of input.pieces) share.set(piece.takeId, (share.get(piece.takeId) ?? 0) + piece.length)
  const main = [...share].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (share.size > 1 && main) {
    await onStage('Making your takes sound like one…')
    const target = colour(takes.get(main)!, sampleRate)
    for (const [id, samples] of takes) {
      const own = id === main ? undefined : colour(samples, sampleRate)
      if (!own || !target) continue
      // Loudness is evened later, line by line; this is only the balance between lows and highs.
      const gap = target.map((level, b) => level - own[b])
      const middle = median([...gap])
      const gains = gap.map((db) => Math.max(-6, Math.min(6, (db - middle) * 0.8)))
      const loud = Math.max(-12, Math.min(12, middle))
      if (Math.max(...gains.map(Math.abs)) < 1 && Math.abs(loud) < 1) continue
      takes.set(id, recolour(samples, sampleRate, gains.map((db) => db + loud)))
      report.matched++
    }
  }
  const raw = layDown(input.pieces.map((piece) => ({ ...piece, samples: takes.get(piece.takeId)! })), sampleRate, length)
  let voice = raw
  let points: WarpPoint[] = [{ at: 0, from: 0 }]

  let guide: Prints | undefined
  if (input.guide && windows.length) {
    await onStage('Lining up your timing…')
    guide = soundPrints(input.guide, input.guideRate ?? sampleRate)
    const map = warpMap(guide, soundPrints(raw, sampleRate), windows, input.duration, style.timing)
    if (map.lined) {
      points = map.points
      report.timing = { before: map.before * 1000, after: map.before * 1000 }
    }
  }
  let before: Heard | undefined
  let ratio: ((seconds: number) => number) | undefined
  const singer = amount === 'singer' && input.guide ? hearVoice(input.guide, input.guideRate ?? sampleRate) : undefined
  if (notes.length || singer) {
    await onStage(singer ? 'Tuning to the AI singer…' : 'Tuning to the melody…')
    before = hearVoice(raw, sampleRate)
    const sung = sharpenPitch(raw, sampleRate, before.midi, STEP)
    // Read your pitch where the new timing will put it, so each note meets its own note.
    const moved = sung.map((_, i) => sung[Math.round(warped(points, i * STEP) / STEP)] ?? NaN)
    const { curve, judged } = notes.length ? melodyCurve(moved, notes, style.pitch, style.limit) : { curve: new Float32Array(moved.length), judged: 0 }
    // Like the AI singer: where the notes don't reach, follow the singer's own pitch.
    const filled = singer ? followSinger(curve, moved, singer.midi, style.pitch, style.limit) : 0
    if (judged || filled) ratio = speedAt(curve)
  }
  // Timing and pitch in one pass over the real recording, so it's only cut up once.
  if (points.length > 1 || ratio) voice = stretchVoice(raw, sampleRate, points, length, ratio)
  if (windows.length) {
    await onStage('Evening out the loudness…')
    const even = evenOut(voice, sampleRate, windows, guide, style.level)
    voice = even.samples as Float32Array<ArrayBuffer>
    report.level = even.most
  }
  if (singer) {
    await onStage('Quieting breaths between lines…')
    const quiet = quietBetween(voice, sampleRate, hearVoice(voice, sampleRate).level, singer.level)
    voice = quiet.samples
    if (quiet.seconds >= 0.5) report.quieted = quiet.seconds
  }

  if (windows.length && notes.length) {
    // Checked with the same ears that score takes: a line that came out worse stays as you sang it.
    await onStage('Checking every line…')
    const heard: [Heard, Heard] = [before ?? hearVoice(raw, sampleRate), hearVoice(voice, sampleRate)]
    const pass = { start: 0, take: { id: 'x', audioId: 'x', duration: input.duration, name: '', createdAt: 0 } }
    const out = voice.slice()
    const join = Math.round(0.03 * sampleRate)
    const onNote: [number, number][] = []
    for (const [index, line] of windows.entries()) {
      const [was, now] = heard.map((ears) => scoreLine(ears, pass, line, notes))
      const worse = was.sung >= 0.35 && now.points < was.points - 4
      if (was.inTune !== undefined && now.inTune !== undefined) onNote.push([was.inTune, worse ? was.inTune : now.inTune])
      if (!worse) continue
      report.kept.push(index)
      const from = Math.max(0, Math.round(line.start * sampleRate)), to = Math.min(length, Math.round(line.end * sampleRate))
      for (let i = from; i < to; i++) { const w = Math.min(1, (i - from) / join, (to - i) / join); out[i] = voice[i] * (1 - w) + raw[i] * w }
    }
    voice = out
    const mean = (which: 0 | 1) => onNote.reduce((sum, pair) => sum + pair[which], 0) / onNote.length
    if (onNote.length) report.pitch = { before: mean(0), after: mean(1) }
  }
  // Measured on the finished recording, not assumed.
  if (guide && report.timing) report.timing.after = Math.min(report.timing.before, warpMap(guide, soundPrints(voice, sampleRate), windows, input.duration, 1).before * 1000)
  let peak = 0
  for (const value of voice) peak = Math.max(peak, Math.abs(value))
  if (peak > 0.97) for (let i = 0; i < voice.length; i++) voice[i] *= 0.97 / peak
  return { samples: voice, report }
}

/** What the finish did, in plain words. */
export function describeFinish(report: FinishReport, lines: readonly string[] = []): string[] {
  const said: string[] = []
  const { timing, pitch } = report
  if (timing) said.push(timing.before < 25 ? 'Timing: already tight, so I barely touched it.' : `Timing: from about ${Math.round(timing.before)} ms off the original singer to ${Math.round(timing.after)} ms.`)
  if (pitch) said.push(pitch.after - pitch.before < 0.02 ? `Pitch: about ${Math.round(pitch.before * 100)}% on the melody already, so I left most of it.` : `Pitch: from about ${Math.round(pitch.before * 100)}% on the melody to ${Math.round(pitch.after * 100)}%.`)
  if (report.level >= 1) said.push(`Loudness: evened out, by up to ${Math.round(report.level)} dB on a line.`)
  if (report.cleaned) said.push('Noise: taken out.')
  if (report.quieted) said.push(`Between lines: ${Math.round(report.quieted)} s of breaths and room sound turned down where the AI singer is silent.`)
  if (report.matched) said.push(`Takes: ${report.matched === 1 ? 'one was' : `${report.matched} were`} matched to your main one, so they sound like one performance.`)
  if (report.kept.length) said.push(report.kept.length === 1 && lines[report.kept[0]] ? `“${lines[report.kept[0]]}” sounded better as you sang it, so I left it.` : `${report.kept.length} lines sounded better as you sang them, so I left those.`)
  return said
}
