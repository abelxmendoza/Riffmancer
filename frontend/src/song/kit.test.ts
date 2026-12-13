import { describe, expect, it } from 'vitest'
import { respondSong } from '../assistant/songBrain'
import { getGenre } from '../beatmaker/genres'
import { applyEdits } from './edit'
import { generateSong } from './generate'
import { applySongKit, silentSteps, writeAnswer, writeDrums, writeHook } from './kit'
import { SongConductor } from './player'
import { seededRandom } from './random'
import { DEFAULT_DIALS, songProblems, totalBars } from './spec'

const seeds = Array.from({ length: 40 }, (_, index) => index * 7919 + 3)

describe('the bass hook', () => {
  it.each(seeds)('seed %i: two bars, starts on the root, leaves room, has accents', (seed) => {
    const hook = writeHook(seededRandom(seed), DEFAULT_DIALS)
    expect(hook.steps).toBe(32)
    expect(hook.notes[0]).toMatchObject({ step: 0, degree: 0, velocity: 1 })
    expect(hook.notes.length).toBeGreaterThanOrEqual(6)
    expect(silentSteps(hook).size).toBeGreaterThanOrEqual(4)
    expect(new Set(hook.notes.map((note) => note.velocity)).size).toBeGreaterThan(1)
    for (const note of hook.notes) expect(note.step + note.length).toBeLessThanOrEqual(32)
  })
  it('jumps octaves more with the octaves dial up', () => {
    const count = (octaves: number) => seeds.reduce((sum, seed) => sum + writeHook(seededRandom(seed), { ...DEFAULT_DIALS, octaves }).notes.filter((note) => note.degree >= 7).length, 0)
    expect(count(100)).toBeGreaterThan(count(0))
  })
  it('rests more with the rests dial up', () => {
    const count = (rests: number) => seeds.reduce((sum, seed) => sum + writeHook(seededRandom(seed), { ...DEFAULT_DIALS, rests }).notes.length, 0)
    expect(count(100)).toBeLessThan(count(0))
  })
})

describe('the guitar answer', () => {
  it.each(seeds)('seed %i: only plays where the bass is silent, and avoids its strong notes', (seed) => {
    const hook = writeHook(seededRandom(seed), DEFAULT_DIALS)
    const answer = writeAnswer(hook, seededRandom(seed + 1), DEFAULT_DIALS)
    const silent = silentSteps(hook)
    expect(answer.notes.length).toBeGreaterThanOrEqual(2)
    for (const note of answer.notes) expect(silent.has(note.step)).toBe(true)
    const strong = new Set(hook.notes.filter((note) => note.step % 4 === 0).map((note) => ((note.degree % 7) + 7) % 7))
    const clashes = answer.notes.filter((note) => strong.has(((note.degree % 7) + 7) % 7)).length
    expect(clashes).toBeLessThanOrEqual(Math.floor(answer.notes.length / 2))
  })
})

describe('drum patterns A to D', () => {
  it.each(['post-punk', 'punk', 'metal', 'drum-and-bass'])('%s: A and B share the kick, C is half time, D is a fill', (genreId) => {
    const { A, B, C, D } = writeDrums(getGenre(genreId), seededRandom(5), DEFAULT_DIALS)
    expect(B.kick).toBe(A.kick)
    expect(C.snare ?? '').not.toMatch(/^....X/)
    expect(D.kick!.slice(0, 8)).toBe(A.kick!.slice(0, 8))
    expect((D.snare ?? '').slice(8) + (D.tomHigh ?? '').slice(8) + (D.tomLow ?? '').slice(8)).toMatch(/[Xx]/)
  })
  it('busier fills with the fills dial up', () => {
    const hits = (fills: number) => seeds.reduce((sum, seed) => {
      const { D } = writeDrums(getGenre('post-punk'), seededRandom(seed), { ...DEFAULT_DIALS, fills })
      return sum + [D.snare, D.tomHigh, D.tomLow].join('').slice(0).split('').filter((char) => /[Xx]/.test(char)).length
    }, 0)
    expect(hits(100)).toBeGreaterThan(hits(0))
  })
})

describe('the song kit in a song', () => {
  const song = applySongKit(generateSong('post-punk', { seed: 11 }), { seed: 42 })
  it('is a valid 32-bar song with the five sections', () => {
    expect(songProblems(song)).toEqual([])
    expect(totalBars(song)).toBe(32)
    expect(song.sections.map((section) => section.kind)).toEqual(['intro', 'verse', 'chorus', 'breakdown', 'chorus'])
    expect(song.sections[4].lift).toBe(true)
    expect(song.sections[3].fill && song.sections[3].fillDrums).toBeTruthy()
    expect(song.sounds.bass.name.toLowerCase()).toContain('vaporbass')
  })
  it('plays the hook on the bass and the answer on the lead, an octave up in the final chorus', () => {
    const conductor = new SongConductor(() => song)
    const ticks = Array.from({ length: 32 * 16 }, () => conductor.tick())
    const bass = ticks.filter((tick) => tick.sectionIndex === 1).flatMap((tick) => tick.events.filter((event) => event.part === 'bass'))
    expect(bass.length).toBe(song.lines!.bass!.notes.length * 4)
    const lead = (index: number) => ticks.filter((tick) => tick.sectionIndex === index).flatMap((tick) => tick.events.filter((event) => event.part === 'lead').flatMap((event) => (event.part === 'lead' ? event.notes : [])))
    expect(Math.min(...lead(4))).toBeGreaterThan(Math.min(...lead(2)))
    // Pattern D lands on the breakdown's last bar.
    expect(ticks.some((tick) => tick.sectionIndex === 3 && tick.fill)).toBe(true)
  })
  it('is the same every time for the same seed and dials', () => {
    expect(applySongKit(generateSong('post-punk', { seed: 11 }), { seed: 42 })).toEqual(song)
  })
  it('rewrites one piece and keeps the others', () => {
    const next = applyEdits(song, [{ type: 'song_kit', piece: 'drums' }]).song
    expect(next.lines).toEqual(song.lines)
    expect(next.songKit!.patterns).not.toEqual(song.songKit!.patterns)
    const hook = applyEdits(song, [{ type: 'song_kit', piece: 'hook' }]).song
    expect(hook.lines!.bass).not.toEqual(song.lines!.bass)
    expect(hook.songKit!.patterns).toEqual(song.songKit!.patterns)
  })
  it('a written bass pattern replaces the hook', () => {
    const next = applyEdits(song, [{ type: 'regenerate', what: 'bass' }]).song
    expect(next.lines?.bass).toBeUndefined()
    expect(next.lines?.lead).toBeDefined()
  })
})

