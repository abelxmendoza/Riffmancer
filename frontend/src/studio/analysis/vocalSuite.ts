import type { VocalChain } from '../presets'
import { sanitizeChain } from '../vocalSound'
import { analyzeLineFx, splitPhrases } from './lineFx'
import { analyzeVoice } from './voice'
import { envelope, fft, type AudioInput, type Confidence } from './vocalMatch'

/**
 * Vocal Suite: the ten singer-facing tools built on the chop/line-FX work, plus the
 * rehearsal timing/delivery coach and backup-vocal keep plan.
 *
 * Everything here is pure samples-in/estimates-out (no Tone, no network): Vocal DNA,
 * sing-it-like-them coaching, range translation, harmony + ad-lib maps, breath plan,
 * preset packs, live-garage gate logic, take direction, voice-health load, rehearsal
 * timing, and lead/backup classification. Readings carry confidence and are labeled
 * estimates in the UI; nothing copies source audio or words into a preset pack.
 * Backup "keep" regions are exact slices of the person's own uploaded stem — from a
 * single mixed stem they cannot be perfectly isolated from the lead, and the plan
 * says so; with a separate backup stem they are exact.
 */

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const percentile = (values: number[], p: number) => {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  return s[clamp(Math.round((p / 100) * (s.length - 1)), 0, s.length - 1)]
}
export const median = (values: number[]) => percentile(values, 50)
export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440)
export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export const midiName = (midi: number) => `${NOTE_NAMES[((Math.round(midi) % 12) + 12) % 12]}${Math.floor(Math.round(midi) / 12) - 1}`

export function monoOf(input: AudioInput): Float32Array {
  const length = Math.min(...input.channels.map((c) => c.length))
  const mono = new Float32Array(length)
  for (const channel of input.channels) for (let i = 0; i < length; i++) mono[i] += channel[i] / input.channels.length
  return mono
}

// ---------- pitch / onset frames ----------

export interface PitchFrame {
  at: number
  /** Fundamental estimate in Hz, 0 when unpitched/quiet. */
  hz: number
  midi: number
  levelDb: number
  /** Spectral centroid in Hz: whispers and bright sounds sit high. */
  centroid: number
  /** Autocorrelation clarity 0–1. */
  clarity: number
}

function framePitch(frame: Float32Array, sampleRate: number): { hz: number; clarity: number } {
  const minLag = Math.floor(sampleRate / 800)
  const maxLag = Math.min(frame.length - 1, Math.floor(sampleRate / 65))
  let energy = 0
  for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i]
  if (energy <= 0) return { hz: 0, clarity: 0 }
  let best = 0
  let bestLag = 0
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0
    for (let i = 0; i + lag < frame.length; i++) sum += frame[i] * frame[i + lag]
    const score = sum / energy
    if (score > best) { best = score; bestLag = lag }
  }
  return best > 0.45 && bestLag ? { hz: sampleRate / bestLag, clarity: best } : { hz: 0, clarity: best }
}

/** Pitch/level/brightness every 25 ms over up to 3 minutes. Estimate, octave errors possible. */
export function pitchTrack(input: AudioInput): PitchFrame[] {
  const mono = monoOf(input)
  const sr = input.sampleRate
  const hop = Math.round(sr * 0.025)
  const win = Math.round(sr * 0.05)
  const frames: PitchFrame[] = []
  const step = Math.max(1, Math.round(sr / 11025))
  const size = 2048
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const limit = Math.min(mono.length, sr * 180)
  for (let start = 0; start + win <= limit; start += hop) {
    let sum = 0
    for (let i = start; i < start + win; i++) sum += mono[i] * mono[i]
    const levelDb = 10 * Math.log10(Math.max(sum / win, 1e-12))
    const down = new Float32Array(Math.floor(win / step))
    for (let i = 0; i < down.length; i++) down[i] = mono[start + i * step]
    const { hz, clarity } = levelDb > -55 ? framePitch(down, sr / step) : { hz: 0, clarity: 0 }
    let centroid = 0
    if (levelDb > -55) {
      for (let i = 0; i < size; i++) {
        const idx = start + Math.floor((i / size) * win)
        re[i] = (mono[idx] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)))
        im[i] = 0
      }
      fft(re, im)
      let num = 0
      let den = 0
      for (let k = 1; k < size / 2; k++) {
        const power = re[k] * re[k] + im[k] * im[k]
        num += (k * sr / size) * power
        den += power
      }
      centroid = den ? num / den : 0
    }
    frames.push({ at: start / sr, hz, midi: hz ? hzToMidi(hz) : 0, levelDb, centroid, clarity })
  }
  return frames
}

export interface Onset { at: number; levelDb: number; riseDb: number }

/** Syllable-ish attacks from the 10 ms envelope: fast rises out of a dip. */
export function syllableOnsets(input: AudioInput): Onset[] {
  const env = envelope(monoOf(input), input.sampleRate)
  if (!env.length) return []
  const loud = percentile(env, 95)
  const floor = loud - 32
  const onsets: Onset[] = []
  if (env[0] > floor) onsets.push({ at: 0, levelDb: env[0], riseDb: 12 })
  for (let i = 2; i < env.length - 2; i++) {
    const rise = env[i] - Math.min(env[i - 1], env[i - 2])
    if (env[i] > floor && rise > 5 && env[i] >= env[i + 1] - 1) {
      const at = i * 0.01
      if (!onsets.length || at - onsets[onsets.length - 1].at > 0.09) onsets.push({ at, levelDb: env[i], riseDb: rise })
      else if (rise > onsets[onsets.length - 1].riseDb) onsets[onsets.length - 1] = { at, levelDb: env[i], riseDb: rise }
    }
  }
  return onsets
}

