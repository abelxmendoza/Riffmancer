import { isSignedSong } from '../studio/signature'
import { addPrints, BANDS, db, loudness, moments, TICK, type TrackPrint } from './listen'

/**
 * Finds what gets in the way of a mix, by measuring, and says how to fix it in plain words. Every fix
 * is small, can be undone on its own and only touches levels and tone. Pure: runs in a worker.
 */

/** `mine` is the person singing; with them in the song, the AI `lead` is only there to compare with. */
export type MixKind = 'mine' | 'lead' | 'backing' | 'drums' | 'bass' | 'part' | 'band'

export interface MixTrack { name: string; kind: MixKind; print: TrackPrint }

export interface Span { from: number; to: number }

export interface Finding {
  id: string
  /** `fix`: it will bother a listener. `try`: worth hearing both ways. */
  level: 'fix' | 'try'
  title: string
  why: string
  /** How to do it yourself in Suno Studio, or in any DAW. */
  byHand: string
  /** What to ask Studio's chat for. Left out when it can't be mended there. */
  ask?: string
  spans?: Span[]
}

export interface MixReport {
  findings: Finding[]
  tracks: { name: string; loudness?: number }[]
  /** The tracks together at the levels they came in. */
  mix: { loudness?: number; peakDb: number }
  /** Tracks that were only compared with. */
  comparedWith?: string
}

/** A track's part in the song, from its file name. */
export function mixKind(fileName: string): MixKind | undefined {
  const name = fileName.split('/').pop()!.toLowerCase()
  if (name.startsWith('.') || fileName.includes('__MACOSX') || !/\.(wav|mp3|m4a|aac|flac|ogg|opus|aiff?)$/.test(name)) return undefined
  const words = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ')
  if (/\bmy (vocals?|voice|vox)\b/.test(words)) return 'mine'
  if (isSignedSong(name) || /\b(with vocals?|original|full (song|mix)|master|mix)\b/.test(words)) return undefined
  if (/\b(instrumental|no vocals?|karaoke|backing track|band)\b/.test(words)) return 'band'
  if (/\b(backing|background|harmon(y|ies)|bgv|choir)\b/.test(words)) return 'backing'
  if (/\b(vocals?|voice|vox|acapella|singer)\b/.test(words)) return 'lead'
  if (/\b(drums?|percussion|kick|snare|hats?|beat)\b/.test(words)) return 'drums'
  if (/\b(bass|808|sub)\b/.test(words)) return 'bass'
  return 'part'
}

/** "0 Lead Vocals.wav" as Studio would show it. */
export const trackName = (fileName: string) => fileName.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/^\d+[\s_-]+(?=\S)/, '').replace(/[_]+/g, ' ').trim()

const at = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
const spansText = (spans: Span[]) => spans.map((span) => `${at(span.from)} to ${at(span.to)}`).join(', ').replace(/, ([^,]*)$/, ' and $1')
const whole = (value: number) => Math.max(1, Math.round(value))
const median = (values: number[]) => { const sorted = [...values].sort((a, b) => a - b); return sorted.length ? sorted[sorted.length >> 1] : 0 }

/** Power of a track in some ranges, tick by tick. */
function inRange(print: TrackPrint, from: number, to: number): Float64Array {
  const out = new Float64Array(print.ticks)
  for (let tick = 0; tick < print.ticks; tick++) for (let b = from; b < to; b++) out[tick] += print.power[tick * BANDS + b]
  return out
}

/** The ticks where a track is really playing, not ringing out or bleeding. */
function playing(print: TrackPrint): boolean[] {
  const level = loudness(print)
  return [...moments(print)].map((moment) => level !== undefined && moment > level - 9)
}

function average(values: Float64Array, when: boolean[]): number {
  let sum = 0, count = 0
  for (let i = 0; i < values.length; i++) if (when[i]) { sum += values[i]; count++ }
  return db(count ? sum / count : 0)
}

/** Windows of this many ticks are what "a moment in the song" means here. */
const WINDOW = 20

