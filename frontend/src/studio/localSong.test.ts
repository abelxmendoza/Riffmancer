// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { fetchLocalSong } from './localSong'

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })

describe('fetchLocalSong', () => {
  it('never asks on the public site', async () => {
    const get = vi.fn()
    expect(await fetchLocalSong('riffmancer.vercel.app', get)).toBeUndefined()
    expect(get).not.toHaveBeenCalled()
  })
  it('opens the files the song lists', async () => {
    const get = vi.fn(async (url: string) => url.endsWith('song.json') ? json({ title: 'Paper', genre: 'darkwave', files: ['Paper Stems.zip', '../secret'], lyrics: 'la' }) : new Response('x'))
    const song = await fetchLocalSong('localhost', get as unknown as typeof fetch)
    expect(song?.files.map((file) => file.name)).toEqual(['Paper Stems.zip'])
    expect(song).toMatchObject({ title: 'Paper', genre: 'darkwave', text: 'la' })
  })
  it('is quiet when there is no song', async () => {
    const page = async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })
    expect(await fetchLocalSong('localhost', page as unknown as typeof fetch)).toBeUndefined()
  })
})