const voiced = (frames: PitchFrame[]) => frames.filter((f) => f.hz > 0 && f.clarity > 0.5)

// ---------- 1. Vocal DNA ----------

export interface LineDna {
  line: number
  from: number
  to: number
  lowMidi: number
  highMidi: number
  medianMidi: number
  /** Plain production reading for the line (reverb/echo/chop/grit estimate). */
  production: string
  chopMs?: number
}

export interface VocalDna {
  seconds: number
  lowMidi: number
  highMidi: number
  rangeLabel: string
  /** Where the voice mostly lives (25th–75th percentile of sung pitch). */
  tessitura: { lowMidi: number; highMidi: number; label: string }
  medianMidi: number
  breaths: { at: number; gapSeconds: number }[]
  vibrato: { rateHz: number; depthCents: number; reading: string }
  rasp: number
  /** Median pitch drift across the song, cents per minute (signed). */
  driftCentsPerMinute: number
  lines: LineDna[]
  fingerprint: string
  confidence: Confidence
  summary: string
}

function vibratoOf(frames: PitchFrame[]): VocalDna['vibrato'] {
  const sung = voiced(frames)
  if (sung.length < 40) return { rateHz: 0, depthCents: 0, reading: 'not enough held notes to read vibrato' }
  // Detrend with a 0.4 s moving median, then count zero crossings of the residual.
  const cents = sung.map((f) => f.midi * 100)
  const residual = cents.map((c, i) => c - median(cents.slice(Math.max(0, i - 8), i + 9)))
  const held = residual.filter((_, i) => i === 0 || Math.abs(cents[i] - cents[i - 1]) < 60)
  const depth = percentile(held.map(Math.abs), 80)
  let crossings = 0
  for (let i = 1; i < held.length; i++) if ((held[i - 1] < 0) !== (held[i] < 0)) crossings++
  const seconds = Math.max(held.length * 0.025, 0.1)
  const rate = crossings / 2 / seconds
  const reading = depth < 12 ? 'mostly straight tone' : rate >= 4 && rate <= 7.5 ? `natural vibrato ~${rate.toFixed(1)} Hz, ±${Math.round(depth)} cents`
    : `pitch wobble ~${rate.toFixed(1)} Hz, ±${Math.round(depth)} cents`
  return { rateHz: Math.round(rate * 10) / 10, depthCents: Math.round(depth), reading }
}

export function vocalDna(input: AudioInput): VocalDna {
  const mono = monoOf(input)
  const seconds = mono.length / input.sampleRate
  const frames = pitchTrack(input)
  const sung = voiced(frames)
  const midis = sung.map((f) => f.midi)
  const low = percentile(midis, 2)
  const high = percentile(midis, 98)
  const tessLow = percentile(midis, 25)
  const tessHigh = percentile(midis, 75)
  const traits = analyzeVoice(input)

  const windows = splitPhrases(mono, input.sampleRate)
  const lineFx = windows.length ? analyzeLineFx(input, windows) : []
  const lines: LineDna[] = windows.map((w, i) => {
    const inLine = sung.filter((f) => f.at >= w.from && f.at <= w.to).map((f) => f.midi)
    return {
      line: i, from: w.from, to: w.to,
      lowMidi: Math.round(percentile(inLine, 5)), highMidi: Math.round(percentile(inLine, 95)),
      medianMidi: Math.round(median(inLine)),
      production: lineFx[i]?.match?.description ?? 'could not read production',
      chopMs: lineFx[i]?.match?.chop ? Math.round(lineFx[i].match!.chop!.spacingSeconds * 1000) : undefined,
    }
  })
  const breaths = windows.slice(1).map((w, i) => ({ at: w.from, gapSeconds: Math.round((w.from - windows[i].to) * 100) / 100 }))
    .filter((b) => b.gapSeconds > 0.15)

  // Drift: median pitch first vs last third, per minute.
  const third = Math.max(1, Math.floor(sung.length / 3))
  const drift = sung.length > 30 && seconds > 20
    ? Math.round(((median(midis.slice(-third)) - median(midis.slice(0, third))) * 100) / (seconds / 60))
    : 0

  const dna: Omit<VocalDna, 'fingerprint' | 'summary'> = {
    seconds: Math.round(seconds * 10) / 10,
    lowMidi: Math.round(low), highMidi: Math.round(high),
    rangeLabel: midis.length ? `${midiName(low)}–${midiName(high)}` : 'no clear pitch found',
    tessitura: { lowMidi: Math.round(tessLow), highMidi: Math.round(tessHigh), label: midis.length ? `${midiName(tessLow)}–${midiName(tessHigh)}` : '—' },
    medianMidi: Math.round(median(midis)),
    breaths, vibrato: vibratoOf(frames), rasp: traits.grit,
    driftCentsPerMinute: drift, lines,
    confidence: sung.length > 200 ? 'medium' : sung.length > 40 ? 'low' : 'low',
  }
  let hash = 0
  const seed = `${dna.lowMidi}|${dna.highMidi}|${dna.medianMidi}|${dna.rasp}|${lines.length}|${dna.vibrato.rateHz}`
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  const fingerprint = `DNA-${hash.toString(36).toUpperCase().padStart(6, '0')}`
  const summary = `Range ${dna.rangeLabel}, lives in ${dna.tessitura.label}, ${dna.vibrato.reading}, rasp ${Math.round(dna.rasp * 100)}%, ${lines.length} lines, ${breaths.length} breath gaps. Estimate — full mixes colour every reading.`
  return { ...dna, fingerprint, summary }
}

