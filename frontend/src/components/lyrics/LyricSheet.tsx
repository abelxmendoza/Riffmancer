import { useEffect, useMemo, useState } from 'react'
import { askFret } from '../../assistant/bus'
import { getGenre } from '../../beatmaker/genres'
import { NOTE_NAMES } from '../../beatmaker/theory'
import { lyricDocx } from '../../lyrics/docx'
import { registerSongEditor, sheetText } from '../../lyrics/sheet'
import { loadDict, type Dict } from '../../lyrics/words'
import { hrefFor } from '../../lib/route'
import { commit, currentVersion, loadHistory, saveHistory, type SongHistory } from '../../song/history'
import { checkSectionLyrics, withSectionLyrics } from '../../song/songLyrics'
import { sectionName, type SongSpec } from '../../song/spec'
import { sectionJob, storyIsSet, storyLine } from '../../song/story'
import { EYEBROW, PAGE_TITLE, SECTION_LABEL } from '../ui/PlayButton'

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const fileBase = (song: SongSpec) => (song.title || 'lyrics').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lyrics'

/**
 * The lyric sheet: the words Fret writes in the chat, section by section, to read over, edit by
 * hand and finalize. Finalizing locks it and offers a Word doc, a text file, copy and print.
 */
export function LyricSheet() {
  const [history, setHistory] = useState<SongHistory>(loadHistory)
  const song = currentVersion(history)?.song
  const [dict, setDict] = useState<Dict>()
  const [copied, setCopied] = useState(false)

  useEffect(() => { void loadDict().then(setDict).catch(() => undefined) }, [])
  useEffect(() => { saveHistory(history) }, [history])
  // Fret's chat writes here while this page is open, into the same undo history.
  useEffect(() => registerSongEditor({
    get: () => currentVersion(history)?.song,
    set: (next, note) => setHistory((current) => commit(current, next, note, true)),
  }), [history])

  const edit = (next: SongSpec, note: string) => setHistory((current) => commit(current, next, note, true))
  const final = Boolean(song?.lyricsFinal)
  const filled = useMemo(() => song?.sections.filter((section) => section.lyrics?.trim()).length ?? 0, [song])

  if (!song) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 rounded-[2rem] border border-foreground/10 bg-surface p-8 text-center">
        <p className={EYEBROW}>Lyrics</p>
        <h1 className={PAGE_TITLE}>Make a song first</h1>
        <p className="text-foreground/65">The lyric sheet holds the words for the song you make on Create. Ask Fret for a song, then ask it to write the verse.</p>
        <a href={hrefFor('create')} className="inline-block rounded-full bg-primary px-5 py-2.5 text-sm font-black text-background hover:bg-secondary">Go to Create</a>
      </div>
    )
  }

  const doc = {
    title: song.title,
    subtitle: `${getGenre(song.genreId).name} · ${song.bpm} BPM · ${NOTE_NAMES[song.root]} ${song.scale}${storyIsSet(song.story) ? ` · ${storyLine(song.story)}` : ''}`,
    sections: song.sections.map((section, index) => ({ name: sectionName(song, index), lines: (section.lyrics ?? '').split('\n').map((line) => line.trim()).filter(Boolean) })).filter((section) => section.lines.length),
  }
  const text = `${song.title}\n${doc.subtitle}\n\n${sheetText(song)}\n`
  const ask = (prompt: string) => askFret(prompt)

  return (
    <div className="mx-auto max-w-3xl space-y-5" data-testid="lyric-sheet">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className={EYEBROW}>Lyric sheet{final ? ' · Final' : ''}</p>
          <h1 className={PAGE_TITLE}>{song.title}</h1>
          <p className="mt-1 text-sm text-foreground/60">{doc.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {final
            ? <button type="button" onClick={() => edit({ ...song, lyricsFinal: undefined }, 'unlocked the lyrics')} className="rounded-full border border-foreground/20 px-4 py-2 text-xs font-bold text-foreground/75 hover:border-primary hover:text-foreground">🔓 Unlock to edit</button>
            : <button type="button" disabled={!filled} onClick={() => edit({ ...song, lyricsFinal: Date.now() }, 'finalized the lyrics')} className="rounded-full bg-primary px-4 py-2 text-xs font-black text-background hover:bg-secondary disabled:opacity-40">✅ Finalize</button>}
        </div>
      </header>

      {final && (
        <section aria-label="Download the lyrics" className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-400/5 p-4">
          <p className="mr-auto text-sm text-foreground/80">Finalized {new Date(song.lyricsFinal!).toLocaleString()}. Take it with you:</p>
          <button type="button" onClick={() => download(new Blob([lyricDocx(doc) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${fileBase(song)}-lyrics.docx`)} className="rounded-full border border-foreground/20 px-3 py-1.5 text-xs font-bold hover:border-primary">⬇ Word (.docx)</button>
          <button type="button" onClick={() => download(new Blob([text], { type: 'text/plain' }), `${fileBase(song)}-lyrics.txt`)} className="rounded-full border border-foreground/20 px-3 py-1.5 text-xs font-bold hover:border-primary">⬇ Text (.txt)</button>
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }} className="rounded-full border border-foreground/20 px-3 py-1.5 text-xs font-bold hover:border-primary">{copied ? 'Copied' : '📋 Copy'}</button>
          <button type="button" onClick={() => window.print()} className="rounded-full border border-foreground/20 px-3 py-1.5 text-xs font-bold hover:border-primary">🖨 Print</button>
        </section>
      )}

      {!filled && (
        <section className="rounded-2xl border border-dashed border-foreground/20 p-6 text-center">
          <p className="text-sm text-foreground/70">No words yet. Fret writes them with you in the chat below.</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {['Write the first verse', 'Map the story', 'Write the chorus'].map((prompt) => (
              <button key={prompt} type="button" onClick={() => ask(prompt)} className="rounded-full border border-secondary/50 px-3 py-1.5 text-xs font-bold text-secondary hover:bg-secondary hover:text-background">{prompt}</button>
            ))}
          </div>
        </section>
      )}

      <article className="space-y-4 rounded-[1.5rem] border border-foreground/10 bg-[#f4efe6] p-6 text-[#1c1a17] shadow-[0_18px_48px_rgba(0,0,0,0.45)] sm:p-10">
        {song.sections.map((section, index) => {
          const name = sectionName(song, index)
          const checks = checkSectionLyrics(song, index, dict)
          const lines = (section.lyrics ?? '').split('\n')
          const empty = !section.lyrics?.trim()
          if (empty && final) return null
          return (
            <section key={index} aria-label={name} className="group">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-sm font-black uppercase tracking-[0.18em] text-[#7a1f2b]">{name}</h2>
                {!final && <button type="button" onClick={() => ask(empty ? `write the ${name.toLowerCase()}` : `check my ${name.toLowerCase()}`)} className="text-[11px] font-bold text-[#1c1a17]/45 opacity-0 transition group-hover:opacity-100 hover:text-[#7a1f2b] focus:opacity-100">{empty ? 'Ask Fret to write it' : 'Ask Fret to check it'}</button>}
              </div>
              {!empty && sectionJob(song, index) && <p className="text-[11px] italic text-[#1c1a17]/45">{sectionJob(song, index)}</p>}
              <div className="mt-1 flex gap-3">
                <textarea
                  aria-label={`Lyrics for ${name}`}
                  readOnly={final}
                  rows={Math.max(2, lines.length)}
                  value={section.lyrics ?? ''}
                  placeholder={empty ? '…' : undefined}
                  onChange={(event) => edit(withSectionLyrics(song, index, event.target.value), `lyrics for ${name}`)}
                  className="min-w-0 flex-1 resize-none bg-transparent font-serif text-lg leading-8 text-[#1c1a17] placeholder:text-[#1c1a17]/25 focus:outline-none"
                />
                {!empty && (
                  <ol aria-label={`Fit for ${name}`} className="w-20 shrink-0 font-mono text-[11px] leading-8 text-[#1c1a17]/55 print:hidden">
                    {lines.map((_, line) => {
                      const check = checks[line]
                      if (!check || check.fit === 'empty') return <li key={line}>&nbsp;</li>
                      return <li key={line} title={check.issues[0] ?? 'Fits the beat'} className={check.fit === 'ok' ? 'text-emerald-700' : check.fit === 'tight' ? 'text-amber-700' : 'text-red-700'}>{check.syllables}/{check.beats}{check.rhyme ? ` ${check.rhyme}` : ''}</li>
                    })}
                  </ol>
                )}
              </div>
            </section>
          )
        })}
      </article>
      <p className={`${SECTION_LABEL} text-center normal-case tracking-normal`}>Numbers on the right: syllables against beats, then the rhyme letter. Green fits, amber is a squeeze, red won&apos;t fit.</p>
    </div>
  )
}
