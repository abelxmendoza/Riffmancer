// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { doneWithLocalSong, fetchLocalSong, waitingSongs } from './localSong'

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

describe('fetchLocalSong', () => {
  beforeEach(() => window.localStorage.clear())
  it('never asks on the public site', async () => {
    const get = vi.fn()
    expect(await fetchLocalSong({ host: 'riffmancer.vercel.app', get: get })).toBeUndefined()
    expect(get).not.toHaveBeenCalled()
  })
  it('opens the files the song lists', async () => {
    const get = vi.fn(async (url: string) => url.endsWith('song.json') ? json({ title: 'Paper', genre: 'darkwave', files: ['Paper Stems.zip', '../secret'], lyrics: 'la' }) : new Response('x'))
    const song = await fetchLocalSong({ host: 'localhost', get: get as unknown as typeof fetch })
    expect(song?.files.map((file) => file.name)).toEqual(['Paper Stems.zip'])
    expect(song).toMatchObject({ title: 'Paper', genre: 'darkwave', text: 'la' })
  })
  it('is quiet when there is no song', async () => {
    const page = async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })
    expect(await fetchLocalSong({ host: 'localhost', get: page as unknown as typeof fetch })).toBeUndefined()
  })
  it('takes several songs, one folder each, and skips the ones you have', async () => {
    const get = vi.fn(async (url: string) => {
      if (url === '/song/songs.json') return json(['niebla', '../up', 'paper'])
      if (url === '/song/niebla/song.json') return json({ title: 'Niebla', files: ['a.zip'] })
      if (url === '/song/paper/song.json') return json({ title: 'Paper', files: ['b.zip'] })
      return new Response('x')
    }) as unknown as typeof fetch
    const next = async (skip: string[] = []) => (await fetchLocalSong({ host: 'localhost', get, skip }))?.title
    expect(await next()).toBe('Niebla')
    expect(await next(['Niebla'])).toBe('Paper')
    // Everything else in the folder is listed, so a second song is never a secret.
    expect(await waitingSongs(['Niebla'], 'localhost', get)).toEqual([{ key: 'paper', title: 'Paper' }])
    expect(await waitingSongs([], 'riffmancer.vercel.app', get)).toEqual([])
    expect((await fetchLocalSong({ host: 'localhost', get, only: 'paper' }))?.title).toBe('Paper')
    doneWithLocalSong('paper')
    expect(await next()).toBeUndefined()
    expect(get).not.toHaveBeenCalledWith(expect.stringContaining('up'), expect.anything())
  })
})
