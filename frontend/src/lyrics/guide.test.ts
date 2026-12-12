import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { inScale } from '../beatmaker/theory'
import { analyzeLyrics } from './analyze'
import { FEELINGS } from './brainstorm'
import { parseLyricsAsk } from './bus'
import { barEnergies, findSections, guideLine, guideSong, homeNote, mapBeat, planLyrics, planText, roleOf } from './guide'
import { parseDict } from './words'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))

/** A fake instrumental at 120 BPM in A minor: kick on every beat, with loudness per 4-bar block. */
function beat(levels: number[], bpm = 120, rate = 8000) {
  const bar = (60 / bpm) * 4
  const samples = new Float32Array(Math.round(levels.length * 4 * bar * rate))
  const notes = [220, 261.63, 329.63]
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate
    const level = levels[Math.floor(t / (bar * 4))] ?? 0
    const sinceBeat = t % (60 / bpm)
    const kick = Math.exp(-sinceBeat * 30) * Math.sin(2 * Math.PI * 60 * sinceBeat)
    const chord = notes.reduce((sum, f) => sum + Math.sin(2 * Math.PI * f * t), 0) / 3
    samples[i] = level * (0.6 * kick + 0.4 * chord)
  }
  return { sampleRate: rate, channels: [samples] }
}

describe('listening to the beat', () => {
  it('measures loudness per bar and finds sections', () => {
    const input = beat([0.05, 0.3, 0.3, 1, 1, 0.3, 0.3, 1, 1, 0.05])
    const energy = barEnergies(input, { bpm: 120, beatsPerBar: 4 })
    expect(energy).toHaveLength(40)
    expect(energy[0]).toBeLessThan(energy[14])
    const sections = findSections(energy)
    expect(sections[0].role).toBe('intro')
    expect(sections.map((section) => section.role)).toContain('chorus')
    expect(sections.map((section) => section.role)).toContain('verse')
    expect(sections.find((section) => section.role === 'chorus')!.startBar).toBe(13)
    expect(sections.reduce((sum, section) => sum + section.bars, 0)).toBe(40)
  })

  it('names drops for dance genres and breakdowns for metal', () => {
    const energy = [...Array(8).fill(0.5), ...Array(8).fill(0.95), ...Array(8).fill(0.1), ...Array(8).fill(0.9)]
    expect(findSections(energy, 'drum-and-bass').some((section) => section.role === 'drop')).toBe(true)
    expect(findSections(energy, 'metal').some((section) => section.role === 'breakdown')).toBe(true)
  })

  it('maps a whole instrumental with tempo and key', () => {
    const map = mapBeat(beat([0.3, 1, 0.3, 1]), { beatsPerBar: 4, bpm: 120 })
    expect(map.bpm).toBe(120)
    expect(map.heardBpm).toBeGreaterThan(50)
    expect(map.sections.length).toBeGreaterThan(1)
  })
})

describe('planning lyrics for the beat', () => {
  const sections = findSections([...Array(4).fill(0.1), ...Array(8).fill(0.5), ...Array(8).fill(0.95), ...Array(8).fill(0.5), ...Array(8).fill(0.95)])
  const plan = planLyrics({ bpm: 120, beatsPerBar: 4, sections }, { genreId: 'post-punk', feeling: FEELINGS[2], random: () => 0.3 })

  it('sizes each section and repeats the hook', () => {
    const verse = plan.find((part) => part.section.role === 'verse')!
    expect(verse.lines).toBe(4)
    expect(verse.syllables).toBeGreaterThan(5)
    const chorus = plan.find((part) => part.section.role === 'chorus')!
    expect(chorus.draft[0]).toBe(chorus.draft[2])
    expect(chorus.repeat).toMatch(/hook/i)
    expect(chorus.effects.join(' ')).toMatch(/Double/)
  })

  it('writes a draft with section headers', () => {
    const text = planText(plan)
    expect(text).toMatch(/^\[Intro\]/)
    expect(text).toContain('[Chorus 1]')
    expect(analyzeLyrics(text, { bpm: 120 }).lines.length).toBe(plan.reduce((sum, part) => sum + part.draft.length, 0))
  })
})

describe('singing guide', () => {
  const report = analyzeLyrics('[Verse]\nCold coffee on the counter by the door\nYour jacket still hangs where it hung before\n\n[Chorus]\nNobody sleeps in this house anymore\nNobody sleeps in this house anymore', { bpm: 120, dict })

  it('gives notes in key that fit the bars, holding the last word', () => {
    const guide = guideLine(report.lines[0], { genreId: 'reggaeton', root: 9, scale: 'minor', voice: 'mid', beatsPerBar: 4, dict, role: 'verse', positionInSection: 0, sectionLength: 2 })
    expect(guide.notes).toHaveLength(report.lines[0].syllables)
    for (const note of guide.notes) expect(inScale(note.midi!, 9, 'minor')).toBe(true)
    const end = guide.notes[guide.notes.length - 1]
    expect(end.beat + end.beats).toBeLessThanOrEqual(Math.ceil(report.lines[0].bars - 0.15) * 4)
    expect(guide.range).toMatch(/[A-G]#?\d/)
  })

  it('suggests effects, repetition and screams by section and genre', () => {
    const guides = guideSong(report, [0, 4, 8, 12], { genreId: 'metal', root: 4, scale: 'minor', voice: 'low', beatsPerBar: 4, dict })
    expect(guides[0].unpitched).toBe(true)
    expect(guides[1].effects.join(' ')).toMatch(/before/)
    expect(guides[2].unpitched).toBe(false)
    expect(guides[2].effects.join(' ')).toMatch(/Double \+ harmony/)
    expect(guides[2].repeat).toMatch(/Hook/)
    expect(guides[3].notes[guides[3].notes.length - 1].midi).toBe(homeNote(4, 'low'))
  })

  it('reads section roles from headers or the beat', () => {
    expect(roleOf('Pre-Chorus')).toBe('pre')
    expect(roleOf('Coro')).toBe('chorus')
    expect(roleOf('Part 2', 9, { bpm: 120, beatsPerBar: 4, sections: [{ name: 'Chorus 1', role: 'chorus', startBar: 5, bars: 8, energy: 1, level: 'high' }] })).toBe('chorus')
    expect(homeNote(9, 'low')).toBe(45)
  })

  it('understands Fret asking for lyrics for the beat', () => {
    expect(parseLyricsAsk('write lyrics for this beat')).toEqual({ kind: 'beat' })
    expect(parseLyricsAsk('make lyrics based off the instrumental')).toEqual({ kind: 'beat' })
  })
})

describe('draft words', () => {
  it('makes -ing forms', async () => {
    const { gerund } = await import('./guide')
    expect(['fade', 'echo', 'snap', 'burn', 'die', 'rewind'].map(gerund)).toEqual(['fading', 'echoing', 'snapping', 'burning', 'dying', 'rewinding'])
  })
})

describe('karaoke timing from the beat', () => {
  it('starts each planned section where it starts in the beat', async () => {
    const { autoTimes } = await import('./analyze')
    const report = analyzeLyrics('[Intro]\nhey\n\n[Verse 1]\none two\nthree four\n\n[Chorus 1]\nla la', { bpm: 120 })
    const times = autoTimes(report, { bpm: 120, beatSections: [{ name: 'Intro', startBar: 1, bars: 4 }, { name: 'Verse 1', startBar: 5, bars: 8 }, { name: 'Chorus 1', startBar: 13, bars: 8 }] })
    expect(times).toEqual([0, 8, 16, 24])
  })
})