describe('asking Fret', () => {
  const kitted = applyEdits(generateSong('post-punk', { seed: 2 }), [{ type: 'song_kit', fresh: true }]).song
  it('writes a song kit, in the named genre', () => {
    expect(respondSong('make me a song kit', undefined).edits).toEqual([{ type: 'song_kit', fresh: true }])
    expect(respondSong('punk song kit please', kitted).edits[0]).toMatchObject({ type: 'new_song', genre: 'punk' })
  })
  it.each([
    ['new hook', { piece: 'hook' }],
    ['give me another guitar answer', { piece: 'answer' }],
    ['new drum patterns', { piece: 'drums' }],
  ])('"%s"', (text, expected) => {
    expect(respondSong(text, kitted).edits[0]).toMatchObject({ type: 'song_kit', ...expected })
  })
  it('turns the dials', () => {
    expect(respondSong('more fills', kitted).edits[0]).toEqual({ type: 'song_kit', dials: { fills: kitted.songKit!.dials.fills + 25 } })
    expect(respondSong('fills 90', kitted).edits[0]).toEqual({ type: 'song_kit', dials: { fills: 90 } })
    const tighter = respondSong('make it tighter', kitted).edits[0]
    expect(tighter.type === 'song_kit' && tighter.dials?.accents).toBe(kitted.songKit!.dials.accents - 25)
  })
  it('packs for BandLab', () => {
    expect(respondSong('send it to bandlab', kitted).bandlab).toBe(true)
  })
})

describe('kit effects and lift', () => {
  it('gives the kit a compressed bass, a filtered-delay guitar and a lifted final chorus', async () => {
    const { applyEdits, emptySong } = await import('./edit')
    const { song } = applyEdits(emptySong(), [{ type: 'new_song', genre: 'post-punk' }, { type: 'song_kit', fresh: true }])
    expect(song.sounds.bass.compress).toBeGreaterThan(0)
    expect(song.sounds.lead.delayTone).toBeLessThan(0.5)
    expect(song.sections.at(-1)?.lift).toBe(true)
  })

  it('lifts the last chorus by default and can take it off', async () => {
    const { applyEdits, emptySong } = await import('./edit')
    const base = applyEdits(emptySong(), [{ type: 'new_song', genre: 'punk' }]).song
    const lifted = applyEdits(base, [{ type: 'set_lift', on: true }]).song
    const last = lifted.sections.map((section) => section.kind).lastIndexOf('chorus')
    expect(lifted.sections[last].lift).toBe(true)
    expect(lifted.sections.filter((section) => section.lift)).toHaveLength(1)
    expect(applyEdits(lifted, [{ type: 'set_lift', on: false }]).song.sections.some((section) => section.lift)).toBe(false)
  })

  it('marks lifted sections on the conductor tick', async () => {
    const { SongConductor } = await import('./player')
    const { applyEdits, emptySong } = await import('./edit')
    const { song } = applyEdits(emptySong(), [{ type: 'new_song', genre: 'post-punk' }, { type: 'song_kit', fresh: true }])
    const conductor = new SongConductor(() => song)
    const lifts = Array.from({ length: 32 * 16 }, () => conductor.tick().lift)
    expect(lifts.slice(0, 16).some(Boolean)).toBe(false)
    expect(lifts.at(-1)).toBe(true)
  })
})

describe('Fret words for the new effects', () => {
  it('understands lifts, compression and dub echo', async () => {
    const { respondSong } = await import('../assistant/songBrain')
    const { applyEdits, emptySong } = await import('./edit')
    const base = applyEdits(emptySong(), [{ type: 'new_song', genre: 'post-punk' }]).song
    expect(respondSong('lift the last chorus', base).edits.some((edit) => edit.type === 'set_lift')).toBe(true)
    const { designPatch } = await import('./sound')
    expect(designPatch('compressed guitar with a dub echo', base.sounds.lead, 'lead')?.patch.compress).toBeGreaterThan(0)
    expect(designPatch('compressed guitar with a dub echo', base.sounds.lead, 'lead')?.patch.delayTone).toBeLessThan(0.5)
  })
})

describe('the guitar in a song kit', () => {
  it('sends "the guitar" to the guitar answer on the lead', async () => {
    const { applyEdits, emptySong } = await import('./edit')
    const { song } = applyEdits(emptySong(), [{ type: 'new_song', genre: 'post-punk' }, { type: 'song_kit', fresh: true }])
    const reply = respondSong('make the guitar compressed with a dub echo', song)
    expect(reply.edits.find((edit) => edit.type === 'design_sound')).toMatchObject({ part: 'lead' })
    expect(reply.edits.some((edit) => edit.type === 'parts')).toBe(false)
  })
})
