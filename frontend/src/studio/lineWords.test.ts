import { describe, expect, it } from 'vitest'
import { changeLines, findLine, lineIdeas, linePrompt, sameLines, setLineWords } from './lineWords'
import { createProject, emptyLyrics } from './project'
import { parseVocalAsk } from './vocalCheck'

const TEXT = '[Verse]\nPaper boats on the kitchen floor\nI count them twice\n\n[Chorus]\nHold the light, hold it higher\nPaper boats on the kitchen floor'
const LINES = ['Paper boats on the kitchen floor', 'I count them twice', 'Hold the light, hold it higher', 'Paper boats on the kitchen floor']
const project = () => ({ ...createProject('post-punk'), sing: {}, lyrics: { ...emptyLyrics(), text: TEXT, times: [1, 4, null, 12] } })

describe('changing a line', () => {
  it('changes just that line and keeps the sections', () => {
    expect(changeLines(TEXT, [1], ' I fold   them twice ')).toBe(TEXT.replace('I count them twice', 'I fold them twice'))
    expect(changeLines(TEXT, [3], 'Gone')?.split('\n').at(-1)).toBe('Gone')
    expect(changeLines(TEXT, [3], 'Gone')).toContain('[Verse]\nPaper boats')
  })
  it('refuses words that would stop being a line', () => {
    for (const words of ['', '  ', '[Bridge]', 'chorus', '(oh yeah)']) expect(changeLines(TEXT, [1], words)).toBeUndefined()
  })
  it('keeps every time, remembers the original, and forgets it when it’s put back', () => {
    const times = [1, 4, 8, 12]
    const changed = setLineWords(project(), [0, 3], 'Paper planes', LINES, times)!
    expect(changed.lyrics!.times).toEqual(times)
    expect(changed.sing!.was).toEqual({ 0: LINES[0], 3: LINES[3] })
    const again = setLineWords(changed, [0], 'Glass boats', ['Paper planes', ...LINES.slice(1, 3), 'Paper planes'], times)!
    expect(again.sing!.was![0]).toBe(LINES[0])
    expect(setLineWords(again, [0], LINES[0], ['Glass boats', ...LINES.slice(1)], times)!.sing!.was).toEqual({ 3: LINES[3] })
  })
  it('finds repeats and half-remembered lines', () => {
    expect(sameLines(LINES, 0)).toEqual([3])
    expect(findLine(LINES, 'count them twice')).toBe(1)
    expect(findLine(LINES, 'something else entirely')).toBeUndefined()
  })
})

describe('ideas', () => {
  const off = (async () => new Response(JSON.stringify({ live: false }))) as typeof fetch
  it('swaps words on this device when live AI is off, and says so', async () => {
    const { ideas, live } = await lineIdeas('We run until the morning light', { lyrics: '', genre: 'post-punk' }, off)
    expect(live).toBe(false)
    expect(ideas.length).toBeGreaterThan(0)
    expect(ideas.map((idea) => idea.text)).not.toContain('We run until the morning light')
  })
  it('uses live AI when it’s on', async () => {
    const on = (async (_url: string, init?: RequestInit) => new Response(JSON.stringify(init?.method === 'POST' ? { answer: '{"darker":"We hide until the light","plainer":"We run till dawn","stranger":"We run on borrowed light"}' } : { live: true }))) as unknown as typeof fetch
    expect(await lineIdeas('We run until the morning light', { lyrics: '' }, on)).toMatchObject({ live: true, ideas: [{ text: 'We hide until the light' }, {}, {}] })
  })
  it('writes a prompt that marks the right one of two same lines', () => {
    expect(linePrompt(LINES, 3)).toMatch(/ {2}Hold the light, hold it higher\n> Paper boats/)
  })
})

describe('asking Fret about a line', () => {
  it.each([
    ['change line 4 to "we never slept"', { kind: 'words', line: 3, to: 'we never slept' }],
    ['I don’t like this line', { kind: 'words' }],
    ["i don't like this line", { kind: 'words' }],
    ['rewrite this line', { kind: 'words' }],
    ['give me ideas for line two', { kind: 'words', line: 1 }],
    ['change "count them twice" to "lose them twice"', { kind: 'words', find: 'count them twice', to: 'lose them twice' }],
    ['change this line to something darker', { kind: 'words' }],
    ['i want to change the lyrics', { kind: 'words' }],
    ['sing this line again', { kind: 'redo' }],
    ['redo line 3', { kind: 'redo', line: 2 }],
    ['pick my best takes', { kind: 'best' }],
    ['use the best take of each line', { kind: 'best' }],
    ['show my takes', { kind: 'lines' }],
    ['clean up my vocals', { kind: 'fix', fix: 'all' }],
    ['line up my timing', { kind: 'fix', fix: 'timing' }],
    ['fix the timing', { kind: 'fix', fix: 'timing' }],
  ])('%s', (text, ask) => expect(parseVocalAsk(text)).toEqual(ask))
  it('leaves other lyric jobs alone', () => {
    expect(parseVocalAsk('make my lyrics darker')).toBeUndefined()
    expect(parseVocalAsk('write a chorus about rain')).toBeUndefined()
  })
})
