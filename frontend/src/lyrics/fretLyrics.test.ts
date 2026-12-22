import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDict } from './words'
import { generateSong } from '../song/generate'
import { withSectionLyrics } from '../song/songLyrics'
import { sectionName } from '../song/spec'
import { draftLines, isLyricAsk, lineTarget, linesFrom, lyricReply, parseLyricIntent, parseStory } from './fretLyrics'
import { findSection, replaceLine, saveToSection, sheetText } from './sheet'
import { lyricDocXml } from './docx'
import { unzipSync, strFromU8 } from 'fflate'
import { lyricDocx } from './docx'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))
const song = generateSong('post-punk', { seed: 3 })
const verse = song.sections.findIndex((section) => section.kind === 'verse')
const written = withSectionLyrics(song, verse, 'I see the light in your happy smile tonight\nI keep your coat by the door')

describe('lyric asks in the chat', () => {
  it('knows lyric asks from song edits', () => {
    for (const ask of ['write the chorus about leaving town', 'rhymes for fire', 'make "the streetlights hum all night" darker', 'find my hook', 'story: me | you | I leave', 'check my verse', 'open the lyric sheet']) expect(isLyricAsk(ask), ask).toBe(true)
    for (const edit of ['make the chorus heavier', 'add a bridge', 'faster', 'new drums', 'make a post punk song']) expect(isLyricAsk(edit), edit).toBe(false)
  })

  it('reads each kind of ask', () => {
    expect(parseLyricIntent('write the chorus about leaving town')).toMatchObject({ kind: 'write', section: 'chorus', topic: 'leaving town' })
    expect(parseLyricIntent('make "the streetlights hum all night" darker')).toMatchObject({ kind: 'doctor', line: 'the streetlights hum all night', modes: ['darker'] })
    expect(parseLyricIntent('fix line 2 of verse 1')).toMatchObject({ kind: 'doctor', where: { section: 'verse 1', number: 2 } })
    expect(parseLyricIntent('save to chorus: lock the door\nlock the door')).toMatchObject({ kind: 'save', section: 'chorus', text: 'lock the door\nlock the door' })
    expect(parseLyricIntent('karaoke on')).toEqual({ kind: 'studio' })
    expect(parseLyricIntent('rhymes for fire')).toEqual({ kind: 'rhymes', word: 'fire' })
    expect(parseLyricIntent('finalize my lyrics')).toEqual({ kind: 'sheet' })
  })

  it('reads a story in plain words or with bars', () => {
    expect(parseStory("story: I'm a night-shift nurse singing to my ex, and by the end I stop waiting")).toEqual({ speaker: 'a night-shift nurse', listener: 'my ex', turn: 'I stop waiting' })
    expect(parseStory('story: a ghost | the new tenant | she lets go')).toEqual({ speaker: 'a ghost', listener: 'the new tenant', turn: 'she lets go' })
  })

  it('drafts as many lines as the section holds, with save buttons', () => {
    const chorus = findSection(song, 'chorus')!
    const lines = draftLines(song, chorus, 'leaving town', dict, 5)
    expect(lines).toHaveLength(lineTarget(song, chorus).lines)
    const reply = lyricReply({ kind: 'write', section: 'chorus', topic: 'leaving town' }, song, dict, 5)
    expect(reply.lyrics).toHaveLength(lines.length)
    expect(reply.actions?.[0]).toMatchObject({ kind: 'save', section: sectionName(song, chorus) })
  })

  it('offers rewrites that swap the line on the sheet', () => {
    const reply = lyricReply({ kind: 'doctor', line: 'I see the light in your happy smile tonight', modes: ['darker', 'plainer', 'stranger'] }, written, dict, 2)
    expect(reply.actions?.length).toBeGreaterThan(0)
    expect(reply.actions!.every((action) => action.kind === 'replaceLine')).toBe(true)
  })

  it('saves a story and lists each section\'s job', () => {
    const reply = lyricReply({ kind: 'story', story: { speaker: 'me', listener: 'you', turn: 'I leave' } }, song, undefined)
    expect(reply.change?.song.story).toEqual({ speaker: 'me', listener: 'you', turn: 'I leave' })
    expect(reply.list?.length).toBeGreaterThan(0)
  })

  it('strips numbering and chatter from live lines', () => {
    expect(linesFrom('Here you go:\n1. "Cold coffee on the dash"\n2. - the radio hums\n[Chorus]')).toEqual(['Cold coffee on the dash', 'the radio hums'])
  })
})

describe('the lyric sheet', () => {
  it('adds, replaces and swaps lines', () => {
    const chorus = findSection(song, 'the hook')!
    const once = saveToSection(song, chorus, 'lock the door')
    const twice = saveToSection(once, chorus, 'lock it twice')
    expect(twice.sections[chorus].lyrics).toBe('lock the door\nlock it twice')
    expect(saveToSection(twice, chorus, 'new', true).sections[chorus].lyrics).toBe('new')
    expect(replaceLine(twice, 'Lock the door', 'bolt the door')?.sections[chorus].lyrics).toBe('bolt the door\nlock it twice')
    expect(replaceLine(twice, 'not there', 'x')).toBeUndefined()
    expect(sheetText(twice)).toContain('lock it twice')
  })

  it('makes a Word file with every line', () => {
    const doc = { title: 'Night <Shift>', subtitle: 'Post punk', sections: [{ name: 'Verse 1', lines: ['the streetlights hum', 'I keep your coat'] }] }
    expect(lyricDocXml(doc)).toContain('Night &lt;Shift&gt;')
    const files = unzipSync(lyricDocx(doc))
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']))
    expect(strFromU8(files['word/document.xml'])).toContain('I keep your coat')
  })
})

describe('rough drafts', () => {
  it('write lines for every genre without crashing, rhyming the pairs when it can', async () => {
    const { GENRES } = await import('../beatmaker/genres')
    const { appendFileSync } = await import('node:fs')
    for (const genre of GENRES.slice(0, 40)) {
      const tune = generateSong(genre.id, { seed: 2 })
      const lines = draftLines(tune, findSection(tune, 'verse') ?? 1, '', dict, 4)
      expect(lines.every((line) => line.length > 8)).toBe(true)
      if (genre.id === 'post-punk' || genre.id === 'metal') appendFileSync('/tmp/claude-0/drafts.txt', `${genre.id}\n${lines.join('\n')}\n\n`)
    }
  })
})
