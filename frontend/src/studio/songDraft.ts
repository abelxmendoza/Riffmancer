/**
 * A song on its way to Suno: the idea, then the title, style and words. Riffmancer writes the prompt,
 * whatever chatbot you like writes the song, and its reply is read back into the right boxes.
 * Plain functions; the draft is kept in this browser only.
 */

export interface SongDraft {
  idea: string
  genre: string
  title: string
  style: string
  exclude: string
  lyrics: string
}

export const emptyDraft = (genre: string): SongDraft => ({ idea: '', genre, title: '', style: '', exclude: '', lyrics: '' })

/** What Suno's boxes hold. */
export const SUNO_LIMITS = { style: 1000, lyrics: 5000 } as const

export function songPrompt(idea: string, genreName: string): string {
  return `Write an original song for me to sing.

What it's about: ${idea.trim() || 'surprise me'}
Genre: ${genreName}

Reply in exactly this layout, with nothing before or after it:

TITLE: the song title
STYLE: one line for an AI music generator, under 900 characters: genre, mood, instruments, vocal type and delivery, tempo in BPM, key. No artist names.
EXCLUDE: a few styles to avoid
LYRICS:
[Verse 1]
(the words, one sung line per line, with every part marked in square brackets: [Verse 1], [Pre-Chorus], [Chorus], [Verse 2], [Bridge], [Final Chorus], [Outro])

Keep lines short enough to sing in one breath. Use plain, concrete images over clichés. Everything must be original.`
}