export function checkMix(tracks: readonly MixTrack[], peak: number): MixReport {
  const mine = tracks.find((track) => track.kind === 'mine')
  const ai = tracks.find((track) => track.kind === 'lead')
  const inMix = tracks.filter((track) => !(mine && track.kind === 'lead') && loudness(track.print) !== undefined)
  const voice = inMix.find((track) => track === (mine ?? ai))
  const model = mine && voice ? ai : undefined
  const others = inMix.filter((track) => track !== voice)
  const findings: Finding[] = []
  const report: MixReport = {
    findings,
    tracks: inMix.map((track) => ({ name: track.name, loudness: loudness(track.print) })),
    mix: { loudness: inMix.length ? loudness(addPrints(inMix.map((track) => track.print))) : undefined, peakDb: 20 * Math.log10(Math.max(1e-6, peak)) },
    comparedWith: model?.name,
  }

  for (const track of inMix) if (track.print.clipped > 0.004) {
    findings.push({
      id: `clipped-${track.name}`, level: 'fix', title: `${track.name} is distorted in the file itself`,
      why: `The loudest waves are cut off flat, for ${track.print.clipped < 0.1 ? 'a few moments' : `${track.print.clipped.toFixed(1)} seconds in total`}. Turning it down later doesn’t bring them back.`,
      byHand: track.kind === 'mine' ? 'Record it again with the mic gain lower, or export it again with less volume.' : 'Download or export that track again. If it’s still flat, try another version of the song.',
    })
  }

  if (voice && others.length) {
    const rest = addPrints(others.map((track) => track.print))
    const sung = playing(voice.print)
    // Two seconds at a time: the voice against the original singer, or against the band.
    const voiceHeard = moments(voice.print), restHeard = moments(rest)
    const modelHeard = model && moments(model.print), modelSings = model && playing(model.print)
    const gaps: { tick: number; gap: number }[] = []
    for (let tick = 0; tick + WINDOW <= Math.min(voice.print.ticks, rest.ticks); tick += WINDOW) {
      const values: number[] = []
      for (let i = tick; i < tick + WINDOW; i++) {
        if (!sung[i] || (modelSings && !modelSings[i])) continue
        values.push(modelHeard ? voiceHeard[i] - modelHeard[i] : voiceHeard[i] - restHeard[i])
      }
      if (values.length >= WINDOW * 0.4) gaps.push({ tick, gap: median(values) })
    }
    const usual = median(gaps.map((gap) => gap.gap))

    const level = loudness(voice.print)!
    const restLoud = loudness(rest)!
    // Against the original singer where both sing, or against what most songs do.
    const off = model ? usual : level - restLoud < -6 ? level - restLoud + 4 : level - restLoud > 4 ? level - restLoud - 1 : 0
    if (Math.abs(off) >= 2) {
      const quiet = off < 0, by = Math.min(12, whole(Math.abs(off)))
      findings.push({
        id: 'voice-level', level: Math.abs(off) >= 3 ? 'fix' : 'try', title: `${voice.name} is ${quiet ? 'too quiet' : 'too loud'}`,
        why: model ? `It’s about ${by} dB ${quiet ? 'under' : 'over'} the original singer against the same band.` : `It sits ${quiet ? 'well under' : 'far above'} the band compared with most songs.`,
        byHand: `Turn the ${voice.name} track ${quiet ? 'up' : 'down'} by about ${by} dB.`,
        ask: `Turn the "${voice.name}" track ${quiet ? 'up' : 'down'} by about ${by} dB.`,
      })
    }

    // Moments the voice drops, beyond any overall difference.
    const low = gaps.filter((gap) => gap.gap < usual - (model ? 4 : 6))
    // Without a singer to compare with, one odd moment is more likely a fade than a fault.
    if (low.length >= (model ? 1 : 2) && gaps.length >= 6) {
      const spans: Span[] = []
      for (const gap of low) {
        const from = gap.tick * TICK, to = (gap.tick + WINDOW) * TICK, last = spans.at(-1)
        if (last && from - last.to < 2.1) last.to = to
        else spans.push({ from, to })
      }
      const lift = Math.min(6, whole(usual - median(low.map((gap) => gap.gap)) - 1.5))
      const shown = spans.slice(0, 4)
      if (low.length > gaps.length * 0.25 || spans.length > 4) {
        findings.push({
          id: 'voice-uneven', level: 'fix', title: `${voice.name} goes up and down too much`, spans,
          why: `Some lines drop ${lift + 1} dB or more under the others, so words get lost.`,
          byHand: `Add a Compressor to ${voice.name}: ratio 3 to 1, and lower the threshold until the loud lines come down 3 to 6 dB. Then turn the track up to make up for it.`,
          ask: `Add a compressor to the "${voice.name}" track with a ratio of about 3:1, taking 3 to 6 dB off the loud lines only, then make up the volume so that quiet lines are easier to hear.`,
        })
      } else {
        findings.push({
          id: 'voice-dips', level: 'fix', title: `${voice.name} gets lost ${shown.length === 1 ? 'in one place' : `in ${shown.length} places`}`, spans: shown,
          why: `At ${spansText(shown)} the voice drops under the band.`,
          byHand: `Turn on automation (Shift+A) and raise the volume of ${voice.name} by about ${lift} dB there.`,
          ask: `Automate the volume of the "${voice.name}" track: raise it by about ${lift} dB from ${spansText(shown)}, with short ramps, and leave the rest of the track as it is.`,
        })
      }
    }

    // Something else loud in the range that makes words clear (1 to 4 kHz), while the voice sings.
    const words = inRange(voice.print, 5, 7)
    const covering = others.filter((track) => track.kind !== 'drums' && track.kind !== 'backing' && track.kind !== 'bass').map((track) => {
      const same = inRange(track.print, 5, 7)
      // Judged only where both play: a synth that comes in for the chorus still covers the chorus.
      const heard = playing(track.print), both = sung.map((on, i) => on && Boolean(heard[i]))
      let over = 0, count = 0
      for (let i = 0; i < Math.min(words.length, same.length); i++) if (both[i]) { count++; if (same[i] > words[i]) over++ }
      const often = count / Math.max(1, sung.filter(Boolean).length)
      return { track, over: often > 0.2 ? over / count : 0, by: average(same, both) - average(words, both) }
    }).filter((item) => (item.track.kind === 'band' ? item.over > 0.6 && item.by > 0 : item.over > 0.5 && item.by > -2)).sort((a, b) => b.by - a.by)
    for (const { track, by } of covering.slice(0, 2)) {
      findings.push({
        id: `covers-${track.name}`, level: by > 0 ? 'fix' : 'try', title: `${track.name} covers the words`,
        why: 'It’s as loud as the voice in the range that makes words clear, 1 to 4 kHz.',
        byHand: `Add an EQ to ${track.name} and take 3 dB out around 2.5 kHz with a wide curve.`,
        ask: `Add an EQ to the "${track.name}" track with a gentle, wide cut of about 3 dB around 2.5 kHz, so that the "${voice.name}" track is easier to understand.`,
      })
    }

    // S sounds: the top against the body of the voice, on the sharpest tenth of a second in ten.
    const sharpness = (print: TrackPrint, when: boolean[]) => {
      const top = inRange(print, 7, 9), body = average(inRange(print, 3, 7), when)
      const sharp = [...top].filter((_, i) => when[i]).map(db).sort((a, b) => a - b)
      return (sharp[Math.floor(sharp.length * 0.93)] ?? -99) - body
    }
    const sharp = sharpness(voice.print, sung)
    if (sharp > (model ? Math.max(-6, sharpness(model.print, playing(model.print)) + 4) : -1)) {
      findings.push({
        id: 'sharp', level: 'try', title: `The S sounds in ${voice.name} are sharp`,
        why: `They jump out ${model ? 'more than the original singer’s do' : 'above the rest of the voice'}, between 6 and 9 kHz.`,
        byHand: `Add an EQ to ${voice.name} and take 3 dB out around 7 kHz.`,
        ask: `Soften the harsh S sounds on the "${voice.name}" track: de-ess it, or cut about 3 dB around 7 kHz with an EQ.`,
      })
    }
  }

  // Low rumble on things that don't need any.
  const bottom = inMix.filter((track) => ['bass', 'drums', 'band'].includes(track.kind))
  const always = (print: TrackPrint) => new Array<boolean>(print.ticks).fill(true)
  const under = (track: MixTrack, to: number) => average(inRange(track.print, 0, to), always(track.print))
  const bottomLevel = bottom.length ? Math.max(...bottom.map((track) => under(track, 1))) : undefined
  const rumbling = inMix.filter((track) => {
    if (['bass', 'drums', 'band'].includes(track.kind)) return false
    if (track.kind === 'part') return bottomLevel !== undefined && under(track, 1) > bottomLevel - 9
    return under(track, 2) > average(inRange(track.print, 2, BANDS), always(track.print)) - 14
  })
  if (rumbling.length) {
    const names = rumbling.map((track) => track.name), quoted = names.map((name) => `"${name}"`).join(' and ')
    const cut = rumbling.some((track) => track.kind === 'part') ? 60 : 90
    findings.push({
      id: 'rumble', level: rumbling.some((track) => track.kind === 'mine' || track.kind === 'lead') ? 'fix' : 'try', title: `Low rumble in ${names.join(' and ')}`,
      why: `There’s deep sound under ${cut} Hz that muddies the kick and bass.`,
      byHand: `Add an EQ to ${names.join(' and ')} with a low cut at ${cut} Hz.`,
      ask: `Add an EQ with a low cut (high-pass) at ${cut} Hz to ${names.length > 1 ? 'these tracks' : 'the track'}: ${quoted}.`,
    })
  }

  // Kick and bass on top of each other.
  const drums = inMix.find((track) => track.kind === 'drums'), bass = inMix.find((track) => track.kind === 'bass')
  if (drums && bass) {
    const kick = inRange(drums.print, 0, 2), low = inRange(bass.print, 0, 2)
    const kickTop = db([...kick].sort((a, b) => a - b)[Math.floor(kick.length * 0.9)] ?? 0)
    const hits = [...kick].map((value) => db(value) > kickTop - 6)
    const count = hits.filter(Boolean).length
    const clash = hits.filter((hit, i) => hit && i < low.length && Math.abs(db(low[i]) - db(kick[i])) < 5).length
    if (count > 20 && clash > count * 0.4) {
      findings.push({
        id: 'kick-bass', level: 'try', title: 'The kick and the bass hit at the same time',
        why: 'They’re about as loud as each other down low, so neither one punches.',
        byHand: `Add a Compressor to ${bass.name}, choose ${drums.name} as its sidechain, and set it to dip 2 to 3 dB on each kick.`,
        ask: `Add a compressor to the "${bass.name}" track, sidechained to the "${drums.name}" track, so that the bass dips about 2 to 3 dB on each kick with a quick release.`,
      })
    }
  }

  for (const track of [bass, drums]) if (track && track.print.lowMono < 0.5) {
    findings.push({
      id: `wide-${track.name}`, level: 'fix', title: `The low end of ${track.name} is spread too wide`,
      why: 'Left and right disagree below 120 Hz, so the low end gets thin on a phone or in a club.',
      byHand: `Make ${track.name} mono, or keep only its low end in the middle if your app can.`,
      ask: `Make everything below 120 Hz mono on the "${track.name}" track, and leave the rest of it as wide as it is.`,
    })
  }

  const over = report.mix.peakDb + 1
  if (over > 1 && inMix.length > 1) {
    findings.push({
      id: 'too-hot', level: 'fix', title: 'The tracks are too loud together',
      why: `Played at once they go ${(over - 1).toFixed(1)} dB past the top, which can crackle.`,
      byHand: `Select every track and turn them all down by ${whole(over + 0.4)} dB. Turn your speakers up instead.`,
      ask: `Turn every track down by ${whole(over + 0.4)} dB so that the mix never clips, and keep the balance between them the same. Do this last.`,
    })
  }
  const order = { fix: 0, try: 1 }
  // Turning everything down only makes sense after the rest.
  findings.sort((a, b) => Number(a.id === 'too-hot') - Number(b.id === 'too-hot') || order[a.level] - order[b.level])
  return report
}

/** One message for the chat in Suno Studio, with the changes someone picked. */
export function studioMessage(findings: readonly Finding[]): string {
  const asks = findings.flatMap((finding) => finding.ask ?? [])
  if (!asks.length) return ''
  return `Please make ${asks.length === 1 ? 'this change' : 'these changes'} to my mix${asks.length === 1 ? '' : ', one at a time so I can undo each one'}. Only change volume, EQ, compression and automation. Don’t generate any new audio, and don’t move, stretch or delete any clips.

${asks.map((ask, index) => (asks.length === 1 ? ask.replace(' Do this last.', '') : `${index + 1}. ${ask}`)).join('\n')}

If a track has a different name here, ask me which one it is. Tell me what you changed when you’re done.`
}
