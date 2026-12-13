import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LYRICS_REQUEST, parseLyricsAsk } from './bus'
import { extractLyrics, fetchInspiration, parseInspirationAsk, songTitle, studySongs, studySummary } from './inspiration'
import { parseDict } from './words'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))

import { SONG_A, SONG_B } from './inspiration.fixtures'

describe('lyric inspiration asks', () => {
  it('reads artists, albums and songs', () => {
    expect(parseInspirationAsk('give me lyric inspiration from Joy Division, Interpol and The Cure')).toEqual({ artists: ['Joy Division', 'Interpol', 'The Cure'], songs: [] })
    expect(parseInspirationAsk("inspiration from Joy Division's Closer album")).toEqual({ artists: ['Joy Division'], album: 'Closer', songs: [] })
    expect(parseInspirationAsk('study the themes of the album Disintegration by The Cure')).toEqual({ artists: ['The Cure'], album: 'Disintegration', songs: [] })
    expect(parseInspirationAsk('lyric inspiration from Disorder and Shadowplay by Joy Division')).toEqual({ artists: ['Joy Division'], songs: ['Disorder', 'Shadowplay'] })
    expect(parseInspirationAsk('inspiration from "Love Will Tear Us Apart", "Atmosphere" by Joy Division')?.songs).toEqual(['Love Will Tear Us Apart', 'Atmosphere'])
    expect(parseInspirationAsk('write like Bad Bunny')).toEqual({ artists: ['Bad Bunny'], songs: [] })
  })

  it('sends them to the Lyrics panel', () => {
    for (const text of ['lyric inspiration from Bauhaus', 'get song themes from the album Closer by Joy Division', 'write like Bad Bunny']) expect(LYRICS_REQUEST.test(text.toLowerCase()), text).toBe(true)
    expect(parseLyricsAsk('lyric inspiration from Bauhaus and Siouxsie')).toEqual({ kind: 'inspire', ask: { artists: ['Bauhaus', 'Siouxsie'], songs: [] } })
    expect(LYRICS_REQUEST.test('make a post punk song')).toBe(false)
  })
})

describe('reading a lyrics page', () => {
  it('finds the lyrics among page clutter and cleans links', () => {
    const page = `# Some Band – Night Drive Lyrics\n\n[Sign up](https://x.com/signup) · [Log in](https://x.com/login)\n\nTranslations: Español, Français\n\n${SONG_A.replace('I drive past', '[I drive past](https://site.com/annotation/1)')}\n\n## About\n\nThis song was released in 2019 and reached number 12 on the charts after a long tour of Europe and America.\n\n© 2026 Lyrics Site`
    const lyrics = extractLyrics(page)
    expect(lyrics.split('\n').filter(Boolean)).toHaveLength(SONG_A.split('\n').filter(Boolean).length)
    expect(lyrics).toContain('I drive past your window')
    expect(lyrics).not.toMatch(/http|Sign up|©/)
    expect(extractLyrics('# Just an article\n\nA long paragraph about a band that is definitely not a lyric because it goes on and on and on for ages.')).toBe('')
  })

  it('cleans page titles into song titles', () => {
    expect(songTitle('Joy Division – Disorder Lyrics | Genius Lyrics', 'Joy Division')).toBe('Disorder')
    expect(songTitle('Shadowplay - Joy Division (Lyrics)', 'Joy Division')).toBe('Shadowplay')
  })
})

describe('studying songs', () => {
  it('returns themes, images, point of view, rhyme and prompts, but never the lyrics', () => {
    const study = studySongs([{ artist: 'Band', title: 'A', url: 'https://a', lyrics: SONG_A }, { artist: 'Band', title: 'B', url: 'https://b', lyrics: SONG_B }], { ask: { artists: ['Band'], songs: [] }, dict })
    expect(study.songs).toHaveLength(2)
    expect(study.themes.map((theme) => theme.label)).toEqual(expect.arrayContaining(['Isolation', 'Night, cities and escape']))
    expect(study.images).toEqual(expect.arrayContaining(['coffee', 'mirror']))
    expect(study.pov.i).toBeGreaterThan(0.3)
    expect(study.hookShare).toBe(1)
    expect(study.prompts.length).toBeGreaterThanOrEqual(3)
    const out = JSON.stringify(study)
    for (const line of [...SONG_A.split('\n'), ...SONG_B.split('\n')].filter((line) => line.length > 12 && !line.startsWith('['))) expect(out).not.toContain(line)
    const summary = studySummary(study)
    expect(summary.text).toMatch(/2 songs/)
    expect(summary.list.join(' ')).toMatch(/Themes:.*Rhyme:/s)
  })

  it('says when the server has no Firecrawl key', async () => {
    const fetcher = (async () => new Response(JSON.stringify({ error: 'not_configured' }), { status: 503 })) as typeof fetch
    await expect(fetchInspiration({ artists: ['X'], songs: [] }, fetcher)).rejects.toThrow(/FIRECRAWL_API_KEY/)
  })
})
