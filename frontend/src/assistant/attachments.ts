/**
 * What Fret can do with an attachment: audio and video files become audio for the Add audio flow,
 * documents become text (lyrics, notes), and links are fetched for their audio.
 */

export type AttachmentKind = 'audio' | 'video' | 'doc' | 'unknown'

const AUDIO_EXT = /\.(wav|mp3|m4a|aac|flac|ogg|oga|opus|aif|aiff|weba)$/i
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv)$/i
const DOC_EXT = /\.(txt|md|markdown|lrc|rtf|docx|pdf|text)$/i

export function attachmentKind(file: { name: string; type: string }): AttachmentKind {
  if (file.type.startsWith('audio/') || AUDIO_EXT.test(file.name)) return 'audio'
  if (file.type.startsWith('video/') || VIDEO_EXT.test(file.name)) return 'video'
  if (file.type.startsWith('text/') || DOC_EXT.test(file.name) || file.type === 'application/pdf' || file.type.includes('wordprocessingml')) return 'doc'
  return 'unknown'
}

/** File name without its extension, for "Got \"Song name\"". */
export const labelFor = (name: string) => name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60) || 'your file'

/** Plain text from a lyric sheet or notes: .txt/.md/.lrc as is, .docx via mammoth, .pdf via pdf.js. */
export async function readDocText(file: File): Promise<string> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) {
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
    return tidyText(result.value)
  }
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
    const pages: string[] = []
    for (let number = 1; number <= Math.min(pdf.numPages, 40); number++) {
      const page = await pdf.getPage(number)
      const content = await page.getTextContent()
      // Items carry hasEOL at line ends; join them back into lines.
      pages.push(content.items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join(''))
    }
    return tidyText(pages.join('\n\n'))
  }
  const raw = await file.text()
  return tidyText(name.endsWith('.lrc') ? stripLrc(raw) : name.endsWith('.rtf') ? stripRtf(raw) : raw)
}

/** "[00:12.34] line" → "line". */
export function stripLrc(text: string): string {
  return text.split('\n').filter((line) => !/^\[(ar|ti|al|by|offset|length|re|ve):/i.test(line.trim())).map((line) => line.replace(/\[\d+:\d+(?:\.\d+)?\]/g, '').trim()).join('\n')
}

/** Rough RTF to text: enough for a lyric sheet saved from TextEdit or Word. */
export function stripRtf(text: string): string {
  return text.replace(/\\par[d]?/g, '\n').replace(/\{\\\*[^}]*\}/g, '').replace(/\\[a-z]+-?\d* ?/g, '').replace(/[{}]/g, '')
}

export function tidyText(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Looks like a lyric sheet: mostly short lines, not paragraphs of prose. */
export function looksLikeLyrics(text: string): boolean {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  if (lines.length < 3) return false
  const short = lines.filter((line) => line.split(/\s+/).length <= 14).length
  return short / lines.length >= 0.7
}

// ---- Links ----

export type LinkKind = 'youtube' | 'soundcloud' | 'bandcamp' | 'streaming' | 'audio-file' | 'video-file' | 'page'

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"')]+/gi

export function findLinks(text: string): string[] {
  return [...new Set((text.match(URL_PATTERN) ?? []).map((url) => url.replace(/[.,;:!?]+$/, '')))]
}

export function linkKind(url: string): LinkKind {
  let host = ''
  let path = ''
  try { const parsed = new URL(url); host = parsed.hostname.toLowerCase(); path = parsed.pathname.toLowerCase() } catch { return 'page' }
  if (/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(host)) return 'youtube'
  if (/(^|\.)soundcloud\.com$/.test(host)) return 'soundcloud'
  if (/(^|\.)bandcamp\.com$/.test(host)) return 'bandcamp'
  if (/(^|\.)(spotify\.com|music\.apple\.com|tidal\.com|deezer\.com|music\.amazon\.com)$/.test(host)) return 'streaming'
  if (AUDIO_EXT.test(path)) return 'audio-file'
  if (VIDEO_EXT.test(path)) return 'video-file'
  return 'page'
}

export const LINK_NAMES: Record<LinkKind, string> = {
  youtube: 'YouTube', soundcloud: 'SoundCloud', bandcamp: 'Bandcamp', streaming: 'streaming', 'audio-file': 'audio file', 'video-file': 'video file', page: 'web page',
}

export interface LinkAudio { audio: Blob; label: string; fileName: string }

/**
 * Gets the audio behind a link. Direct audio/video files are fetched by the browser when the site
 * allows it; everything else goes through the Riffmancer server on this computer (yt-dlp).
 */
export async function fetchLinkAudio(url: string, fetcher: typeof fetch = fetch): Promise<LinkAudio> {
  const kind = linkKind(url)
  if (kind === 'streaming') throw new Error('Spotify, Apple Music and other streaming services protect their audio, so I can\'t pull it from a link. Upload a file you own instead.')
  const fileName = decodeURIComponent(new URL(url).pathname.split('/').pop() || 'audio')
  if (kind === 'audio-file' || kind === 'video-file') {
    try {
      const response = await fetcher(url)
      if (response.ok) {
        const audio = await response.blob()
        return { audio, label: `"${labelFor(fileName)}"`, fileName }
      }
    } catch {
      // Blocked by the site (CORS): try the local server below.
    }
  }
  let response: Response
  try {
    response = await fetcher('/api/link-audio', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) })
  } catch {
    throw new Error(SERVER_NEEDED)
  }
  if (response.status === 404 || response.status === 405 || (response.headers.get('content-type') ?? '').includes('text/html')) throw new Error(SERVER_NEEDED)
  if (!response.ok) {
    const detail = await response.json().then((body: { detail?: string }) => body.detail, () => undefined)
    // No answer from our server (a proxy error page): it isn't running.
    if (!detail && response.status >= 500) throw new Error(SERVER_NEEDED)
    throw new Error(detail ?? 'Couldn\'t get audio from that link.')
  }
  const title = response.headers.get('X-Riffmancer-Title') ?? labelFor(fileName)
  const disposition = response.headers.get('content-disposition') ?? ''
  const served = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)?.[1]
  return { audio: await response.blob(), label: `"${title}"`, fileName: served ? decodeURIComponent(served) : `${title}.m4a` }
}

export const SERVER_NEEDED = 'Getting audio from YouTube and other sites needs the Riffmancer server running on your computer (with yt-dlp installed: pip install -e \'.[links]\' in backend). On the website, download the audio yourself and attach the file instead.'

/** Only for audio you have the rights to use. Said once per link. */
export const RIGHTS_NOTE = 'Only use audio you have the rights to (your own uploads, royalty-free or licensed tracks).'
