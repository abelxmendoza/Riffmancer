import { envelope, fft, type AudioInput } from './vocalMatch'
import { clamp, median, midiName, monoOf, percentile, syllableOnsets, vocalDna, type VocalDna } from './vocalSuite'

/**
 * Song Dissection / Artist Assessment: an artist uploads their own song (lyrics
 * optional) and gets structure, tempo/key, energy, vocal DNA, production and lyric
 * craft readings, timestamped strengths/weaknesses with specific tips, an honest
 * genre-fit/originality estimate, catalog-evolution comparison, a shareable card
 * and a next-song brief. Own uploads only; no lyric scraping, no training claim.
 * Every number is an estimate from the audio given.
 */

export interface SongSection { from: number; to: number; label: string; energy: number; reading: string }
export interface LyricCraft {
  lines: number
  words: number
  uniqueRatio: number
  rhymePairs: number
  meterRegularity: number
  hookLine?: string
  hookRepeats: number
  themes: { theme: string; hits: number }[]
  reading: string
}
export interface AssessmentTip { at?: number; kind: 'strength' | 'weakness' | 'tip'; text: string }
export interface SongAssessment {
  title: string
  seconds: number
  bpm: number
  keyLabel: string
  sections: SongSection[]
  energyCurve: number[]
  dna: VocalDna
  production: string
  lyrics?: LyricCraft
  genreFit: { genre: string; fit: number; why: string }[]
  /** Internal novelty estimate only — not a plagiarism/originality verdict. */
  originality: { score: number; reading: string }
  tips: AssessmentTip[]
  card: string
  nextSongBrief: string
}

const THEMES: Record<string, string[]> = {
  night: ['night', 'dark', 'midnight', 'shadow', 'neon', 'city', 'noche', 'oscuridad'],
  love: ['love', 'heart', 'kiss', 'amor', 'corazón', 'baby'],
  defiance: ['never', 'fight', 'fire', 'rebel', 'free', 'nunca', 'fuego'],
  machines: ['machine', 'metal', 'signal', 'electric', 'robot', 'máquina', 'señal'],
  falling: ['fall', 'down', 'pit', 'deep', 'drown', 'caer', 'abajo'],
  dance: ['dance', 'club', 'beat', 'move', 'baila', 'ritmo'],
}