/** Shareable plain-text DNA card (no audio, no words). */
export function dnaCard(dna: VocalDna, title = 'Vocal DNA'): string {
  return [
    `🧬 ${title} · ${dna.fingerprint}`,
    `Range ${dna.rangeLabel} · tessitura ${dna.tessitura.label} · median ${midiName(dna.medianMidi)}`,
    `Vibrato: ${dna.vibrato.reading} · rasp ${Math.round(dna.rasp * 100)}% · drift ${dna.driftCentsPerMinute} cents/min`,
    `${dna.lines.length} lines · ${dna.breaths.length} breaths · confidence ${dna.confidence} (estimate)`,
    ...dna.lines.slice(0, 12).map((l) => `  L${l.line + 1} ${l.from.toFixed(1)}s ${midiName(l.lowMidi)}–${midiName(l.highMidi)} · ${l.production}${l.chopMs ? ` · chop ${l.chopMs}ms` : ''}`),
  ].join('\n')
}

// ---------- 2. Sing-it-like-them coach + rehearsal timing/delivery ----------

export interface CoachScore {
  overall: number
  pitch: number
  timing: number
  breath: number
  energy: number
  medianCentsOff: number
  onsetOffsetMs: number
  fixes: string[]
}

const scoreFrom = (error: number, full: number) => Math.round(clamp(100 - (error / full) * 100, 0, 100))

export function coachLine(reference: AudioInput, take: AudioInput): CoachScore {
  const ref = voiced(pitchTrack(reference))
  const mine = voiced(pitchTrack(take))
  const cents: number[] = []
  if (ref.length && mine.length) {
    for (let i = 0; i < 40; i++) {
      const r = ref[Math.floor((i / 40) * ref.length)]
      const m = mine[Math.floor((i / 40) * mine.length)]
      // Fold octave errors: compare pitch class distance when far apart.
      let diff = (m.midi - r.midi) * 100
      while (diff > 600) diff -= 1200
      while (diff < -600) diff += 1200
      cents.push(diff)
    }
  }
  const medianCents = Math.round(median(cents))
  const refOn = syllableOnsets(reference)
  const myOn = syllableOnsets(take)
  const offsetMs = refOn.length && myOn.length ? Math.round((myOn[0].at - refOn[0].at) * 1000) : 0
  const refGaps = splitPhrases(monoOf(reference), reference.sampleRate).length
  const myGaps = splitPhrases(monoOf(take), take.sampleRate).length
  const refEnergy = percentile(ref.map((f) => f.levelDb), 90)
  const myEnergy = percentile(mine.map((f) => f.levelDb), 90)
  const pitch = scoreFrom(Math.abs(medianCents), 120)
  const timing = scoreFrom(Math.abs(offsetMs), 220)
  const breath = scoreFrom(Math.abs(refGaps - myGaps), 3)
  const energy = scoreFrom(Math.abs(refEnergy - myEnergy), 12)
  const fixes: string[] = []
  if (Math.abs(medianCents) > 35) fixes.push(medianCents > 0 ? `You're ~${medianCents} cents sharp — relax into the note, don't push up to it.` : `You're ~${-medianCents} cents flat — lift the soft palate, think the note higher.`)
  if (Math.abs(offsetMs) > 60) fixes.push(offsetMs > 0 ? `You enter ${offsetMs} ms late — breathe on the count before, attack on the cue.` : `You enter ${-offsetMs} ms early — wait for the cue, let the beat land first.`)
  if (myGaps > refGaps) fixes.push(`You breathe ${myGaps - refGaps}× more than the reference — steal a quicker breath or carry the phrase.`)
  if (myEnergy < refEnergy - 4) fixes.push('Energy is under the reference — push from the chest on the stressed words.')
  if (!fixes.length) fixes.push('Close to the reference on pitch, timing, breath and energy. Record the full line like that.')
  return {
    overall: Math.round(pitch * 0.4 + timing * 0.3 + breath * 0.15 + energy * 0.15),
    pitch, timing, breath, energy, medianCentsOff: medianCents, onsetOffsetMs: offsetMs, fixes,
  }
}

export interface SyllableTiming {
  index: number
  word?: string
  referenceAt: number
  takeAt?: number
  /** Signed: positive = late, negative = early. */
  offsetMs?: number
  verdict: 'on-time' | 'early' | 'late' | 'missed'
}

