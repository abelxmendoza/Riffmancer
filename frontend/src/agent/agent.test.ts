import { readFileSync } from 'node:fs'
import { deflateSync, strFromU8, strToU8 } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASK_FRET_EVENT, registerStudioHandler, registerStudioView, type StudioAction, type StudioView } from '../assistant/bus'
import { addBot, clearMessages } from '../assistant/fretChat'
import { routeFromHash } from '../lib/route'
import { hasSpareDraft, loadDraft, onDraftArrival, receiveDraft, swapSpareDraft } from '../studio/songDraft'
import { ASSISTANTS } from './assistants'
import { AGENT_GUIDE } from './guide'
import { callPageTool, PAGE_TOOLS, startsMic } from './pageTools'
import { cleanSong, songFromHash, songLink } from './songLink'

const pack = (value: unknown) => btoa(strFromU8(deflateSync(strToU8(JSON.stringify(value))), true)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const hashOf = (link: string) => link.slice(link.indexOf('#'))
const skill = `---
name: riffmancer
description: Use when someone wants to make a song with Suno and sing or play it themselves in Riffmancer, or asks for help with riffmancer.vercel.app.
---

${AGENT_GUIDE}`

describe('song links', () => {
  it('carry a song there and back, accents and all', () => {
    const song = { title: 'Niebla', style: 'post-punk', lyrics: '[Verse 1]\n¿Quién está ahí? 💀', genre: 'post-punk' }
    expect(songFromHash(hashOf(songLink(song)))).toEqual(song)
    expect(routeFromHash(hashOf(songLink(song)))).toBe('studio')
  })
  it('ignore anything broken, empty or huge', () => {
    for (const hash of ['', '#/studio', '#/studio?song=', '#/studio?song=not-a-song', `#/studio?song=${pack({ title: 'no words' })}`, `#/studio?song=${pack(null)}`, `#/studio?song=${pack({ lyrics: 'a'.repeat(5_000_000) })}`, `#/create?song=${pack({ lyrics: 'la' })}`]) expect(songFromHash(hash)).toBeUndefined()
  })
  it('keep only known text fields', () => {
    expect(cleanSong({ lyrics: ' la ', title: 4, extra: 'x' })).toEqual({ lyrics: 'la' })
  })
})

describe('a song from an AI', () => {
  beforeEach(() => window.localStorage.clear())
  it('sets a different draft aside and can swap it back', () => {
    receiveDraft({ lyrics: 'mine', title: 'Mine' }, 'ska')
    expect(hasSpareDraft()).toBe(false)
    expect(receiveDraft({ lyrics: 'theirs' }, 'ska')).toBe(true)
    expect(loadDraft('ska').lyrics).toBe('theirs')
    expect(swapSpareDraft('ska').title).toBe('Mine')
    expect(swapSpareDraft('ska').lyrics).toBe('theirs')
  })
  it('waits for the setup screen when it isn’t open yet', () => {
    receiveDraft({ lyrics: 'la' }, 'ska')
    const tell = vi.fn()
    onDraftArrival(tell)()
    expect(tell).toHaveBeenCalledTimes(1)
    onDraftArrival(tell)()
    expect(tell).toHaveBeenCalledTimes(1)
  })
})

describe('the page tools', () => {
  let view: StudioView
  let did: StudioAction[]
  let undo: (() => void)[]
  beforeEach(() => {
    window.localStorage.clear()
    clearMessages()
    window.location.hash = '#/studio'
    did = []
    view = { loaded: true, song: 'Test', settingUp: false, lines: [{ words: 'one', at: 1 }, { words: 'two', at: 4 }], takes: 2, playing: false, recording: false }
    undo = [registerStudioView(() => view), registerStudioHandler((action) => { did.push(action); if (action.type === 'vocal') addBot('Done.', { list: ['a detail'] }) })]
  })
  afterEach(() => undo.forEach((stop) => stop()))

  it('have clear names, descriptions and closed inputs', () => {
    expect(new Set(PAGE_TOOLS.map((tool) => tool.name)).size).toBe(PAGE_TOOLS.length)
    for (const tool of PAGE_TOOLS) {
      expect(tool.name).toMatch(/^[a-z_]+$/)
      expect(tool.description.length).toBeGreaterThan(20)
      expect(tool.inputSchema.additionalProperties).toBe(false)
    }
    expect(PAGE_TOOLS.some((tool) => /record/.test(tool.name))).toBe(false)
  })
  it('say what comes next', async () => {
    const next = async () => (await callPageTool('get_status') as { next: string }).next
    expect(await next()).toMatch(/pick_best_takes.*finish_vocal/)
    view = { ...view, takes: 0 }
    expect(await next()).toMatch(/person’s/)
    view = { ...view, takes: 1, finish: 'medium' }
    expect(await next()).toMatch(/export_audio/)
    view = { ...view, song: undefined }
    expect(await next()).toMatch(/set_up_song/)
  })
  it('run through the same bus as Fret and pass on his answer', async () => {
    expect(await callPageTool('finish_vocal', { amount: 'light' })).toEqual({ said: ['Done.\n- a detail'] })
    expect(await callPageTool('change_line', { line: 2, words: 'new' })).toHaveProperty('said')
    expect(did).toEqual([{ type: 'vocal', ask: { kind: 'finish', amount: 'light' } }, { type: 'vocal', ask: { kind: 'words', line: 1, to: 'new' } }])
  })
  it('set up a song, and say so when Suno would refuse it', async () => {
    expect(await callPageTool('set_up_song', { title: 'T', style: 's', lyrics: '[Verse 1]\nla' })).toMatchObject({ ready: true })
    expect(did).toContainEqual({ type: 'newSong' })
    expect(await callPageTool('get_suno_steps')).toContain('ask me before you press Create')
    expect(await callPageTool('set_up_song', { title: 'T', style: 's'.repeat(1001), lyrics: 'la' })).toMatchObject({ error: expect.stringContaining('Too long for Suno') })
  })
  it('never turn on the microphone', async () => {
    const heard = vi.fn()
    window.addEventListener(ASK_FRET_EVENT, heard)
    for (const request of ['sing this line again', 'record my guitar', 'redo line 3', 'start recording', 'beatbox a beat', 'check my mic', 'take the wheel: sing it']) {
      expect(startsMic(request), request).toBe(true)
      expect(await callPageTool('ask_fret', { request })).toHaveProperty('error')
    }
    window.removeEventListener(ASK_FRET_EVENT, heard)
    expect(heard).not.toHaveBeenCalled()
    for (const request of ['clean up my vocals', 'take the hum out', 'less reverb', 'listen to my take', 'clean up my recording', 'make a dark post punk song']) expect(startsMic(request), request).toBe(false)
  })
  it('stay out of the way while the person is recording, and explain mistakes', async () => {
    expect(await callPageTool('change_line', { line: 9, words: 'x' })).toEqual({ error: 'Lines go from 1 to 2.' })
    expect(await callPageTool('nope')).toHaveProperty('error')
    view = { ...view, recording: true }
    expect(await callPageTool('playback', { action: 'play' })).toHaveProperty('error')
    expect(await callPageTool('export_audio', { what: 'stems' })).toHaveProperty('error')
    expect(did).toEqual([])
  })
})

describe('what AIs read', () => {
  it('is the same text everywhere', () => {
    expect(readFileSync('public/llms.txt', 'utf8')).toBe(AGENT_GUIDE)
    expect(readFileSync('../plugins/riffmancer/skills/riffmancer/SKILL.md', 'utf8')).toBe(skill)
  })
  it('only names tools that exist', () => {
    const names = [...PAGE_TOOLS.map((tool) => tool.name), 'prepare_song']
    for (const [, name] of AGENT_GUIDE.matchAll(/\b([a-z]+(?:_[a-z]+)+)\b/g)) expect(names).toContain(name)
  })
  it('opens each assistant, and leaves long prompts to the clipboard', () => {
    expect(ASSISTANTS.map((ai) => ai.open('hi & bye'))).toEqual(['https://claude.ai/new?q=hi%20%26%20bye', 'https://chatgpt.com/?q=hi%20%26%20bye', 'https://muse.ai/'])
    expect(ASSISTANTS[0].open('x'.repeat(9000))).toBe('https://claude.ai/new')
  })
})
