import { describe, expect, it } from 'vitest'
import { addPass, dropTake, dropTakeFromLine, toggleLineShortlist, useLineShortlist, placeLine, bestTake, coverage, dropUnused, lineWindows, moveTake, oldWords, passesOf, pickLines, playingTake, scoreLine, takesOfLine } from './bestLines'
import { activeTake, addVocalTrack, audioIdsIn, changeTake, clipEnd, createProject, updateTrack, type LineScore, type Pass, type Track } from './project'
import { hearVoice } from './vocalCheck'
import type { VoiceNote } from './voiceNotes'

const RATE = 16000
const MELODY: VoiceNote[] = [[1, 1.8, 57], [1.9, 2.8, 60], [4, 4.8, 62], [4.9, 6, 59], [8, 9.5, 55]]
const TIMES = [1, 4, 8]
const LINES = ['first line here', 'second line there', 'third one']
const windows = lineWindows(TIMES, MELODY, 12)
const song = { windows, lines: LINES }

/** A plain voice on the melody; `off` moves a line's pitch or timing, or leaves it out. */
function sing(off: Record<number, { cents?: number; late?: number; quiet?: boolean }> = {}): Float32Array {
  const out = new Float32Array(RATE * 11)
  for (const [from, to, midi] of MELODY) {
    const how = off[TIMES.filter((time) => time <= from).length - 1] ?? {}
    if (how.quiet) continue
    const hz = 440 * 2 ** ((midi + (how.cents ?? 0) / 100 - 69) / 12)
    for (let i = Math.round((from + (how.late ?? 0)) * RATE); i < (to + (how.late ?? 0)) * RATE; i++) for (let h = 1; h <= 8; h++) out[i] += (0.3 * Math.sin((2 * Math.PI * hz * h * i) / RATE)) / (h * 1.5)
  }
  let seed = 7
  return out.map((value) => { seed = (seed * 16807) % 2147483647; return value + (seed / 2147483647 - 0.5) * 0.0006 })
}
let clockNow = 1
const pass = (id: string, start: number, duration: number, extra: Partial<Pass> = {}): Pass => ({ start, take: { id, audioId: `audio-${id}`, duration, name: id, createdAt: clockNow++ }, ...extra })
const scored = (base: Pass, points: Record<number, number>): Pass => {
  const scores: Record<number, LineScore> = {}
  for (const [line, value] of Object.entries(points)) {
    const window = windows[Number(line)]
    scores[Number(line)] = { key: [base.take.audioId, base.start.toFixed(2), window.from.toFixed(2), window.to.toFixed(2)].join('|'), points: value, sung: 1 }
  }
  return { ...base, scores }
}
const empty = (): Track => { const { tracks } = addVocalTrack(createProject('post-punk'), 'lead'); return { ...tracks.at(-1)!, clips: [] } }
const playing = (track: Track) => windows.map((window) => playingTake(track.clips, window))

describe('lineWindows', () => {
  it('gives each line its breath and sits edge to edge', () => {
    expect(windows.map((window) => window.from)).toEqual([1, 4, 8])
    expect(windows[0]).toMatchObject({ start: 0, to: 2.8 })
    expect(windows[1].start).toBeCloseTo(3.6)
    expect(windows[0].end).toBe(windows[1].start)
    expect(windows[2].end).toBe(12)
  })
})

describe('scoreLine', () => {
  const full = pass('a', 0, 11)
  const judge = (off: Parameters<typeof sing>[0]) => { const heard = hearVoice(sing(off), RATE); return windows.map((window) => scoreLine(heard, full, window, MELODY)) }
  const good = judge({})
  it('likes a line sung on the melody', () => {
    for (const score of good) { expect(score.points).toBeGreaterThan(90); expect(score.inTune).toBeGreaterThan(0.9) }
  })
  it('hears which line went wrong, and how', () => {
    const [flat, late, missing] = judge({ 0: { cents: -100 }, 1: { late: 0.2 }, 2: { quiet: true } })
    expect(flat.points).toBeLessThan(good[0].points - 20)
    expect(late.late).toBeCloseTo(0.2, 1)
    expect(late.points).toBeLessThan(good[1].points - 10)
    expect(missing.sung).toBeLessThan(0.2)
    expect(missing.points).toBeLessThan(25)
  })
  it('scores a pass that started later in the song', () => {
    const start = 3
    const heard = hearVoice(sing({}).subarray(start * RATE), RATE)
    expect(scoreLine(heard, pass('b', start, 8), windows[1], MELODY).points).toBeGreaterThan(90)
  })
})

