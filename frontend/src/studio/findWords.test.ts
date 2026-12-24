import { afterEach, describe, expect, it, vi } from 'vitest'
import { findWords, wordsFromBox } from './findWords'

const SUNG = '11111111-2222-4333-8444-555555555555', BARE = '99999999-2222-4333-8444-555555555555'
const song = (name: string, id: string) => new File([`RIFF made with suno; id=${id}\0`], name)
const suno = (words: Record<string, string>) => vi.stubGlobal('fetch', vi.fn(async (url: string) => {
  const id = new URL(url, 'https://riffmancer.test').searchParams.get('id') ?? 'share'
  return id in words ? Response.json({ title: 'Night Bus', lyrics: words[id] }) : Response.json({ error: 'nope' }, { status: 404 })
}))
afterEach(() => vi.unstubAllGlobals())

describe('findWords', () => {
  it('skips an instrumental that has an id but no words', async () => {
    suno({ [SUNG]: 'Hello', [BARE]: '' })
    expect((await findWords([song('Night Bus - Instrumental.wav', BARE), song('Night Bus - With Vocals.wav', SUNG)]))?.text).toBe('Hello')
    expect(await findWords([song('Night Bus - Instrumental.wav', BARE)])).toBeUndefined()
  })
  it('uses a text file without asking Suno', async () => {
    suno({})
    expect(await findWords([song('Night Bus.wav', SUNG), new File(['My words'], 'lyrics.txt')])).toEqual({ text: 'My words', from: 'lyrics.txt' })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('says why when Suno could not be asked', async () => {
    suno({})
    await expect(findWords([song('Night Bus.wav', SUNG)])).rejects.toThrow('nope')
  })
})

describe('wordsFromBox', () => {
  it('takes words as they are, and follows a link', async () => {
    suno({ [SUNG]: 'Hello' })
    expect((await wordsFromBox('  One line\nabout suno.com \n')).text).toBe('One line\nabout suno.com')
    expect((await wordsFromBox(`https://suno.com/song/${SUNG}`)).text).toBe('Hello')
  })
})
