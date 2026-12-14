import { describe, expect, it } from 'vitest'
import { attachmentKind, fetchLinkAudio, findLinks, linkKind, looksLikeLyrics, readDocText, SERVER_NEEDED, stripLrc } from './attachments'

describe('attachments', () => {
  it('sorts files into audio, video and documents', () => {
    expect(attachmentKind({ name: 'demo.mp3', type: '' })).toBe('audio')
    expect(attachmentKind({ name: 'clip.MOV', type: '' })).toBe('video')
    expect(attachmentKind({ name: 'x', type: 'video/mp4' })).toBe('video')
    expect(attachmentKind({ name: 'words.docx', type: '' })).toBe('doc')
    expect(attachmentKind({ name: 'sheet.pdf', type: 'application/pdf' })).toBe('doc')
    expect(attachmentKind({ name: 'photo.png', type: 'image/png' })).toBe('unknown')
  })

  it('reads text files and tells lyrics from notes', async () => {
    const lyrics = new File(['I walk the line tonight\r\nThe city lights are cold\n\n\n\nAnd every step I take\nIs one more I was told'], 'song.txt', { type: 'text/plain' })
    const text = await readDocText(lyrics)
    expect(text).toBe('I walk the line tonight\nThe city lights are cold\n\nAnd every step I take\nIs one more I was told')
    expect(looksLikeLyrics(text)).toBe(true)
    expect(looksLikeLyrics('This is a long paragraph of notes about the production of the record, the gear we used and the people who helped make it happen over many months.\nAnother long sentence that goes on and on about the mixing choices and the mastering engineer.\nAnd a third.')).toBe(false)
    expect(stripLrc('[ti:Song]\n[00:12.30]First line\n[00:15.00]Second line')).toBe('First line\nSecond line')
  })

  it('finds and names links', () => {
    expect(findLinks('use this https://youtu.be/abc123, and https://example.com/a.mp3.')).toEqual(['https://youtu.be/abc123', 'https://example.com/a.mp3'])
    expect(linkKind('https://www.youtube.com/watch?v=x')).toBe('youtube')
    expect(linkKind('https://m.soundcloud.com/a/b')).toBe('soundcloud')
    expect(linkKind('https://open.spotify.com/track/1')).toBe('streaming')
    expect(linkKind('https://cdn.example.com/beat.wav?x=1')).toBe('audio-file')
    expect(linkKind('https://example.com/post')).toBe('page')
  })

  it('fetches direct audio files in the browser and the rest through the local server', async () => {
    const calls: string[] = []
    const fake = (async (input: RequestInfo | URL) => {
      calls.push(String(input))
      if (String(input).endsWith('.mp3')) return new Response('mp3', { status: 200 })
      return new Response('m4a', { status: 200, headers: { 'X-Riffmancer-Title': 'My Song', 'content-disposition': 'attachment; filename="My Song.m4a"' } })
    }) as typeof fetch
    const direct = await fetchLinkAudio('https://example.com/beats/dark%20beat.mp3', fake)
    expect(direct.label).toBe('"dark beat"')
    const linked = await fetchLinkAudio('https://www.youtube.com/watch?v=abc', fake)
    expect(linked).toMatchObject({ label: '"My Song"', fileName: 'My Song.m4a' })
    expect(calls).toEqual(['https://example.com/beats/dark%20beat.mp3', '/api/link-audio'])
  })

  it('explains when the local server is missing or the service protects its audio', async () => {
    const missing = (async () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch
    await expect(fetchLinkAudio('https://youtu.be/abc', missing)).rejects.toThrow(SERVER_NEEDED)
    await expect(fetchLinkAudio('https://open.spotify.com/track/1', missing)).rejects.toThrow(/Spotify/)
  })
})
