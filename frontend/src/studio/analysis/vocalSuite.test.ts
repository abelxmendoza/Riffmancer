import { describe, expect, it } from 'vitest'
import {
  backupExportPlan, breathPlan, classifyParts, coachLine, dnaCard, exportPresetPack,
  importPresetPack, latencyReading, liveGateStep, chopGateGain, rangeTranslator,
  rehearsalTiming, renderKeptBackups, scoreTakeSyllables, sessionLoad, takeDirector,
  togglePart, vocalDna, voiceHealth,
} from './vocalSuite'
import { analyzeLyrics, catalogEvolution, dissectSong } from './songDissection'
import {
  albumSequencing, approveImport, dedupeCatalog, deleteMemory, emptyMemory,
  exportMemory, importMemory, nextSongDirection, paletteFromPixels,
  parseBandLabCatalog, parseDistroKidCatalog, parseSpotifyCatalog,
  repetitionCheck, styleProfile,
} from '../artistMemory'
import type { AudioInput } from './vocalMatch'

const SR = 22050
const tone = (hz: number, seconds: number, amp = 0.4, vibratoHz = 0) => {
  const out = new Float32Array(Math.floor(SR * seconds))
  let phase = 0
  for (let i = 0; i < out.length; i++) {
    const f = hz * (vibratoHz ? 2 ** ((Math.sin((2 * Math.PI * vibratoHz * i) / SR) * 35) / 1200) : 1)
    phase += (2 * Math.PI * f) / SR
    out[i] = Math.sin(phase) * amp + Math.sin(phase * 2) * amp * 0.3
  }
  return out
}
const join = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0))
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.length }
  return out
}
const silence = (seconds: number) => new Float32Array(Math.floor(SR * seconds))
const audio = (signal: Float32Array): AudioInput => ({ sampleRate: SR, channels: [signal] })
/** Morra-Mala-shaped synthetic fixture: female-ish line, chop repeats, second line. */
const morraLike = () => audio(join(
  tone(392, 1.2), silence(0.5),
  tone(440, 0.18), silence(0.06), tone(440, 0.18), silence(0.06), tone(440, 0.7), silence(0.5),
  tone(349, 1.4),
))
/** Bottomless-Pit-shaped fixture: low male line, distant quiet bridge, loud chorus. */
const pitLike = () => audio(join(tone(110, 1.5, 0.45), silence(0.5), tone(98, 1.2, 0.12), silence(0.5), tone(131, 1.6, 0.55)))

describe('vocal DNA', () => {
  it('reads range, tessitura, lines, breaths and a fingerprint', () => {
    const dna = vocalDna(morraLike())
    expect(dna.highMidi).toBeGreaterThan(dna.lowMidi)
    expect(dna.lines.length).toBeGreaterThanOrEqual(2)
    expect(dna.fingerprint).toMatch(/^DNA-/)
    expect(dnaCard(dna)).toContain('Range')
  })
  it('hears vibrato on a held note', () => {
    const dna = vocalDna(audio(tone(330, 3, 0.4, 5.5)))
    expect(dna.vibrato.depthCents).toBeGreaterThan(8)
  })
})

describe('coach + rehearsal timing', () => {
  it('scores a late take and names the fix', () => {
    const ref = audio(join(tone(330, 0.8), silence(0.4), tone(392, 0.8)))
    const late = audio(join(silence(0.18), tone(330, 0.8), silence(0.4), tone(392, 0.8)))
    const coach = coachLine(ref, late)
    expect(coach.onsetOffsetMs).toBeGreaterThan(80)
    expect(coach.fixes.join(' ')).toMatch(/late/)
    const plan = rehearsalTiming(ref, late, 120, 'ma ma mala')
    expect(plan.countInBeats).toBe(4)
    expect(plan.clickTimes).toHaveLength(4)
    expect(plan.syllables.some((s) => s.verdict === 'late')).toBe(true)
    expect(plan.delivery.tips.length).toBeGreaterThan(0)
  })
})