export interface RehearsalPlan {
  bpm: number
  countInBeats: number
  clickTimes: number[]
  cueAt: number
  loopFrom: number
  loopTo: number
  /** Loop the line until median |offset| is under this. */
  onTimeMs: number
  syllables: SyllableTiming[]
  medianOffsetMs: number
  delivery: { diction: number; stress: number; attackMs: number; releaseMs: number; score: number; tips: string[] }
}

const syllablesOf = (word: string) => Math.max(1, (word.toLowerCase().match(/[aeiouyáéíóú]+/g) ?? []).length)

export function rehearsalTiming(reference: AudioInput, take: AudioInput | undefined, bpm: number, words = ''): RehearsalPlan {
  const refOn = syllableOnsets(reference)
  const myOn = take ? syllableOnsets(take) : []
  const wordList = words.trim().split(/\s+/).filter(Boolean)
  const wordOfSyllable: string[] = []
  for (const word of wordList) for (let i = 0; i < syllablesOf(word); i++) wordOfSyllable.push(word)
  const syllables: SyllableTiming[] = refOn.map((onset, index) => {
    const nearest = myOn.reduce<{ at: number; d: number } | undefined>((best, mine) => {
      const d = Math.abs(mine.at - onset.at)
      return !best || d < best.d ? { at: mine.at, d } : best
    }, undefined)
    const offsetMs = nearest && nearest.d < 0.45 ? Math.round((nearest.at - onset.at) * 1000) : undefined
    return {
      index, word: wordOfSyllable[index], referenceAt: onset.at,
      takeAt: offsetMs === undefined ? undefined : nearest!.at, offsetMs,
      verdict: offsetMs === undefined ? 'missed' : Math.abs(offsetMs) <= 45 ? 'on-time' : offsetMs < 0 ? 'early' : 'late',
    }
  })
  const offsets = syllables.map((s) => s.offsetMs).filter((v): v is number => v !== undefined)
  const beat = 60 / Math.max(bpm, 40)
  const firstAt = refOn[0]?.at ?? 0
  const lastAt = refOn[refOn.length - 1]?.at ?? firstAt + 2

  // Delivery: diction ~ onset sharpness + sibilance clarity, stress ~ level pattern match,
  // attack/release from envelope slopes of the take (or reference when no take yet).
  const subject = take ?? reference
  const env = envelope(monoOf(subject), subject.sampleRate)
  const subOn = syllableOnsets(subject)
  const diction = Math.round(clamp(median(subOn.map((o) => o.riseDb)) / 14, 0, 1) * 70 + analyzeVoice(subject).sibilance * 100)
  const refLevels = refOn.map((o) => o.levelDb)
  const myLevels = myOn.map((o) => o.levelDb)
  const stress = myLevels.length >= 3 && refLevels.length >= 3
    ? scoreFrom(median(refLevels.slice(0, myLevels.length).map((v, i) => Math.abs((v - median(refLevels)) - (myLevels[i] - median(myLevels))))), 8)
    : 50
  const attackMs = subOn.length ? Math.round(clamp(120 - median(subOn.map((o) => o.riseDb)) * 6, 15, 160)) : 0
  const releaseMs = (() => {
    if (!env.length) return 0
    const loud = percentile(env, 95)
    let peak = env.indexOf(Math.max(...env))
    let end = peak
    while (end < env.length && env[end] > loud - 18) end++
    return Math.round((end - peak) * 10)
  })()
  const tips: string[] = []
  const med = Math.round(median(offsets))
  if (offsets.length && med > 45) tips.push(`Consistently ${med} ms late — count in, breathe a beat early, sing on the click not after it.`)
  if (offsets.length && med < -45) tips.push(`Consistently ${-med} ms early — sit back on the beat; rushing reads as nervous.`)
  if (diction < 55) tips.push('Diction is soft — over-articulate consonants (t, k, m) in rehearsal, then relax 20%.')
  if (attackMs > 90) tips.push('Attacks are slow — start the note with the consonant, not a scoop up to it.')
  if (!tips.length) tips.push('Delivery is landing. Loop it at tempo until three takes in a row are on-time.')

  return {
    bpm, countInBeats: 4,
    clickTimes: [0, 1, 2, 3].map((i) => Math.round((firstAt - (4 - i) * beat) * 1000) / 1000),
    cueAt: firstAt, loopFrom: Math.max(0, firstAt - beat), loopTo: lastAt + beat * 2,
    onTimeMs: 45, syllables, medianOffsetMs: med,
    delivery: { diction: clamp(diction, 0, 100), stress, attackMs, releaseMs, score: Math.round((clamp(diction, 0, 100) + stress) / 2), tips },
  }
}

// ---------- 3. Range translator ----------

export interface RangeTranslation {
  shiftSemitones: number
  fromLabel: string
  toLabel: string
  /** Share of sung frames that land inside the singer's range after shifting. */
  singablePercent: number
  note: string
  /** Chain tweaks that help a shifted vocal keep its character (formant-ish EQ). */
  chainTweaks: Partial<VocalChain>
}