describe('putting the best lines together', () => {
  it('a new take replaces the old one on the lines it sings, and the old one is kept', () => {
    const one = addPass(empty(), scored(pass('one', 0, 11), { 0: 90, 1: 40, 2: 70 }), song)
    expect(one.clips).toHaveLength(1)
    const two = addPass(one, scored(pass('two', 0, 11), { 0: 50, 1: 88, 2: 69 }), song)
    expect(playing(two)).toEqual(['two', 'two', 'two'])
    expect(passesOf(two)).toHaveLength(2)
    // Asking for the best lines puts the better take back on each line.
    const best = pickLines({ ...two, picks: undefined }, song)
    expect(playing(best)).toEqual(['one', 'two', 'two'])
    expect(best.clips).toHaveLength(2)
    // The song still lines up: every clip plays its audio where it was sung.
    for (const clip of best.clips) expect(clip.start - clip.offset).toBeCloseTo(0)
    expect(clipEnd(best.clips[0]) - best.clips[1].start).toBeCloseTo(0.03)
  })
  it('keeps a line you picked yourself, until you pick again', () => {
    let track = addPass(empty(), scored(pass('one', 0, 11), { 0: 30, 1: 30, 2: 30 }), song)
    track = addPass(track, scored(pass('two', 0, 11), { 0: 90, 1: 90, 2: 90 }), song)
    track = pickLines({ ...track, picks: { 1: 'one' } }, song, [1])
    expect(playing(track)).toEqual(['two', 'one', 'two'])
    expect(playing(pickLines(track, song))).toEqual(['two', 'one', 'two'])
    track = pickLines({ ...track, picks: undefined }, song)
    expect(playing(track)).toEqual(['two', 'two', 'two'])
    expect(track.clips).toHaveLength(1)
  })
  it('redoing one line only touches that line', () => {
    const track = addPass(empty(), scored(pass('one', 0, 11), { 0: 80, 1: 40, 2: 80 }), song)
    const redone = addPass(track, scored(pass('again', 2.5, 6, { only: 1 }), { 1: 95 }), song)
    expect(playing(redone)).toEqual(['one', 'again', 'one'])
    expect(redone.clips.filter((clip) => activeTake(clip).id === 'again')).toHaveLength(1)
  })
  it('a redo stopped early changes nothing that plays, but is kept', () => {
    const track = addPass(empty(), scored(pass('one', 0, 11), { 0: 80, 1: 40, 2: 80 }), song)
    for (const length of [0.8, 2]) {
      const redone = addPass(track, pass('short', 2.5, length, { only: 1 }), song)
      expect(redone.clips).toEqual(track.clips)
      expect(passesOf(redone)).toHaveLength(2)
    }
  })
  it('knows old words even when the new ones are sung elsewhere', () => {
    const before = pass('before', 0, 11, { words: { ...LINES } })
    expect(oldWords(before, 0, [LINES[1], LINES[1], LINES[2]], { 0: LINES[0] })).toBe(true)
    expect(oldWords(before, 1, [LINES[1], LINES[1], LINES[2]], { 0: LINES[0] })).toBe(false)
  })
  it('keeps what was sung outside the lines', () => {
    const track = addPass(empty(), pass('half', 4.9, 1), song)
    expect(track.clips).toHaveLength(1)
    expect(track.clips[0]).toMatchObject({ start: 4.9 })
  })
  it('replaces the part it was sung over when the song has no words', () => {
    const bare = { windows: [], lines: [] }
    const track = addPass(addPass(empty(), pass('one', 0, 10), bare), pass('two', 4, 2), bare)
    expect(track.clips.map((clip) => activeTake(clip).id)).toEqual(['one', 'two', 'one'])
    expect(passesOf(track)).toHaveLength(2)
  })
  it('counts takes from sessions saved before takes were kept', () => {
    const old = { ...empty(), clips: [{ id: 'c', start: 2, offset: 2, takes: [pass('old', 0, 11).take], activeTakeId: 'old' }] }
    expect(passesOf(old)).toMatchObject([{ start: 0, take: { id: 'old' } }])
  })
  it('prefers a take of the new words, however good the old one was', () => {
    const was = { 1: 'second line there' }
    const lines = ['first line here', 'brand new words', 'third one']
    const before = scored(pass('before', 0, 11), { 1: 99 })
    const after = scored(pass('after', 0, 11, { words: { 0: lines[0], 1: lines[1], 2: lines[2] } }), { 1: 50 })
    expect(oldWords(before, 1, lines, was)).toBe(true)
    expect(oldWords(before, 0, lines, was)).toBe(false)
    expect(bestTake(takesOfLine([before, after], 1, windows[1], lines, was))?.pass).toBe(after)
    // With nothing newer, the old one still plays.
    expect(bestTake(takesOfLine([before], 1, windows[1], lines, was))?.pass).toBe(before)
  })
  it('moves a take in time wherever it plays', () => {
    const track = addPass(addPass(empty(), scored(pass('one', 0, 11), { 0: 90, 1: 40, 2: 90 }), song), scored(pass('two', 0, 11), { 0: 40, 1: 90, 2: 40 }), song)
    const moved = moveTake(track, 'two', -0.1)
    const clip = moved.clips.find((other) => activeTake(other).id === 'two')!
    expect(clip.start - clip.offset).toBeCloseTo(-0.1)
    expect(clip.start).toBeCloseTo(track.clips.find((other) => activeTake(other).id === 'two')!.start)
    expect(passesOf(moved).find((other) => other.take.id === 'two')!.start).toBeCloseTo(-0.1)
  })
  it('never loses the audio of a take that is waiting', () => {
    let project = addVocalTrack(createProject('post-punk'), 'lead')
    const id = project.tracks.at(-1)!.id
    const { clips, passes } = addPass(addPass(empty(), scored(pass('one', 0, 11), { 0: 10, 1: 10, 2: 10 }), song), scored(pass('two', 0, 11), { 0: 90, 1: 90, 2: 90 }), song)
    project = updateTrack(project, id, { clips, passes })
    expect([...audioIdsIn(project)]).toEqual(expect.arrayContaining(['audio-one', 'audio-two']))
    const cleaned = changeTake(project, 'one', (take) => ({ ...take, audioId: 'clean', original: take.audioId }))
    expect([...audioIdsIn(cleaned)]).toEqual(expect.arrayContaining(['audio-one', 'clean']))
    expect(dropUnused(cleaned.tracks.at(-1)!).passes).toHaveLength(1)
  })
  it('only counts a take that holds most of the line', () => {
    expect(coverage(pass('x', 5, 1), windows[1])).toBeLessThan(0.6)
    expect(takesOfLine([pass('x', 5, 1)], 1, windows[1])).toHaveLength(0)
  })
})