export function analyzeLyrics(text: string): LyricCraft {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^\[.*\]$/.test(l))
  const words = lines.flatMap((l) => l.toLowerCase().replace(/[^a-záéíóúñ\s'-]/g, '').split(/\s+/).filter(Boolean))
  const counts = new Map<string, number>()
  for (const line of lines) counts.set(line.toLowerCase(), (counts.get(line.toLowerCase()) ?? 0) + 1)
  const hook = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
  const endWord = (line: string) => line.toLowerCase().replace(/[^a-záéíóúñ\s]/g, '').trim().split(/\s+/).pop() ?? ''
  let rhymePairs = 0
  for (let i = 1; i < lines.length; i++) {
    const a = endWord(lines[i - 1])
    const b = endWord(lines[i])
    if (a.length >= 3 && b.length >= 3 && a.slice(-3) === b.slice(-3)) rhymePairs++
  }
  const syllables = lines.map((l) => (l.toLowerCase().match(/[aeiouyáéíóú]+/g) ?? []).length)
  const spread = syllables.length ? percentile(syllables, 75) - percentile(syllables, 25) : 0
  const themes = Object.entries(THEMES)
    .map(([theme, keys]) => ({ theme, hits: words.filter((w) => keys.includes(w)).length }))
    .filter((t) => t.hits > 0).sort((a, b) => b.hits - a.hits)
  return {
    lines: lines.length, words: words.length,
    uniqueRatio: words.length ? Math.round((new Set(words).size / words.length) * 100) / 100 : 0,
    rhymePairs,
    meterRegularity: Math.round(clamp(100 - spread * 14, 0, 100)),
    hookLine: hook && hook[1] > 1 ? hook[0] : undefined,
    hookRepeats: hook?.[1] ?? 0,
    themes,
    reading: `${lines.length} lines, ${words.length} words, vocabulary ${Math.round((words.length ? new Set(words).size / words.length : 0) * 100)}% unique, ${rhymePairs} end-rhyme pairs${hook && hook[1] > 1 ? `, hook repeats ${hook[1]}×` : ', no repeated hook line found'}.`,
  }
}

function estimateBpm(input: AudioInput): number {
  const env = envelope(monoOf(input), input.sampleRate)
  if (env.length < 200) return 0
  const flux = env.map((v, i) => Math.max(0, v - (env[i - 1] ?? v)))
  let best = { lag: 0, score: -1 }
  for (let lag = 30; lag <= 100; lag++) { // 60–200 BPM at 10 ms frames
    let score = 0
    for (let i = lag; i < flux.length; i++) score += flux[i] * flux[i - lag]
    if (score > best.score) best = { lag, score }
  }
  return best.lag ? Math.round(6000 / best.lag) : 0
}

function estimateKey(input: AudioInput): string {
  const mono = monoOf(input)
  const sr = input.sampleRate
  const size = 8192
  const chroma = new Array(12).fill(0)
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  for (let start = 0; start + size <= Math.min(mono.length, sr * 90); start += size * 4) {
    for (let i = 0; i < size; i++) { re[i] = mono[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1))); im[i] = 0 }
    fft(re, im)
    for (let k = 2; k < size / 2; k++) {
      const hz = (k * sr) / size
      if (hz < 55 || hz > 2000) continue
      const midi = Math.round(69 + 12 * Math.log2(hz / 440))
      chroma[((midi % 12) + 12) % 12] += Math.hypot(re[k], im[k])
    }
  }
  const major = [1, 0, 0.5, 0, 1, 0.5, 0, 1, 0, 0.5, 0, 0.5]
  const minor = [1, 0, 0.5, 1, 0, 0.5, 0, 1, 0.5, 0, 0.5, 0]
  let best = { root: 0, mode: 'minor', score: -1 }
  for (let root = 0; root < 12; root++) {
    for (const [mode, profile] of [['major', major], ['minor', minor]] as const) {
      let score = 0
      for (let i = 0; i < 12; i++) score += chroma[(root + i) % 12] * profile[i]
      if (score > best.score) best = { root, mode, score }
    }
  }
  return `${midiName(best.root + 60).replace(/\d+$/, '')} ${best.mode} (estimate)`
}