export function rangeTranslator(dna: VocalDna, singerLowMidi: number, singerHighMidi: number): RangeTranslation {
  let best = { shift: 0, inside: -1 }
  for (let shift = -12; shift <= 12; shift++) {
    const low = dna.lowMidi + shift
    const high = dna.highMidi + shift
    const tessLow = dna.tessitura.lowMidi + shift
    const tessHigh = dna.tessitura.highMidi + shift
    const inside = clamp((Math.min(high, singerHighMidi) - Math.max(low, singerLowMidi)) / Math.max(high - low, 1), 0, 1)
      + (tessLow >= singerLowMidi && tessHigh <= singerHighMidi ? 0.5 : 0)
      - Math.abs(shift) * 0.01
    if (inside > best.inside) best = { shift, inside }
  }
  const shift = best.shift
  const singable = Math.round(clamp((Math.min(dna.highMidi + shift, singerHighMidi) - Math.max(dna.lowMidi + shift, singerLowMidi)) / Math.max(dna.highMidi - dna.lowMidi, 1), 0, 1) * 100)
  return {
    shiftSemitones: shift,
    fromLabel: dna.rangeLabel,
    toLabel: `${midiName(dna.lowMidi + shift)}–${midiName(dna.highMidi + shift)}`,
    singablePercent: singable,
    note: shift === 0 ? 'Already in your range — sing it as written.'
      : `Move the song ${Math.abs(shift)} semitone${Math.abs(shift) === 1 ? '' : 's'} ${shift < 0 ? 'down' : 'up'}; effects move with it, ${singable}% of the range fits you.`,
    chainTweaks: shift < 0 ? { low: 1.5, high: -1, midFreq: 900 } : shift > 0 ? { low: -1, high: 1.5, midFreq: 1400 } : {},
  }
}

// ---------- 4 + 5 + backups. Harmony, ad-lib and part classification ----------

export type PartKind = 'lead' | 'backup' | 'harmony' | 'ad-lib' | 'whisper' | 'shout' | 'laugh' | 'chant'

export interface VocalPart {
  id: string
  kind: PartKind
  from: number
  to: number
  /** Interval above the lead in semitones, for harmony/backup stacks. */
  intervalSemitones?: number
  medianMidi: number
  levelDb: number
  confidence: Confidence
  reading: string
  /** Backup/harmony/ad-lib parts default to KEEP (exact AI part stays); lead defaults replace. */
  keep: boolean
  muted: boolean
  solo: boolean
  /** Level in the kept-backup mix, dB. */
  levelOffsetDb: number
  /** Record your own version of this part to replace it. */
  recordOwn: boolean
}

/** Spectral peaks per frame -> extra pitches beyond the lead fundamental. */
function extraPitches(input: AudioInput, frames: PitchFrame[]): { at: number; intervals: number[] }[] {
  const mono = monoOf(input)
  const sr = input.sampleRate
  const size = 4096
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const out: { at: number; intervals: number[] }[] = []
  for (const frame of frames) {
    if (!frame.hz || frame.levelDb < -45) continue
    const start = Math.floor(frame.at * sr)
    if (start + size > mono.length) continue
    for (let i = 0; i < size; i++) { re[i] = mono[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1))); im[i] = 0 }
    fft(re, im)
    const mag = (hz: number) => {
      const k = Math.round((hz * size) / sr)
      return k > 0 && k < size / 2 ? Math.hypot(re[k], im[k]) : 0
    }
    const leadMag = mag(frame.hz)
    if (!leadMag) continue
    const intervals: number[] = []
    for (const semis of [-12, -7, -5, -4, -3, 3, 4, 5, 7, 12]) {
      const hz = frame.hz * 2 ** (semis / 12)
      if (hz < 65 || hz > 1200) continue
      // A real second voice has its own 2nd harmonic; a lead harmonic does not explain it.
      if (mag(hz) > leadMag * 0.35 && mag(hz * 2) > leadMag * 0.12) intervals.push(semis)
    }
    if (intervals.length) out.push({ at: frame.at, intervals })
  }
  return out
}

const partId = (kind: string, from: number) => `${kind}-${Math.round(from * 10)}`

/**
 * Classifies the vocal into lead / backup / harmony / ad-lib parts. Lead = the loud,
 * central, continuous line; stacks at a steady interval = harmony/backup; short
 * off-line bursts = ad-libs, with whisper/shout/laugh/chant readings. Estimates:
 * one mixed stem cannot prove which voice is which, so every part is toggleable.
 */