describe('take review', () => {
  it('shortlists multiple takes without changing the comp or losing recordings', () => {
    const a = scored(pass('a', 0, 11), { 0: 80 })
    const b = scored(pass('b', 0, 11), { 0: 95 })
    const track = pickLines({ ...empty(), passes: [a, b], picks: { 0: 'a' } }, song)
    const marked = toggleLineShortlist(toggleLineShortlist(track, 0, 'a'), 0, 'b')
    expect(playing(marked)[0]).toBe('a')
    expect(marked.lineShortlist?.[0]).toEqual(['a', 'b'])
    const comp = useLineShortlist(marked, song)
    expect(comp.picks?.[0]).toBe('b')
    expect(passesOf(comp)).toHaveLength(2)
    expect(passesOf(dropUnused(comp))).toHaveLength(2)
    expect(toggleLineShortlist(marked, 0, 'a').lineShortlist?.[0]).toEqual(['b'])
  })
  it('keeps partial punches available and preserves audio before the punch', () => {
    const a = pass('a', 0, 11)
    const b = pass('b', 5.5, 0.6, { only: 1 })
    const track = pickLines({ ...empty(), passes: [a] }, song)
    expect(takesOfLine([b], 1, windows[1])).toHaveLength(1)
    expect(takesOfLine([b], 0, windows[0])).toHaveLength(0)
    const clips = placeLine(track.clips, windows[1], b)
    expect(playingTake(clips, windows[0])).toBe('a')
    expect(clips.some((clip) => activeTake(clip).id === 'a' && clip.start < 5.5)).toBe(true)
    expect(clips.some((clip) => activeTake(clip).id === 'b')).toBe(true)
  })
  it('keeps a manual selection when a new pass arrives', () => {
    const a = pass('a', 0, 11)
    const b = pass('b', 0, 11, { only: 0 })
    const track = pickLines({ ...empty(), passes: [a], picks: { 0: 'a' } }, song)
    const next = addPass(track, b, song)
    expect(playing(next)[0]).toBe('a')
    expect(passesOf(next)).toHaveLength(2)
  })
  it('deletes a take from one line and plays the next best take there', () => {
    const a = scored(pass('a', 0, 11), { 0: 70, 1: 70, 2: 70 })
    const b = scored(pass('b', 0, 11), { 0: 90, 1: 90, 2: 90 })
    const track = toggleLineShortlist(pickLines({ ...empty(), passes: [a, b], picks: { 1: 'b' } }, song), 1, 'b')
    expect(playing(track)).toEqual(['b', 'b', 'b'])
    const next = dropTakeFromLine(track, 1, 'b', song)
    expect(playing(next)).toEqual(['b', 'a', 'b'])
    expect(takesOfLine(passesOf(next), 1, windows[1]).map(({ pass }) => pass.take.id)).toEqual(['a'])
    expect(takesOfLine(passesOf(next), 0, windows[0])).toHaveLength(2)
    expect(next.picks).toBeUndefined()
    expect(next.lineShortlist).toBeUndefined()
  })
  it('leaves a line quiet when its only take is deleted from it', () => {
    const track = pickLines({ ...empty(), passes: [pass('a', 0, 11)] }, song)
    expect(playing(dropTakeFromLine(track, 2, 'a', song))).toEqual(['a', 'a', undefined])
  })
  it('deletes a whole take everywhere', () => {
    const a = scored(pass('a', 0, 11), { 0: 70, 1: 70, 2: 70 })
    const b = scored(pass('b', 0, 11), { 0: 90, 1: 90, 2: 90 })
    const track = pickLines({ ...empty(), passes: [a, b] }, song)
    const next = dropTake(track, 'b', song)
    expect(passesOf(next).map((one) => one.take.id)).toEqual(['a'])
    expect(playing(next)).toEqual(['a', 'a', 'a'])
    expect(next.clips.some((clip) => clip.takes.some((take) => take.id === 'b'))).toBe(false)
  })
})