export function dissectSong(title: string, input: AudioInput, lyricsText = ''): SongAssessment {
  const mono = monoOf(input)
  const seconds = mono.length / input.sampleRate
  const env = envelope(mono, input.sampleRate)
  const dna = vocalDna(input)
  const bpm = estimateBpm(input)
  const keyLabel = estimateKey(input)

  const bucketSeconds = Math.max(5, seconds / 24)
  const energyCurve: number[] = []
  for (let from = 0; from < seconds; from += bucketSeconds) {
    const slice = env.slice(Math.floor(from * 100), Math.floor((from + bucketSeconds) * 100))
    energyCurve.push(Math.round(clamp((percentile(slice, 85) + 45) / 40, 0, 1) * 100))
  }
  const peakAt = energyCurve.indexOf(Math.max(...energyCurve)) * bucketSeconds
  const sections: SongSection[] = []
  let runStart = 0
  for (let i = 1; i <= energyCurve.length; i++) {
    const changed = i === energyCurve.length || Math.abs(energyCurve[i] - energyCurve[runStart]) > 22
    if (changed && i - runStart >= 1) {
      const energy = Math.round(median(energyCurve.slice(runStart, i)))
      const from = Math.round(runStart * bucketSeconds * 10) / 10
      const to = Math.round(Math.min(seconds, i * bucketSeconds) * 10) / 10
      const label = sections.length === 0 ? 'intro' : energy >= 72 ? 'chorus/peak' : energy <= 38 ? 'breakdown/verse' : 'verse/build'
      sections.push({ from, to, label, energy, reading: `${label} at ${from.toFixed(0)}s, energy ${energy}%` })
      runStart = i
    }
  }

  const lyrics = lyricsText.trim() ? analyzeLyrics(lyricsText) : undefined
  const production = dna.lines[0]?.production ?? 'production could not be read'
  const genreFit = [
    { genre: 'darkwave / gothic post-punk', fit: Math.round(clamp((bpm >= 100 && bpm <= 145 ? 35 : 12) + (keyLabel.includes('minor') ? 30 : 8) + dna.rasp * 20 + (lyrics?.themes.some((t) => t.theme === 'night') ? 15 : 0), 0, 100)), why: `${bpm} BPM, ${keyLabel}, rasp ${Math.round(dna.rasp * 100)}%` },
    { genre: 'industrial / EBM', fit: Math.round(clamp(dna.rasp * 45 + (bpm >= 115 ? 30 : 10) + (lyrics?.themes.some((t) => t.theme === 'machines') ? 20 : 0), 0, 100)), why: 'grit + machine themes + drive' },
    { genre: 'dark synthpop / club', fit: Math.round(clamp((bpm >= 118 && bpm <= 135 ? 40 : 12) + (lyrics?.themes.some((t) => t.theme === 'dance') ? 30 : 5) + (100 - dna.rasp * 100) * 0.2, 0, 100)), why: 'tempo + dance vocabulary + cleaner vocal' },
  ].sort((a, b) => b.fit - a.fit)

  const repetition = lyrics ? clamp(lyrics.hookRepeats / 8, 0, 1) : 0.3
  const originalityScore = Math.round(clamp(
    (lyrics ? lyrics.uniqueRatio * 55 : 25) + dna.rasp * 15 + (sections.length >= 4 ? 15 : 6) - repetition * 18, 5, 95))

  const tips: AssessmentTip[] = []
  tips.push({ at: peakAt, kind: 'strength', text: `Energy peaks around ${peakAt.toFixed(0)}s — that's your chorus moment; make sure the hook lands there, not after it.` })
  if (dna.lines.length >= 4) tips.push({ kind: 'strength', text: `${dna.lines.length} distinct vocal lines with per-line production changes — arrangement variety is working.` })
  if (lyrics?.hookLine) tips.push({ kind: 'strength', text: `Hook repeats ${lyrics.hookRepeats}× ("${lyrics.hookLine.slice(0, 48)}") — memorable without being pasted everywhere.` })
  if (!lyrics) tips.push({ kind: 'tip', text: 'Add the lyrics for rhyme/meter/theme craft notes — audio alone can\'t judge the writing.' })
  if (lyrics && !lyrics.hookLine) tips.push({ kind: 'weakness', text: 'No repeated hook line found — a chorus needs one line the room can shout back.' })
  if (lyrics && lyrics.meterRegularity < 55) tips.push({ kind: 'weakness', text: `Meter is irregular (${lyrics.meterRegularity}%) — count syllables per line; choruses want matching counts.` })
  if (Math.abs(dna.driftCentsPerMinute) > 25) tips.push({ kind: 'weakness', text: `Pitch drifts ${dna.driftCentsPerMinute} cents/min — check tuning against the instrumental in the last chorus.` })
  const quiet = sections.find((s) => s.energy < 30 && s.to - s.from > 12)
  if (quiet) tips.push({ at: quiet.from, kind: 'weakness', text: `Long low-energy stretch at ${quiet.from.toFixed(0)}s (${Math.round(quiet.to - quiet.from)}s) — cut it, add a layer, or make the drop earn it.` })
  tips.push({ kind: 'tip', text: `Vocal lives in ${dna.tessitura.label}; write the next chorus melody inside that and save ${midiName(dna.highMidi)} for one moment.` })

  const card = [
    `🔬 ${title} — song dissection`,
    `${bpm} BPM · ${keyLabel} · ${Math.round(seconds)}s · ${sections.length} sections`,
    `Vocal ${dna.rangeLabel}, tessitura ${dna.tessitura.label}, rasp ${Math.round(dna.rasp * 100)}% · ${dna.fingerprint}`,
    `Best fit: ${genreFit[0].genre} (${genreFit[0].fit}%) · originality estimate ${originalityScore}/100 (internal novelty only)`,
    lyrics ? `Lyrics: ${lyrics.reading}` : 'Lyrics: not provided',
    `Top tip: ${tips.find((t) => t.kind !== 'strength')?.text ?? tips[0].text}`,
  ].join('\n')

  const nextSongBrief = [
    `Next song brief (from ${title}):`,
    `- Keep: ${genreFit[0].genre} lane, vocal in ${dna.tessitura.label}, hook-first writing${lyrics?.themes[0] ? `, ${lyrics.themes[0].theme} theme` : ''}.`,
    `- Evolve: ${bpm >= 128 ? 'drop 6–10 BPM for weight' : 'push 6–10 BPM for urgency'}, one new texture (live bass, whisper bridge, or gang chant), chorus by 0:45.`,
    `- Fix: ${tips.find((t) => t.kind === 'weakness')?.text ?? 'nothing structural — raise the stakes lyrically instead.'}`,
    `- Structure: intro ≤8s → verse → pre → chorus (peak energy) → breakdown with kept AI backups → final chorus + ad-libs.`,
  ].join('\n')

  return {
    title, seconds: Math.round(seconds), bpm, keyLabel, sections, energyCurve, dna,
    production, lyrics, genreFit,
    originality: { score: originalityScore, reading: 'Internal novelty estimate (vocabulary, repetition, structure, vocal character). Not a plagiarism check and not a verdict on worth.' },
    tips, card, nextSongBrief,
  }
}