const LABELS: [keyof Pick<SongDraft, 'title' | 'style' | 'exclude' | 'lyrics'> | 'stop', RegExp][] = [
  ['style', /^(?:suno(?:['’]s)?\s*[-–—:]?\s*)?(?:style(?:s)?(?: of music| prompt)?|music style)\b/i],
  ['exclude', /^(?:exclude(?:d)?(?: styles?)?|negative(?: prompt| styles?)?)\b/i],
  ['lyrics', /^lyrics?\b/i],
  ['title', /^(?:song )?title\b/i],
  ['stop', /^(?:advanced |recommended |suno )?(?:settings|notes?|about (?:this|the) song|production notes?)\b/i],
]

/** Markdown a chatbot leaves around a line: bold, headings, line-break slashes, odd spaces. */
const plain = (line: string) => line.replace(/&#x20;|\u00a0/g, ' ').replace(/^\s*#{1,6}\s*(?:\d+[.)]\s*)?/, '').replace(/\*\*|__/g, '').replace(/\\+$/, '').trim()

/**
 * Reads a chatbot's song into title, style and lyrics. Understands the layout songPrompt asks for and
 * the headings chatbots use on their own. Text with no headings at all is taken as the lyrics.
 */
export function readSongReply(reply: string): Pick<SongDraft, 'title' | 'style' | 'exclude' | 'lyrics'> {
  const out = { title: '', style: '', exclude: '', lyrics: '' }
  const lines = reply.replace(/\r/g, '').replace(/```\w*/g, '').split('\n')
  let into: keyof typeof out | undefined
  let labelled = false
  let heading = ''
  const found: Record<keyof typeof out, string[]> = { title: [], style: [], exclude: [], lyrics: [] }
  for (const raw of lines) {
    const isHeading = /^\s*#{1,6}\s/.test(raw)
    const line = plain(raw)
    // Only a short line, a heading or "Label: text" can be a label; a sung line never is.
    const label = /^\[/.test(line) ? undefined : LABELS.find(([, pattern]) => {
      const match = line.match(pattern)
      return match && (isHeading || /^[^a-z0-9]*$/i.test(line.slice(match[0].length)) || /^\s*[:–—-]/.test(line.slice(match[0].length)))
    })
    if (label && !(into === 'lyrics' && !isHeading && label[0] !== 'stop' && !/:/.test(line))) {
      labelled = true
      into = label[0] === 'stop' ? undefined : label[0]
      const rest = line.replace(label[1], '').replace(/^\s*[:–—-]\s*/, '').trim()
      if (into && rest) found[into].push(rest)
      continue
    }
    if (isHeading && !into && line && !heading) { heading = line; continue }
    if (isHeading && into === 'lyrics' && !/^\[/.test(line)) { into = undefined; continue }
    if (into && !/^(copy (style|lyrics)|---+)$/i.test(line)) found[into].push(line)
  }
  if (!labelled) return { ...out, lyrics: lines.map(plain).join('\n').replace(/\n{3,}/g, '\n\n').trim() }
  const oneLine = (list: string[]) => list.filter(Boolean).join(' ').replace(/^["“]|["”]$/g, '').trim()
  return {
    title: oneLine(found.title.slice(0, 2)) || heading.replace(/^["“]|["”]$/g, ''),
    style: oneLine(found.style),
    exclude: oneLine(found.exclude),
    lyrics: found.lyrics.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
  }
}

/** Everything Claude needs to do the Suno part in a browser, stopping before it spends anything. */
export function assistantPrompt(draft: SongDraft): string {
  return `Set up this song in Suno for me, then help me get the files so I can sing it myself.

1. If you have Suno's own connector, use it. If not, open https://suno.com/create in your browser, in Advanced mode. If I'm signed out, let me sign in.
2. Fill in the title, style, excluded styles and lyrics below. Check that all of it went in.
3. Stop and ask me before you create it, because it spends my credits. Don't publish anything.
4. Suno makes two versions. Ask me which one I like.
5. For that version, download the full song as WAV. Then download its stems as WAV with "Follow tempo changes". Splitting stems can cost credits, so ask first. If you can't download files, tell me where to click.
6. Tell me where the two files are. I'll drop them into Riffmancer.

TITLE: ${draft.title || '(ask me)'}

STYLE: ${draft.style}

EXCLUDE: ${draft.exclude || 'nothing'}

LYRICS:
${draft.lyrics}`
}

const KEY = 'riffmancer.songDraft'

export function loadDraft(genre: string): SongDraft {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<SongDraft> | null
    const base = emptyDraft(genre)
    if (!raw || typeof raw !== 'object') return base
    for (const key of Object.keys(base) as (keyof SongDraft)[]) if (typeof raw[key] === 'string') base[key] = raw[key]
    return base
  } catch {
    return emptyDraft(genre)
  }
}

export function saveDraft(draft: SongDraft) {
  try { window.localStorage.setItem(KEY, JSON.stringify(draft)) } catch { /* private mode: the draft lasts until the page closes */ }
}

const SPARE = 'riffmancer.songDraft.spare'
const arrivals = new Set<() => void>()
let waiting = false

/**
 * A song written somewhere else (an AI's link, or an AI on this page) becomes the draft. A different
 * draft you'd already written is set aside, never lost. Returns whether one was.
 */
export function receiveDraft(song: { title?: string; style?: string; exclude?: string; lyrics: string; genre?: string }, genre: string): boolean {
  const before = loadDraft(genre)
  const next: SongDraft = { ...emptyDraft(song.genre ?? before.genre), title: song.title ?? '', style: song.style ?? '', exclude: song.exclude ?? '', lyrics: song.lyrics }
  const aside = Boolean(before.lyrics.trim()) && before.lyrics !== next.lyrics
  if (aside) try { window.localStorage.setItem(SPARE, JSON.stringify(before)) } catch { /* private mode */ }
  saveDraft(next)
  waiting = true
  arrivals.forEach((tell) => tell())
  return aside
}

/** Tells the setup screen when a song arrives, or straight away if one is already waiting. */
export function onDraftArrival(tell: () => void): () => void {
  const hear = () => { waiting = false; tell() }
  arrivals.add(hear)
  if (waiting) hear()
  return () => { arrivals.delete(hear) }
}

export const hasSpareDraft = () => { try { return Boolean(window.localStorage.getItem(SPARE)) } catch { return false } }

/** Swaps the draft with the one set aside, so this undoes itself too. */
export function swapSpareDraft(genre: string): SongDraft {
  const now = loadDraft(genre)
  try {
    const spare = JSON.parse(window.localStorage.getItem(SPARE) ?? 'null') as SongDraft | null
    if (!spare) return now
    window.localStorage.setItem(SPARE, JSON.stringify(now))
    window.localStorage.setItem(KEY, JSON.stringify(spare))
    return loadDraft(genre)
  } catch {
    return now
  }
}