describe('range translator + breath', () => {
  it('shifts a high song down into a low singer range', () => {
    const dna = vocalDna(morraLike())
    const moved = rangeTranslator(dna, 43, 62)
    expect(moved.shiftSemitones).toBeLessThan(0)
    expect(moved.singablePercent).toBeGreaterThan(50)
    const plan = breathPlan(dna)
    expect(plan.warmup.length).toBeGreaterThanOrEqual(3)
    expect(plan.longestPhraseSeconds).toBeGreaterThan(0)
  })
})

describe('parts: lead replace, backups keep by default', () => {
  it('classifies lead vs quiet layers and keeps backups in the export plan', () => {
    const parts = classifyParts(pitLike())
    expect(parts.length).toBeGreaterThanOrEqual(2)
    for (const part of parts) expect(part.keep).toBe(part.kind !== 'lead')
    const plan = backupExportPlan(parts)
    expect(plan.recipe).toMatch(/kept AI backup/)
    expect(plan.rightsNote).toMatch(/your own AI song/)
    const toggled = togglePart(parts, parts[0].id, { keep: !parts[0].keep, levelOffsetDb: -6 })
    expect(toggled[0].levelOffsetDb).toBe(-6)
    const kept = renderKeptBackups(pitLike(), parts)
    expect(kept.length).toBe(pitLike().channels[0].length)
  })
  it('detects a harmony stack above the lead', () => {
    const lead = tone(262, 2.5, 0.4)
    const harmony = tone(330, 2.5, 0.3)
    const mix = new Float32Array(lead.length)
    for (let i = 0; i < lead.length; i++) mix[i] = lead[i] + harmony[i]
    const parts = classifyParts(audio(mix))
    expect(parts.some((p) => p.kind === 'harmony' || p.kind === 'backup')).toBe(true)
  })
})

describe('preset packs', () => {
  it('round-trips settings and rejects audio payloads', () => {
    const dna = vocalDna(morraLike())
    const pack = exportPresetPack('Morra Mala pack', dna, [])
    const back = importPresetPack(JSON.stringify(pack))
    expect(back.lines.length).toBe(dna.lines.length)
    expect(() => importPresetPack(JSON.stringify({ ...pack, audio: 'data:audio/wav;base64,AAAA' }))).toThrow(/settings only/)
    expect(() => importPresetPack('{"nope":1}')).toThrow(/preset pack/)
  })
})

describe('live garage + take director + health', () => {
  it('voice-trigger gate opens, chops and reports latency', () => {
    let state = { open: false, openedAt: 0, hits: 0 }
    state = liveGateStep(state, -20, 1000)
    expect(state.open).toBe(true)
    expect(chopGateGain(state, 1000, 120)).toBe(1)
    expect(chopGateGain(state, 1130, 120)).toBeLessThan(0.2)
    expect(latencyReading(0.005, 0.005, 48000).ms).toBe(10)
  })
  it('comps best syllables with reasons', () => {
    const ref = morraLike()
    const scored = scoreTakeSyllables(ref, [
      { name: 'take A', audio: ref },
      { name: 'take B', audio: audio(join(silence(0.3), ref.channels[0])) },
    ])
    const picks = takeDirector(scored)
    expect(picks.length).toBeGreaterThan(0)
    expect(picks[0].why).toMatch(/best/)
  })
  it('flags strain load', () => {
    expect(voiceHealth({ minutesSung: 50, rasp: 0.8, highNoteShare: 0.5, loudShare: 0.6 }).level).toBe('stop')
    expect(voiceHealth({ minutesSung: 5, rasp: 0.1, highNoteShare: 0.05, loudShare: 0.1 }).level).toBe('fresh')
    expect(sessionLoad([morraLike()]).minutesSung).toBeGreaterThan(0)
  })
})