export function classifyParts(input: AudioInput): VocalPart[] {
  const frames = pitchTrack(input)
  const sung = voiced(frames)
  if (!sung.length) return []
  const windows = splitPhrases(monoOf(input), input.sampleRate)
  const loud = percentile(sung.map((f) => f.levelDb), 90)
  const extras = extraPitches(input, frames)
  const parts: VocalPart[] = []

  for (const [i, w] of windows.entries()) {
    const inLine = frames.filter((f) => f.at >= w.from && f.at <= w.to)
    const pitched = inLine.filter((f) => f.hz > 0)
    const level = percentile(inLine.map((f) => f.levelDb), 80)
    const centroid = median(inLine.map((f) => f.centroid))
    const duration = w.to - w.from
    const onsets = syllableOnsets({ sampleRate: input.sampleRate, channels: [monoOf(input).subarray(Math.floor(w.from * input.sampleRate), Math.floor(w.to * input.sampleRate))] })
    const burstRate = duration > 0 ? onsets.length / duration : 0
    const pitchSpread = pitched.length ? percentile(pitched.map((f) => f.midi), 90) - percentile(pitched.map((f) => f.midi), 10) : 0
    let kind: PartKind = 'lead'
    let reading = 'main line — replace with your voice'
    if (pitched.length < inLine.length * 0.35 && centroid > 3200 && level < loud - 6) { kind = 'whisper'; reading = 'whispered layer — keep or re-record soft' }
    else if (level > loud - 3 && analyzeVoice({ sampleRate: input.sampleRate, channels: [monoOf(input).subarray(Math.floor(w.from * input.sampleRate), Math.floor(w.to * input.sampleRate))] }).grit > 0.55 && duration < 2.5) { kind = 'shout'; reading = 'shouted hit — keep for impact or record your own' }
    else if (duration < 1.6 && burstRate > 4) { kind = 'laugh'; reading = 'short repeated bursts — laugh/ad-lib texture' }
    else if (duration > 1.2 && pitchSpread < 1.5 && onsets.length >= 3) { kind = 'chant'; reading = 'repeated same-note chant — gang/backup feel' }
    else if (duration < 1.4 && level < loud - 8) { kind = 'ad-lib'; reading = 'short off-line ad-lib' }
    parts.push({
      id: partId(kind, w.from), kind, from: w.from, to: w.to,
      medianMidi: Math.round(median(pitched.map((f) => f.midi))), levelDb: Math.round(level),
      confidence: kind === 'lead' ? 'medium' : 'low', reading,
      keep: kind !== 'lead', muted: false, solo: false, levelOffsetDb: 0, recordOwn: kind === 'lead',
    })
    void i
  }

  // Harmony/backup stacks: steady extra intervals inside lead lines.
  const byInterval = new Map<number, number[]>()
  for (const extra of extras) for (const semis of extra.intervals) {
    const list = byInterval.get(semis) ?? []
    list.push(extra.at)
    byInterval.set(semis, list)
  }
  for (const [semis, times] of byInterval) {
    if (times.length < 8) continue
    const from = Math.min(...times)
    const to = Math.max(...times)
    const kind: PartKind = semis === 12 || semis === -12 || semis === 0 ? 'backup' : 'harmony'
    parts.push({
      id: partId(kind, from) + `-${semis}`, kind, from, to, intervalSemitones: semis,
      medianMidi: Math.round(median(sung.filter((f) => f.at >= from && f.at <= to).map((f) => f.midi)) + semis),
      levelDb: Math.round(loud - 8), confidence: 'low',
      reading: semis === 12 ? 'octave-up double — classic kept backup' : semis === -12 ? 'octave-down double — kept backup weight'
        : `${Math.abs(semis)} semitones ${semis > 0 ? 'above' : 'below'} the lead — harmony part to keep or sing`,
      keep: true, muted: false, solo: false, levelOffsetDb: 0, recordOwn: false,
    })
  }
  return parts.sort((a, b) => a.from - b.from)
}

export const togglePart = (parts: VocalPart[], id: string, changes: Partial<VocalPart>): VocalPart[] =>
  parts.map((p) => (p.id === id ? { ...p, ...changes } : p))

export interface BackupExportPlan {
  kept: VocalPart[]
  replaced: VocalPart[]
  /** Mix recipe in plain words. */
  recipe: string
  rightsNote: string
  isolationNote: string
}

export function backupExportPlan(parts: VocalPart[]): BackupExportPlan {
  const audible = parts.filter((p) => !p.muted && (!parts.some((q) => q.solo) || p.solo))
  const kept = audible.filter((p) => p.keep && p.kind !== 'lead')
  const replaced = parts.filter((p) => p.kind === 'lead' || p.recordOwn)
  return {
    kept, replaced,
    recipe: `Your lead + ${kept.length} kept AI backup part${kept.length === 1 ? '' : 's'} (${kept.map((p) => `${p.kind} ${p.from.toFixed(1)}s ${p.levelOffsetDb >= 0 ? '+' : ''}${p.levelOffsetDb}dB`).join(', ') || 'none'}) + instrumental.`,
    rightsNote: 'Kept parts are from your own AI song upload — keep them only where you hold the rights to the song.',
    isolationNote: 'From one mixed vocal stem, kept regions are exact slices of your upload but lead bleed can remain where voices overlap. A separate backup stem keeps them perfectly clean.',
  }
}

/**
 * Renders the kept-backup layer: exact audio from the uploaded stem inside kept
 * part regions (with level offsets, mute/solo honoured), silence elsewhere.
 * Lead regions are muted so your own lead sits on top.
 */
export function renderKeptBackups(input: AudioInput, parts: VocalPart[]): Float32Array {
  const mono = monoOf(input)
  const out = new Float32Array(mono.length)
  const plan = backupExportPlan(parts)
  const fade = Math.round(input.sampleRate * 0.01)
  for (const part of plan.kept) {
    const gain = 10 ** (part.levelOffsetDb / 20)
    const from = Math.floor(part.from * input.sampleRate)
    const to = Math.min(mono.length, Math.floor(part.to * input.sampleRate))
    for (let i = from; i < to; i++) {
      const edge = Math.min(1, (i - from) / fade, (to - i) / fade)
      out[i] += mono[i] * gain * Math.max(edge, 0)
    }
  }
  return out
}

