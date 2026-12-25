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

/** Suno's own "add a connector" link for Claude, given to people whose AI doesn't have it yet. */
export const SUNO_CONNECT_PAGE = 'https://suno.com/mcp'

/**
 * Everything an AI needs to do the Suno part. `go` means the person just pressed "Make it", which is their
 * yes to one creation. Without it, the AI stops and asks before spending anything.
 */
export function assistantPrompt(draft: SongDraft, go = false): string {
  return `Make this song in Suno for me, then get me the files so I can sing it myself.

1. Use Suno's own connector (MCP). If you don't have it, send me to ${SUNO_CONNECT_PAGE} to add it and wait until I say it's connected.
2. Only if I can't connect it: fill in https://suno.com/create in my own browser, in Advanced mode, and check that all of it went in. If a "verify you are human" check appears, leave it to me. If it comes back after I do it, stop trying and ask me to press Create in my own Chrome.
3. Use the title, style, excluded styles and lyrics below exactly, and set the voice if the style names one. ${go ? "I pressed Make it, so go ahead and create it once. It makes two versions on my credits. First check that it isn't already in my library." : "Stop and ask me before you create it, because it spends my credits."} Don't publish anything.
4. Give me both versions to listen to and ask me which one I like.
5. For that version, ask me once before you split it into all its parts (stems), and say what it costs. Then download the full song and the stems, all as WAV. If Suno splits it twice, use only the first take. On Suno's website, choose "Follow tempo changes".
6. Put them in one folder named after the song. Name each stem after its instrument, like "Lead Vocals.wav", "Backing Vocals.wav" and "Drums.wav", and the full song "${draft.title || 'Song'} - With Vocals.wav". Tell me where the folder is. I'll drop the files into Riffmancer. If you can't save files, tell me where to click.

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
