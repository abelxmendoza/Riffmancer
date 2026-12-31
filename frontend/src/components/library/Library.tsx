import { useCallback, useEffect, useRef, useState } from 'react'
import { recordingsIn, SFX_PRESETS, type SampleItem, type SfxPreset } from '../../library/catalog'
import { SongShelf } from './SongShelf'
import { useAccount } from '../../account/useAccount'
import { FolderCard } from '../account/FolderCard'
import { signedName } from '../../studio/signature'
import { hrefFor } from '../../lib/route'
import { newId, type StudioProject } from '../../studio/project'
import { listSavedSongs, mergeSavedSongs, openSavedSong, readSongFile, removeSavedSong, SAVED_SONGS_EVENT, songFile, type SavedSong } from '../../song/savedSongs'
import { getGenre } from '../../beatmaker/genres'
import { formatDuration } from '../../song/spec'
import {
  addSample, deleteSample, listSamples, loadAudio, loadProject, sendToStudio,
} from '../../studio/storage'

/**
 * Library: your projects, recordings, synthesized sound effects and your own
 * imported samples. Kept in this browser (IndexedDB); songs also go to your account when signed in.
 */
export function Library() {
  const { on: accounts, session, folder: kept } = useAccount()
  const signedIn = Boolean(session)
  const [current, setCurrent] = useState<StudioProject>()
  const [room, setRoom] = useState('')
  useEffect(() => { void navigator.storage?.estimate?.().then(({ usage = 0 }) => { if (usage > 5e6) setRoom(`Using ${usage > 1e9 ? `${(usage / 1e9).toFixed(1)} GB` : `${Math.round(usage / 1e6)} MB`} of this computer.`) }).catch(() => undefined) }, [])
  const [samples, setSamples] = useState<SampleItem[]>([])
  const [songs, setSongs] = useState<SavedSong[]>(() => listSavedSongs())
  useEffect(() => {
    const refreshSongs = () => setSongs(listSavedSongs())
    window.addEventListener(SAVED_SONGS_EVENT, refreshSongs)
    return () => window.removeEventListener(SAVED_SONGS_EVENT, refreshSongs)
  }, [])
  const [notice, setNotice] = useState<string>()
  const [error, setError] = useState<string>()
  const fileInput = useRef<HTMLInputElement>(null)
  const songPicker = useRef<HTMLInputElement>(null)
  /** Create songs as files: a backup you keep, or a way to move a song to another computer. */
  const saveCreateFile = (item: SavedSong) => {
    const url = URL.createObjectURL(songFile(item))
    const link = document.createElement('a')
    link.href = url
    link.download = signedName(item.song.title, 'create-song')
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const openCreateFile = async (file: File) => {
    setError(undefined)
    try {
      const saved = readSongFile(await file.text())
      mergeSavedSongs([saved])
      setNotice(`"${saved.song.title}" is in the Library.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Couldn’t open that file.')
    }
  }

  const refresh = useCallback(async () => {
    const [project, samps] = await Promise.all([
      loadProject().catch(() => undefined),
      listSamples().catch(() => []),
    ])
    setCurrent(project)
    setSamples(samps)
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const say = (message: string) => { setNotice(message); setError(undefined) }
  const fail = (reason: unknown) => setError(reason instanceof Error ? reason.message : 'Something went wrong.')

  const previewSfx = async (preset: SfxPreset) => {
    try {
      const { previewBuffer, renderSfx } = await import('../../library/engine/sfx')
      await previewBuffer(await renderSfx(preset))
    } catch (reason) { fail(reason) }
  }

  const sfxToStudio = async (preset: SfxPreset) => {
    try {
      const { bufferToWavBlob, renderSfx } = await import('../../library/engine/sfx')
      await sendToStudio(`${preset.name}.wav`, bufferToWavBlob(await renderSfx(preset)))
      say(`${preset.name} sent to the Studio inbox — open the Studio and it lands as a track.`)
    } catch (reason) { fail(reason) }
  }

  const previewStored = async (audioId: string) => {
    try {
      const stored = await loadAudio(audioId)
      if (!stored) throw new Error('That audio is no longer in local storage.')
      const { bufferToWavBlob, previewBlob } = await import('../../library/engine/sfx')
      if (stored.kind === 'file') {
        await previewBlob(stored.blob)
      } else {
        const context = new OfflineAudioContext(stored.channels.length, stored.channels[0]?.length ?? 1, stored.sampleRate)
        const buffer = context.createBuffer(stored.channels.length, stored.channels[0]?.length ?? 1, stored.sampleRate)
        stored.channels.forEach((channel, index) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, index))
        await previewBlob(bufferToWavBlob(buffer))
      }
    } catch (reason) { fail(reason) }
  }

  const storedToStudio = async (audioId: string, name: string) => {
    try {
      const stored = await loadAudio(audioId)
      if (!stored || stored.kind !== 'file') throw new Error('Only imported files/samples can be sent this way; recordings already live in the Studio.')
      await sendToStudio(name, stored.blob)
      say(`${name} sent to the Studio inbox.`)
    } catch (reason) { fail(reason) }
  }

  const importSamples = async (files: FileList | null) => {
    if (!files?.length) return
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('audio/') && !/\.(wav|mp3|m4a|ogg|flac)$/i.test(file.name)) {
          throw new Error(`"${file.name}" doesn't look like audio. WAV, MP3, M4A, OGG or FLAC only.`)
        }
        await addSample({ id: newId('sample'), name: file.name, size: file.size, addedAt: Date.now() }, file)
      }
      say('Sample saved locally. It never leaves this browser.')
      await refresh()
    } catch (reason) { fail(reason) }
  }

  const recordings = recordingsIn(current)

  return (
    <main className="space-y-6">
      <header>
        <h1 className="text-3xl font-black">Library</h1>
        <p className="mt-1 max-w-2xl text-sm text-foreground/60">
          {kept.name && !signedIn
            ? <>Everything you’ve made, saved in this browser and in your songs folder “{kept.name}” on this computer.</>
            : signedIn
            ? <>Everything you’ve made. Your songs and Studio songs are also saved to your account, so they follow you to other devices. Samples stay in this browser.</>
            : <>Everything you’ve made, saved in this browser only. Clearing this site’s data deletes it, so export what matters{accounts ? <>, or <a href={hrefFor('account')} className="font-bold text-primary underline">sign in</a> to keep your songs in your account</> : null}.</>}
        </p>
      </header>
      {notice && <div role="status" className="rounded-2xl border border-primary/20 bg-primary/10 px-5 py-3 text-sm text-primary">{notice}</div>}
      {error && <div role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 px-5 py-3 text-sm text-red-200">{error}</div>}

      <FolderCard />

      <section aria-label="Your songs" className="rounded-3xl border border-foreground/10 bg-surface p-6">
        <h2 className="text-2xl font-black">Your songs</h2>
        <p className="mt-1 leading-7 text-foreground/70">Every song you set up to sing or record is saved here by itself, with your takes, sound and words.{room && ` ${room}`}</p>
        <SongShelf onOpened={() => { window.location.hash = '#/studio' }} empty="Nothing here yet. Set up a song in the Studio and it stays here." />
      </section>

      <section aria-label="Made in Create" className="rounded-3xl border border-foreground/10 bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-black">Made in Create</h2>
          <button type="button" onClick={() => songPicker.current?.click()} className="rounded-full border border-foreground/20 px-3 py-1 text-xs font-bold text-foreground/80 hover:border-primary hover:text-primary">Open a song file</button>
          <input ref={songPicker} type="file" accept=".riffsong,application/json" hidden data-testid="create-song-file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void openCreateFile(file) }} />
        </div>
        {songs.length === 0 ? (
          <p className="mt-3 text-sm text-foreground/55">No saved songs yet. Make one in <a href="#/create" className="font-bold text-primary underline underline-offset-2">Create</a> and hit Save, or tell Fret "save the song".</p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {songs.map((item) => (
              <li key={item.id} className="rounded-2xl border border-foreground/10 p-4">
                <p className="truncate font-black">{item.song.title}</p>
                <p className="mt-1 text-xs text-foreground/50">{item.song.style ?? getGenre(item.song.genreId).name} · {item.song.bpm} BPM · {formatDuration(item.song)} · {new Date(item.savedAt).toLocaleDateString()}</p>
                <div className="mt-3 flex gap-2">
                  <a href="#/create" onClick={() => openSavedSong(item)} className="rounded-full border border-primary/50 px-3 py-1 text-xs font-bold text-primary hover:bg-primary hover:text-background">Open in Create</a>
                  <button type="button" onClick={() => saveCreateFile(item)} className="rounded-full px-3 py-1 text-xs font-bold text-foreground/70 hover:bg-foreground/5 hover:text-primary">Save as a file<span className="sr-only">: {item.song.title}</span></button>
                  <button type="button" className="rounded-full px-3 py-1 text-xs font-bold text-foreground/45 hover:bg-red-500/15 hover:text-red-200"
                    onClick={() => { removeSavedSong(item.id); say(`"${item.song.title}" removed from the Library.`) }}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Recordings" className="rounded-3xl border border-foreground/10 bg-surface p-5">
        <h2 className="text-lg font-black">Recordings</h2>
        {recordings.length === 0 ? (
          <p className="mt-3 text-sm text-foreground/55">No takes in the current project yet. Record in the Studio and every take lists here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-foreground/5">
            {recordings.map((recording) => (
              <li key={recording.audioId} className="flex flex-wrap items-center gap-3 py-2.5">
                <button type="button" aria-label={`Play ${recording.name}`} onClick={() => void previewStored(recording.audioId)} className="grid h-9 w-9 place-items-center rounded-full border border-primary/50 text-primary hover:bg-primary hover:text-background">▶</button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{recording.name}</span>
                  <span className="block text-xs text-foreground/45">{recording.trackName} · {recording.duration.toFixed(1)}s · {new Date(recording.createdAt).toLocaleString()}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Sound effects" className="rounded-3xl border border-foreground/10 bg-surface p-5">
        <h2 className="text-lg font-black">Sound effects <span className="text-sm font-bold text-foreground/45">(synthesized, free to use)</span></h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {SFX_PRESETS.map((preset) => (
            <li key={preset.id} className="rounded-2xl border border-foreground/10 p-4">
              <p className="font-black">{preset.emoji} {preset.name}</p>
              <p className="mt-1 text-xs text-foreground/50">{preset.description}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => void previewSfx(preset)} className="rounded-full border border-primary/50 px-3 py-1 text-xs font-black text-primary hover:bg-primary hover:text-background">▶ Preview</button>
                <button type="button" onClick={() => void sfxToStudio(preset)} className="rounded-full border border-foreground/20 px-3 py-1 text-xs font-bold hover:border-primary">Send to Studio</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Samples" className="rounded-3xl border border-foreground/10 bg-surface p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-black">Your samples</h2>
          <button type="button" onClick={() => fileInput.current?.click()} className="ml-auto rounded-full bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-background hover:bg-secondary">
            Import sample
          </button>
          <input ref={fileInput} type="file" accept="audio/*,.wav,.mp3,.m4a,.ogg,.flac" multiple hidden aria-label="Import sample files"
            onChange={(event) => { void importSamples(event.target.files); event.target.value = '' }} />
        </div>
        {samples.length === 0 ? (
          <p className="mt-3 text-sm text-foreground/55">No samples yet. Import your own WAV/MP3 one-shots and loops — they stay on this device.</p>
        ) : (
          <ul className="mt-3 divide-y divide-foreground/5">
            {samples.map((sample) => (
              <li key={sample.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <button type="button" aria-label={`Play ${sample.name}`} onClick={() => void previewStored(sample.id)} className="grid h-9 w-9 place-items-center rounded-full border border-primary/50 text-primary hover:bg-primary hover:text-background">▶</button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{sample.name}</span>
                  <span className="block text-xs text-foreground/45">{(sample.size / 1024).toFixed(0)} KB · {new Date(sample.addedAt).toLocaleDateString()}</span>
                </span>
                <button type="button" onClick={() => void storedToStudio(sample.id, sample.name)} className="rounded-full border border-foreground/20 px-3 py-1 text-xs font-bold hover:border-primary">Send to Studio</button>
                <button type="button" onClick={() => { void deleteSample(sample.id).then(refresh).catch(fail) }} className="rounded-full px-3 py-1 text-xs font-bold text-foreground/45 hover:bg-red-500/15 hover:text-red-200">Delete</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
