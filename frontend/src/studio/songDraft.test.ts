// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { assistantPrompt, emptyDraft, loadDraft, readSongReply, saveDraft, songPrompt } from './songDraft'

describe('readSongReply', () => {
  it('reads the layout the prompt asks for', () => {
    const song = readSongReply('TITLE: Paper Lanterns\nSTYLE: darkwave, 118 BPM, baritone\nEXCLUDE: trap, EDM\nLYRICS:\n[Verse 1]\nLights along the water\nTitle of nothing\n\n[Chorus]\nLet them burn')
    expect(song).toEqual({ title: 'Paper Lanterns', style: 'darkwave, 118 BPM, baritone', exclude: 'trap, EDM', lyrics: '[Verse 1]\nLights along the water\nTitle of nothing\n\n[Chorus]\nLet them burn' })
  })

  it('reads markdown headings, bold and code blocks', () => {
    const song = readSongReply('# **Paper Lanterns**\n\n## Suno Style Prompt\n\n```\ncold synths, female alto\n```\n\n## Lyrics\n\n**[Verse 1]**\\\nLights along the water\\\nNobody home\n\n## Settings\n\n* Weirdness: 40')
    expect(song.title).toBe('Paper Lanterns')
    expect(song.style).toBe('cold synths, female alto')
    expect(song.lyrics).toBe('[Verse 1]\nLights along the water\nNobody home')
  })

  it('keeps sung lines that start with a label word', () => {
    const song = readSongReply('TITLE: A\nLYRICS:\n[Verse 1]\nStyle is all you had\nNote the time I left\nLyrics on the wall')
    expect(song.lyrics.split('\n')).toHaveLength(4)
  })

  it('takes plain text as the lyrics', () => {
    expect(readSongReply('[Verse 1]\nLights along the water').lyrics).toBe('[Verse 1]\nLights along the water')
  })

  it('reads its own prompt layout back', () => {
    expect(readSongReply(songPrompt('x', 'Darkwave').split('nothing before or after it:')[1]).title).toBe('the song title')
  })
})

describe('the draft', () => {
  beforeEach(() => window.localStorage.clear())
  it('survives a reload', () => {
    const draft = { ...emptyDraft('darkwave'), title: 'Paper Lanterns', lyrics: 'la' }
    saveDraft(draft)
    expect(loadDraft('ska')).toEqual(draft)
  })
  it('ignores a broken one', () => {
    window.localStorage.setItem('riffmancer.songDraft', '{nope')
    expect(loadDraft('ska')).toEqual(emptyDraft('ska'))
  })
  it('makes the Claude instructions stop before spending credits', () => {
    const text = assistantPrompt({ ...emptyDraft('ska'), lyrics: '[Verse 1]\nla' })
    expect(text).toMatch(/ask me before you create it/)
    expect(text).toContain('[Verse 1]\nla')
  })
})

describe('making it with one button', () => {
  it('takes the press as the yes for one creation, and still asks before stems', () => {
    const text = assistantPrompt({ ...emptyDraft('ska'), title: 'Niebla', lyrics: 'la' }, true)
    expect(text).toContain('create it once')
    expect(text).not.toContain('Stop and ask me before you create it')
    expect(text).toContain('ask me once before you split')
    expect(text).toContain('Niebla - With Vocals.wav')
    expect(text).toContain("Don't publish anything")
  })
})