describe('song dissection', () => {
  it('dissects structure, tempo, key, lyrics and writes a brief', () => {
    const beat = join(...Array.from({ length: 16 }, () => join(tone(110, 0.2, 0.6), silence(0.28))))
    const song = dissectSong('Bottomless Pit (synthetic)', audio(beat),
      '[Chorus]\nbottomless pit pull me in\nwhere the metal breathes beneath my skin\nbottomless pit pull me in\nfalling deeper never quit')
    expect(song.bpm).toBeGreaterThan(90)
    expect(song.keyLabel).toMatch(/estimate/)
    expect(song.lyrics?.hookRepeats).toBe(2)
    expect(song.lyrics?.themes.some((t) => t.theme === 'falling' || t.theme === 'machines')).toBe(true)
    expect(song.card).toContain('song dissection')
    expect(song.nextSongBrief).toMatch(/Next song brief/)
    expect(song.originality.reading).toMatch(/Not a plagiarism/)
    expect(catalogEvolution(song, [song]).join(' ')).toMatch(/Tempo/)
  })
  it('lyric craft counts rhyme and meter', () => {
    const craft = analyzeLyrics('mo mo morra mala\nbaila hasta mañana\nmo mo morra mala')
    expect(craft.hookRepeats).toBe(2)
    expect(craft.words).toBeGreaterThan(5)
  })
})

describe('artist memory + catalog importers', () => {
  const spotify = JSON.stringify({ items: [
    { id: '1', name: 'Morra Mala', duration_ms: 141000, external_ids: { isrc: 'TEST00000001' }, album: { release_date: '2026-10-09', images: [{ url: 'https://img.example/morra.jpg' }] } },
    { id: '2', name: 'Bottomless Pit', duration_ms: 253000, external_ids: { isrc: 'TEST00000002' }, album: { release_date: '2026-12-22', images: [] } },
  ] })
  it('parses Spotify, DistroKid, BandLab and dedupes across platforms', () => {
    const fromSpotify = parseSpotifyCatalog(spotify)
    expect(fromSpotify.songs).toHaveLength(2)
    expect(fromSpotify.note).toMatch(/No lyrics/)
    const fromDistro = parseDistroKidCatalog('title,isrc,release date\nMorra Mala,TEST00000001,2026-10-09\nNew Song,TEST00000003,2027-01-01')
    const fromBandLab = parseBandLabCatalog(JSON.stringify({ projects: [{ id: 'b1', name: 'Bottomless Pit', duration: 252, bpm: 123 }] }))
    const { memory, added } = approveImport(approveImport(emptyMemory('Abel'), fromSpotify.songs).memory,
      [...fromDistro.songs, ...fromBandLab.songs])
    expect(memory.songs).toHaveLength(3)
    expect(added).toBe(1)
    expect(memory.songs.find((s) => s.title === 'Bottomless Pit')?.bpm).toBe(123)
  })
  it('style profile, repetition guard, album gaps, export/delete', () => {
    let memory = approveImport(emptyMemory('Abel'), parseSpotifyCatalog(spotify).songs).memory
    memory = { ...memory, songs: memory.songs.map((s, i) => ({ ...s, themes: ['night', 'machines'], bpm: 123 + i, palette: ['#1a0533', '#7b2ff7'], era: 'Exile' })) }
    const profile = styleProfile(memory)
    expect(profile.summary).toMatch(/nothing is trained/)
    expect(repetitionCheck(memory, { title: 'Morra Mala' }).join(' ')).toMatch(/already exists/)
    expect(albumSequencing(memory).gaps.length).toBeGreaterThan(0)
    expect(nextSongDirection(memory)).toMatch(/Consistent but evolving/)
    const roundTrip = importMemory(exportMemory(memory))
    expect(roundTrip.songs).toHaveLength(2)
    expect(deleteMemory(memory).songs).toHaveLength(0)
    expect(dedupeCatalog(memory.songs).merged).toBe(0)
  })
  it('extracts an artwork palette', () => {
    const pixels = new Uint8ClampedArray(400)
    for (let i = 0; i < pixels.length; i += 4) { pixels[i] = 123; pixels[i + 1] = 47; pixels[i + 2] = 247; pixels[i + 3] = 255 }
    expect(paletteFromPixels(pixels)[0]).toMatch(/^#/)
  })
})
