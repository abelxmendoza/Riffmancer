import { useCallback, useEffect, useRef, useState } from 'react'
import { songMeta } from '../../library/catalog'
import type { StudioProject } from '../../studio/project'
import { listSnapshots, loadAudio, loadProject, openSong, removeSong, saveAudio, saveSnapshot, saveSources, SONGS_EVENT } from '../../studio/storage'
import { findSources } from '../../studio/sources'
import { signedName } from '../../studio/signature'
import { askForLocalSong, waitingSongs } from '../../studio/localSong'
import { followStudio } from '../../studio/learnSong'
import { forgetRehearsal } from '../../rehearse/store'

const pill = 'inline-flex min-h-11 items-center rounded-full border border-foreground/20 px-5 text-sm font-bold text-foreground/85 hover:border-primary hover:text-primary disabled:opacity-40'
const ago = (time: number) => new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

/**
 * Every song you've worked on in the Studio, kept by itself with its takes, sound and words. Opening one
 * puts it back exactly as you left it.
 */
export function SongShelf({ onOpened, disabled = false, empty }: { /** After a song is made the open one. */ onOpened: (song: StudioProject) => void; disabled?: boolean; empty?: string }) {
  const [songs, setSongs] = useState<StudioProject[]>()
  /** Songs beside a copy that runs on your own computer, not set up yet. */
  const [waiting, setWaiting] = useState<{ key: string; title: string }[]>([])
  const [openId, setOpenId] = useState<string>()
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const picker = useRef<HTMLInputElement>(null)
  const refresh = useCallback(async () => {
    const [current, saved] = await Promise.all([loadProject().catch(() => undefined), listSnapshots().catch(() => [])])
    setOpenId(current?.id)
    setSongs(saved.sort((a, b) => b.updatedAt - a.updatedAt))
    setWaiting(await waitingSongs([current, ...saved].flatMap((song) => (song?.sing ? [song.name] : []))).catch(() => []))
  }, [])
  useEffect(() => {
    void refresh()
    const again = () => void refresh()
    window.addEventListener(SONGS_EVENT, again)
    return () => window.removeEventListener(SONGS_EVENT, again)
  }, [refresh])

  const open = async (song: StudioProject) => {
    try { const opened = await openSong(song.id); if (!opened) throw new Error('That song is no longer in this browser.'); followStudio(true); onOpened(opened) } catch (reason) { setError(reason instanceof Error ? reason.message : 'Couldn’t open that song.') }
  }
  const save = async (song: StudioProject) => {
    setError(undefined)
    try {
      setBusy(`Saving ${song.name}…`)
      const [{ songFile }, { download }] = await Promise.all([import('../../studio/pack'), import('../../studio/engine/mixdown')])
      download(await songFile((await listSnapshots()).find((item) => item.id === song.id) ?? song, loadAudio, await findSources(song), setBusy), signedName(song.name, 'song-file'))
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Couldn’t save that song.') } finally { setBusy(undefined) }
  }
  const bring = async (file: File) => {
    setError(undefined)
    try {
      setBusy(`Opening ${file.name}…`)
      const { openSongFile, placeSong } = await import('../../studio/pack')
      const opened = await openSongFile(file)
      for (const audio of opened.audio) if (!await loadAudio(audio.id)) await saveAudio(audio.id, audio.read())
      const song = placeSong(opened.project, await listSnapshots())
      await saveSources(song.id, opened.sources)
      await saveSnapshot(song)
      await refresh()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Couldn’t open that file.') } finally { setBusy(undefined) }
  }
  const remove = async (song: StudioProject) => {
    if (!window.confirm(`Delete “${song.name}” and its recordings from this browser? This can’t be undone.`)) return
    try { await removeSong(song.id); if (song.sing?.rehearsalId) await forgetRehearsal(song.sing.rehearsalId); await refresh() } catch { setError('Couldn’t delete that song.') }
  }
  if (!songs) return null
  if (!songs.length && !waiting.length && !empty) return null
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="button" disabled={disabled || Boolean(busy)} onClick={() => picker.current?.click()} className={pill}>Open a song file</button>
        <input ref={picker} type="file" accept=".riffmancer" hidden data-testid="song-file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void bring(file) }} />
        {busy && <p role="status" className="font-bold text-foreground">{busy}</p>}
      </div>
      {!songs.length && !waiting.length && <p className="mt-3 leading-7 text-foreground/70">{empty}</p>}
      {error && <p role="alert" className="mt-3 rounded-2xl bg-red-500/12 px-5 py-3 text-foreground">{error}</p>}
      <ul className="mt-3" data-testid="song-shelf">
        {songs.map((song) => {
          const meta = songMeta(song), isOpen = song.id === openId
          return (
            <li key={song.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-foreground/12 py-4 first:border-t-0">
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate text-lg font-black text-foreground">{song.name}</p>
                <p className="text-sm text-foreground/65">{isOpen ? 'Open now, ' : ''}{meta.recordings ? `${meta.recordings} ${meta.recordings === 1 ? 'recording' : 'recordings'}` : 'not sung yet'}, last changed {ago(song.updatedAt)}</p>
              </div>
              <button type="button" disabled={disabled || Boolean(busy)} onClick={() => void open(song)} className={pill}>{isOpen ? 'Keep going' : 'Open'}<span className="sr-only"> {song.name}</span></button>
              <button type="button" disabled={disabled || Boolean(busy)} onClick={() => void save(song)} className="min-h-11 px-2 text-sm font-bold text-foreground/75 hover:text-primary disabled:opacity-40">Save as a file<span className="sr-only">: {song.name}</span></button>
              {!isOpen && <button type="button" disabled={disabled || Boolean(busy)} onClick={() => void remove(song)} className="min-h-11 px-2 text-sm font-bold text-foreground/60 hover:text-red-300 disabled:opacity-40">Delete<span className="sr-only"> {song.name}</span></button>}
            </li>
          )
        })}
        {waiting.map(({ key, title }) => (
          <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-foreground/12 py-4 first:border-t-0">
            <div className="min-w-0 flex-1 basis-56">
              <p className="truncate text-lg font-black text-foreground">{title}</p>
              <p className="text-sm text-foreground/65">On this computer, not set up yet</p>
            </div>
            <button type="button" disabled={disabled || Boolean(busy)} onClick={() => { askForLocalSong(key); window.location.hash = '#/studio' }} className={pill}>Set it up<span className="sr-only"> {title}</span></button>
          </li>
        ))}
      </ul>
    </>
  )
}
