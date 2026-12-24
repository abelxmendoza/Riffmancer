import { useState } from 'react'
import { wordsFromBox, type FoundWords } from '../../studio/findWords'

/** One box for a song that came without its words: paste the lyrics or the song's Suno link. */
export function AddWords({ onWords }: { onWords: (words: FoundWords) => Promise<void> | void }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()
  const add = async () => {
    setBusy(true)
    setProblem(undefined)
    try { await onWords(await wordsFromBox(typed)) } catch (reason) { setProblem(reason instanceof Error ? reason.message : 'Could not add those words.') } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto w-full max-w-xl py-2 text-left">
      <label htmlFor="add-words" className="block text-xl font-black text-foreground">This song needs its words</label>
      <p className="mt-1 leading-7 text-foreground/70">Stems don’t carry lyrics. Paste them here, or paste the song’s Suno link, and they’ll be lined up with the singer.</p>
      <textarea id="add-words" value={typed} onChange={(event) => setTyped(event.target.value)} rows={5} placeholder={'https://suno.com/song/…\nor the lyrics'} className="mt-3 w-full resize-y rounded-xl border border-foreground/20 bg-background px-4 py-3 text-base leading-7 text-foreground placeholder:text-foreground/45 focus:border-primary focus:outline-none" />
      {problem && <p role="alert" className="mt-2 text-amber-300">{problem}</p>}
      <button type="button" onClick={() => void add()} disabled={busy || !typed.trim()} className="btn-primary mt-3 disabled:opacity-40">{busy ? 'Lining them up…' : 'Add the words'}</button>
    </div>
  )
}