/** Catalog evolution: how this song moves vs earlier assessments. */
export function catalogEvolution(current: SongAssessment, earlier: SongAssessment[]): string[] {
  if (!earlier.length) return ['First dissected song — dissect two more and evolution tracking starts.']
  const avg = (pick: (a: SongAssessment) => number) => earlier.reduce((s, a) => s + pick(a), 0) / earlier.length
  const lines: string[] = []
  const bpmDelta = Math.round(current.bpm - avg((a) => a.bpm))
  lines.push(`Tempo ${bpmDelta >= 0 ? '+' : ''}${bpmDelta} BPM vs your catalog average (${Math.round(avg((a) => a.bpm))}).`)
  const raspDelta = Math.round((current.dna.rasp - avg((a) => a.dna.rasp)) * 100)
  lines.push(`Vocal rasp ${raspDelta >= 0 ? '+' : ''}${raspDelta}% vs catalog — ${Math.abs(raspDelta) < 8 ? 'consistent signature' : raspDelta > 0 ? 'getting rawer' : 'cleaning up'}.`)
  const rangeDelta = (current.dna.highMidi - current.dna.lowMidi) - avg((a) => a.dna.highMidi - a.dna.lowMidi)
  lines.push(`Vocal range ${rangeDelta >= 0 ? 'wider' : 'tighter'} by ${Math.abs(Math.round(rangeDelta))} semitones vs catalog.`)
  if (current.lyrics && earlier.some((a) => a.lyrics)) {
    const vocab = Math.round((current.lyrics.uniqueRatio - avg((a) => a.lyrics?.uniqueRatio ?? 0)) * 100)
    lines.push(`Lyric vocabulary ${vocab >= 0 ? '+' : ''}${vocab}% unique vs catalog.`)
  }
  const themes = new Set(earlier.flatMap((a) => a.lyrics?.themes.map((t) => t.theme) ?? []))
  const fresh = current.lyrics?.themes.filter((t) => !themes.has(t.theme)).map((t) => t.theme) ?? []
  if (fresh.length) lines.push(`New theme territory: ${fresh.join(', ')}.`)
  return lines
}

export { syllableOnsets }