// ---------- 6. Breath & stamina ----------

export interface BreathPlan {
  phrases: { from: number; to: number; seconds: number; load: 'easy' | 'medium' | 'hard'; breatheAt: number }[]
  longestPhraseSeconds: number
  staminaScore: number
  warmup: string[]
  tips: string[]
}

export function breathPlan(dna: VocalDna): BreathPlan {
  const phrases = dna.lines.map((line) => {
    const seconds = Math.round((line.to - line.from) * 10) / 10
    const high = line.highMidi >= dna.tessitura.highMidi + 3
    return {
      from: line.from, to: line.to, seconds,
      load: (seconds > 6 || (seconds > 4 && high) ? 'hard' : seconds > 3.5 ? 'medium' : 'easy') as 'easy' | 'medium' | 'hard',
      breatheAt: Math.max(0, Math.round((line.from - 0.4) * 10) / 10),
    }
  })
  const longest = Math.max(0, ...phrases.map((p) => p.seconds))
  const hard = phrases.filter((p) => p.load === 'hard').length
  return {
    phrases, longestPhraseSeconds: longest,
    staminaScore: Math.round(clamp(100 - longest * 6 - hard * 8, 5, 100)),
    warmup: [
      `Lip trills sliding ${midiName(dna.tessitura.lowMidi - 2)} → ${midiName(dna.tessitura.highMidi)} and back, 2 minutes.`,
      `Hum the chorus melody at half volume, then on "ma" with the chop rhythm if the song has one.`,
      `Sing the longest phrase (${longest.toFixed(1)}s) on one breath at 70% volume, three times, rest between.`,
      `Top-note check: ${midiName(dna.highMidi)} on "ng" then open to the lyric vowel, twice — no pushing.`,
    ],
    tips: [
      hard ? `${hard} hard phrase${hard === 1 ? '' : 's'} — mark a steal-breath mid-line in rehearsal so the take doesn't die at the end.` : 'No brutal phrases — spend the breath budget on expression.',
      'Breathe low and silent on the count before each line; a noisy breath reads as panic on mic.',
    ],
  }
}

// ---------- 7. Preset packs (settings only, never audio) ----------

export interface PresetPack {
  format: 'riffmancer-preset-pack'
  version: 1
  name: string
  createdFrom: string
  lines: { line: number; name: string; chain: VocalChain; chopMs?: number; production: string }[]
}

export function exportPresetPack(name: string, dna: VocalDna, chains: (VocalChain | undefined)[]): PresetPack {
  return {
    format: 'riffmancer-preset-pack', version: 1, name,
    createdFrom: `Vocal DNA ${dna.fingerprint} (settings estimated from a reference; no audio or words included)`,
    lines: dna.lines.map((line, i) => ({
      line: i, name: `${name} · line ${i + 1}`,
      chain: sanitizeChain(chains[i] ?? {}), chopMs: line.chopMs, production: line.production,
    })),
  }
}

export function importPresetPack(json: string): PresetPack {
  let parsed: unknown
  try { parsed = JSON.parse(json) } catch { throw new Error('That preset pack is not valid JSON.') }
  const pack = parsed as Partial<PresetPack>
  if (pack.format !== 'riffmancer-preset-pack' || !Array.isArray(pack.lines)) {
    throw new Error('Not a Riffmancer preset pack (missing format/lines).')
  }
  const raw = JSON.stringify(parsed)
  if (/data:audio|base64|"samples"|"audio"\s*:/i.test(raw)) throw new Error('Preset packs carry settings only — this one contains audio data and was rejected.')
  return {
    format: 'riffmancer-preset-pack', version: 1,
    name: String(pack.name ?? 'Imported pack').slice(0, 80),
    createdFrom: String(pack.createdFrom ?? 'imported'),
    lines: pack.lines.slice(0, 64).map((line, i) => ({
      line: i, name: String(line?.name ?? `Line ${i + 1}`).slice(0, 80),
      chain: sanitizeChain((line?.chain ?? {}) as Partial<VocalChain>),
      chopMs: typeof line?.chopMs === 'number' ? clamp(line.chopMs, 40, 600) : undefined,
      production: String(line?.production ?? '').slice(0, 160),
    })),
  }
}

// ---------- 8. Live garage mode (pure gate/latency logic; UI wires the mic) ----------

export interface LiveGateState { open: boolean; openedAt: number; hits: number }

export const liveGateStep = (state: LiveGateState, levelDb: number, atMs: number, thresholdDb = -38, chopMs = 0): LiveGateState => {
  const chopping = chopMs > 0 && state.open && Math.floor((atMs - state.openedAt) / chopMs) % 2 === 1
  if (!state.open && levelDb > thresholdDb) return { open: true, openedAt: atMs, hits: state.hits + 1 }
  if (state.open && levelDb < thresholdDb - 8) return { open: false, openedAt: state.openedAt, hits: state.hits }
  return chopping ? { ...state } : state
}

export const chopGateGain = (state: LiveGateState, atMs: number, chopMs: number): number => {
  if (!state.open) return 0
  if (!chopMs) return 1
  return Math.floor((atMs - state.openedAt) / chopMs) % 2 === 0 ? 1 : 0.08
}

export const latencyReading = (baseLatency: number, outputLatency: number, sampleRate: number) => {
  const ms = Math.round(((baseLatency || 128 / sampleRate) + (outputLatency || 0)) * 1000)
  return { ms, reading: ms <= 15 ? 'tight — garage-ready' : ms <= 30 ? 'playable, slight slap feel' : 'laggy — use wired headphones and a smaller buffer' }
}

// ---------- 9. Take director (syllable-level comp) ----------

export interface SyllableTake { take: string; at: number; pitchScore: number; timingScore: number; energyScore: number; dictionScore: number }
export interface CompPick { syllable: number; take: string; at: number; why: string; score: number }

export function takeDirector(candidates: SyllableTake[][]): CompPick[] {
  return candidates.map((options, syllable) => {
    const scored = options.map((o) => ({ ...o, score: Math.round(o.pitchScore * 0.35 + o.timingScore * 0.3 + o.energyScore * 0.15 + o.dictionScore * 0.2) }))
      .sort((a, b) => b.score - a.score)
    const best = scored[0]
    if (!best) return { syllable, take: '', at: 0, why: 'no take covers this syllable — record it', score: 0 }
    const strengths = [
      [best.pitchScore, 'pitch'], [best.timingScore, 'timing'], [best.energyScore, 'energy'], [best.dictionScore, 'diction'],
    ] as [number, string][]
    strengths.sort((a, b) => b[0] - a[0])
    return {
      syllable, take: best.take, at: best.at, score: best.score,
      why: `best ${strengths[0][1]} (${strengths[0][0]})${scored[1] ? `, beats ${scored[1].take} by ${best.score - scored[1].score}` : ''}`,
    }
  })
}

/** Scores every take's syllables against the reference, ready for takeDirector. */
export function scoreTakeSyllables(reference: AudioInput, takes: { name: string; audio: AudioInput }[]): SyllableTake[][] {
  const refOn = syllableOnsets(reference)
  const perTake = takes.map((take) => {
    const onsets = syllableOnsets(take.audio)
    const coach = coachLine(reference, take.audio)
    return refOn.map((ref, i) => {
      const mine = onsets.reduce<{ at: number; riseDb: number } | undefined>((best, o) =>
        !best || Math.abs(o.at - ref.at) < Math.abs(best.at - ref.at) ? o : best, undefined)
      const offset = mine ? Math.abs(mine.at - ref.at) * 1000 : 999
      return {
        take: take.name, at: mine?.at ?? ref.at,
        pitchScore: coach.pitch, timingScore: scoreFrom(offset, 220),
        energyScore: coach.energy, dictionScore: Math.round(clamp((mine?.riseDb ?? 0) / 14, 0, 1) * 100),
      }
      void i
    })
  })
  return refOn.map((_, i) => perTake.map((take) => take[i]).filter(Boolean))
}

// ---------- 10. Voice health load ----------

export interface VoiceHealth {
  loadScore: number
  level: 'fresh' | 'working' | 'strained' | 'stop'
  restMinutes: number
  warnings: string[]
}

export function voiceHealth(session: { minutesSung: number; rasp: number; highNoteShare: number; loudShare: number }): VoiceHealth {
  const load = Math.round(clamp(
    session.minutesSung * 1.6 + session.rasp * 35 + session.highNoteShare * 45 + session.loudShare * 30, 0, 100))
  const level = load < 35 ? 'fresh' : load < 60 ? 'working' : load < 82 ? 'strained' : 'stop'
  const warnings: string[] = []
  if (session.rasp > 0.55) warnings.push('Lots of rasp/grit in this session — grit is a spice; alternate clean takes.')
  if (session.highNoteShare > 0.3) warnings.push('Over 30% of singing near your top — drop a key or shorten the session.')
  if (level === 'stop') warnings.push('Load is in the stop zone. Water, silence, come back tomorrow — a blown voice costs weeks.')
  else if (level === 'strained') warnings.push('Strain building — 10 quiet minutes, then only easy takes.')
  if (!warnings.length) warnings.push('Load looks sustainable. Keep water nearby and stop while it still feels easy.')
  return { loadScore: load, level, restMinutes: level === 'stop' ? 720 : level === 'strained' ? 30 : level === 'working' ? 10 : 0, warnings }
}

export function sessionLoad(takes: AudioInput[], dna?: VocalDna): { minutesSung: number; rasp: number; highNoteShare: number; loudShare: number } {
  let seconds = 0
  let rasp = 0
  let high = 0
  let loud = 0
  let framesTotal = 0
  for (const take of takes) {
    const traits = analyzeVoice(take)
    seconds += traits.voiced
    rasp = Math.max(rasp, traits.grit)
    const frames = voiced(pitchTrack(take))
    framesTotal += frames.length
    const top = dna ? dna.tessitura.highMidi + 3 : percentile(frames.map((f) => f.midi), 85)
    high += frames.filter((f) => f.midi >= top).length
    const loudAt = percentile(frames.map((f) => f.levelDb), 85)
    loud += frames.filter((f) => f.levelDb >= loudAt).length
  }
  return {
    minutesSung: Math.round((seconds / 60) * 10) / 10, rasp,
    highNoteShare: framesTotal ? high / framesTotal : 0,
    loudShare: framesTotal ? loud / framesTotal : 0,
  }
}
