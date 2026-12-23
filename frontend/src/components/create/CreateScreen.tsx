import { hasLyrics, songLyricsText, withSectionLyrics } from '../../song/songLyrics'
import { LyricLane } from './LyricLane'
import { registerSongEditor } from '../../lyrics/sheet'
import { LyricTools } from './LyricTools'
import { setCurrentGenre } from '../../lib/currentGenre'
import { PAGE_TITLE } from '../ui/PlayButton'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { takePendingBassImport } from '../../beatmaker/midiImport'
import { NOTE_NAMES } from '../../beatmaker/theory'
import { dispatchRiffPrompt, dispatchStudio, publishBeatStatus, registerSongPromptHandler, registerSongRiffHandler, type SongRiffRequest, type StudioAction } from '../../assistant/bus'
import type { Mood } from '../../assistant/engine'
import { askSongLive, probeSongLive } from '../../assistant/liveSong'
import type { LiveState } from '../../assistant/live'
import { ASSISTANT_NAME } from '../../assistant/persona'
import { describeOutcome, genreButtons, metalKindButtons, moodButtons, respondSong, rockKindButtons, vocalPresetForSong, type PlayCommand, type SongReply } from '../../assistant/songBrain'
import type { SamplerTarget } from '../../assistant/kitBrain'
import type { DrumVoice } from '../../beatmaker/genres/types'
import { sampleLabel, type SampleRef } from '../../song/samples'
import { SamplesUnavailable, searchSamples } from '../../services/freesound'
import { sendToStudio } from '../../studio/storage'
import { applyEdits, type SongEdit } from '../../song/edit'
import { generateSong } from '../../song/generate'
import { commit, currentVersion, goTo, loadHistory, redo, saveHistory, undo, type SongHistory } from '../../song/history'
import { sectionName, type SongSpec } from '../../song/spec'
import { MIX_REQUEST } from '../../mix/request'
import { applyThemeRequest, followGenre } from '../../theme/store'
import { FretBot } from '../assistant/FretBot'
import { FretChat } from '../assistant/FretChat'
import { addBot, addUser, historyForLive, resolveMessage, type MessageAction } from '../../assistant/fretChat'
import { openAddAudio, registerAudioHandler } from '../audio/addAudioBus'
import { SongCard } from './SongCard'
import { CreateHeader } from './CreateHeader'
import { isSaved, listSavedSongs, SAVE_SONG, SAVED_SONGS_EVENT, saveSong } from '../../song/savedSongs'
import { BandStagePanel } from '../stage/BandStage'
import { BandView } from './BandView'
import { partInstrument } from '../../stage/instruments'
import { getGuitarTuning } from '../../song/guitar'
import { SongKitPanel } from './SongKitPanel'
import { SongLanes } from './SongLanes'
import { openInstrument } from '../instruments/instrumentTab'
import { soundOptionActions } from '../../assistant/soundChat'
import { useSongPlayer } from './useSongPlayer'
import { PickOne, type Side } from './PickOne'
import { getGenre } from '../../beatmaker/genres'
import { newSeed, seededRandom } from '../../song/random'

const DESCRIBE_IDEAS = [
  'Shoegaze song with fuzzy wide guitars and a deep sub bass',
  'Dark trap beat with a gliding 808 and glassy bells',
  'Synthwave song at 110 with lush pads and roomy drums',
  'Doom song with huge fuzz guitars',
]

const QUICK_ASKS = ['Song kit', 'Fix my mix', 'Something totally different', 'Heavier', 'Faster', 'Live acoustic drums', 'Distorted guitars', 'Picked bass guitar', 'Make the lead a sax', 'Piano chords', 'Deep 808 bass', 'Real recorded drums', 'Another chorus', 'What instruments do you have?']

/** Decodes audio to raw samples (at most two channels). */
async function decodeClip(bytes: ArrayBuffer): Promise<{ sampleRate: number; channels: Float32Array[] }> {
  const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const context = new AudioContextClass()
  try {
    const buffer = await context.decodeAudioData(bytes)
    return { sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, index) => buffer.getChannelData(index).slice()) }
  } finally {
    void context.close()
  }
}

/** Downloads and decodes the song's real drum hits (Freesound) for offline renders. */
async function decodeSongSamples(song: SongSpec): Promise<Partial<Record<DrumVoice, AudioBuffer>>> {
  const [{ validSample }, { sampleBytes }] = await Promise.all([import('../../song/samples'), import('../../services/freesound')])
  const samples: Partial<Record<DrumVoice, AudioBuffer>> = {}
  if (!song.samples || !Object.keys(song.samples).length) return samples
  const context = new AudioContext()
  try {
    for (const [voice, sample] of Object.entries(song.samples)) {
      const url = validSample(sample)?.url
      if (url) samples[voice as DrumVoice] = await context.decodeAudioData(await sampleBytes(url)).catch(() => undefined as unknown as AudioBuffer)
    }
  } finally {
    void context.close()
  }
  return samples
}

/** The main screen: talk to Fret, Fret writes and edits the song. Hand controls live in the Parts lanes. */
/** The section the lyric lane shows: the one selected on the song card, else the first verse. */
function lyricSection(song: SongSpec, selected: number | undefined): number {
  if (selected !== undefined && song.sections[selected]) return selected
  const verse = song.sections.findIndex((section) => section.kind === 'verse')
  return verse >= 0 ? verse : 0
}

export function CreateScreen() {
  const [history, setHistory] = useState<SongHistory>(loadHistory)
  const historyRef = useRef(history)
  historyRef.current = history
  const song = currentVersion(history)?.song
  const [savedSongs, setSavedSongs] = useState(listSavedSongs)
  useEffect(() => {
    const refresh = () => setSavedSongs(listSavedSongs())
    window.addEventListener(SAVED_SONGS_EVENT, refresh)
    return () => window.removeEventListener(SAVED_SONGS_EVENT, refresh)
  }, [])
  const saved = useMemo(() => (song ? isSaved(song, savedSongs) : false), [song, savedSongs])
  const saveToLibrary = useCallback((target: SongSpec) => {
    try {
      const { updated } = saveSong(target)
      addBot(`💾 Saved "${target.title}" to your Library${updated ? ', over the older copy with that name' : ''}. Open it any time from Library → Songs. Rename it first if you want to keep both.`)
    } catch {
      addBot(`I couldn't save "${target.title}": this browser's storage is full. Delete a saved song in the Library and try again.`)
    }
  }, [])
  const saveRef = useRef(saveToLibrary)
  saveRef.current = saveToLibrary
  useEffect(() => { setCurrentGenre(song?.genreId) }, [song?.genreId])
  const [busy, setBusy] = useState(false)
  const [live, setLive] = useState<LiveState>('checking')
  const [flash, setFlash] = useState<Mood>()
  const [lyricsOpen, setLyricsOpen] = useState(false)
  const [guiding, setGuiding] = useState(false)
  const [exportingPack, setExportingPack] = useState(false)
  const [exportError, setExportError] = useState<string>()
  /** The genre asked for with "make one like a song" (e.g. "…as punk"), used when the audio arrives. */
  const listenGenre = useRef<string | undefined>(undefined)
  const [selected, setSelected] = useState<number>()
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const [exporting, setExporting] = useState<string>()
  const draftRef = useRef<((text: string) => void) | undefined>(undefined)
  /** A "Pick one" version playing in place of the song, until it's kept or dropped. */
  const [preview, setPreview] = useState<{ song: SongSpec; side: Side }>()
  const player = useSongPlayer(preview?.song ?? song)
  // The guide melody stops with the song; the lyric lane shows Hear it again.
  useEffect(() => { if (!player.playing) setGuiding(false) }, [player.playing])
  useEffect(() => { setPreview(undefined) }, [history])

  useEffect(() => { saveHistory(history) }, [history])
  useEffect(() => { followGenre(song?.genreId) }, [song?.genreId])
  useEffect(() => { void probeSongLive().then((ok) => setLive(ok ? 'live' : 'offline')) }, [])
  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(undefined), 2400)
    return () => window.clearTimeout(timer)
  }, [flash])
  useEffect(() => {
    if (song) publishBeatStatus({ ready: true, playing: player.playing, genreId: song.genreId, bpm: song.bpm, root: song.root, scale: song.scale })
  }, [song, player.playing])

  const mood: Mood = busy ? 'thinking' : flash ?? (player.playing ? 'rocking' : 'idle')

  /** Applies edits as one new version. Returns the new song (or the old one if nothing changed). */
  const runEdits = useCallback((edits: SongEdit[], base: SongSpec | undefined): { song: SongSpec | undefined; text: string } => {
    if (!edits.length) return { song: base, text: '' }
    const outcome = applyEdits(base ?? generateSong('post-punk', { title: 'Untitled' }), edits)
    if (!outcome.summaries.length) return { song: base, text: describeOutcome([], outcome.errors) }
    const note = outcome.summaries.join(', ')
    setHistory((current) => commit(current, outcome.song, note))
    // Point the Parts lanes at the one section Fret just changed, so the change is in view.
    const touched = editedSection(edits)
    if (touched !== undefined && touched < outcome.song.sections.length) setSelected(touched)
    return { song: outcome.song, text: describeOutcome(outcome.summaries, outcome.errors) }
  }, [])

  const runPlay = useCallback((command: PlayCommand | undefined, current: SongSpec | undefined) => {
    if (!command || !current) return
    if (command.type === 'stop') { player.stop(); return }
    const index = command.section ? command.section - 1 : 0
    if (command.type === 'loop') { player.setLoopSection(index); setSelected(index) } else if (command.section) setSelected(index)
    void player.play(index, current)
  }, [player])

  const exportDawPack = useCallback(async () => {
    const current = currentVersion(historyRef.current)?.song
    if (!current || exportingPack) return
    setExportingPack(true)
    setExportError(undefined)
    try {
      player.stop()
      const [{ exportSongDawPack }, { download }] = await Promise.all([
        import('../../export/engine/dawPackAudio'),
        import('../../studio/engine/mixdown'),
      ])
      const result = await exportSongDawPack(current)
      download(result.blob, result.name)
      addBot(`📦 Exported ${result.name} — mix, stems, MIDI and README inside. Drop the stems at bar 1 in Ableton, FL Studio, Audacity, GarageBand, Reaper or any other DAW and they line up.`)
    } catch (reason) {
      setExportError(reason instanceof Error ? reason.message : 'DAW export failed.')
    } finally {
      setExportingPack(false)
    }
  }, [exportingPack, player])

  /** Records the song once in real time, hands it to the Studio with a fitting vocal preset, and opens the Studio. */
  const singOver = useCallback(async (current: SongSpec, actions?: StudioAction[]) => {
    const vocal = actions ?? [{ type: 'genre', id: current.genreId }, { type: 'tempo', bpm: current.bpm }, vocalPresetForSong(current).action] satisfies StudioAction[]
    try {
      const blob = await player.bounce()
      await sendToStudio(`${current.title} (instrumental)`, blob)
      for (const action of vocal) dispatchStudio(action)
      if (hasLyrics(current)) dispatchStudio({ type: 'setLyrics', text: songLyricsText(current) })
      window.location.hash = '#/studio'
    } catch (reason) {
      addBot(`Didn't make it to the Studio: ${reason instanceof Error ? reason.message : 'recording failed'}`)
      setFlash('confused')
    }
  }, [player]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Search results per drum, so "another snare" moves to the next one instead of searching again. */
  const sampleCursor = useRef(new Map<DrumVoice, { description: string; results: SampleRef[]; index: number; page: number; more: boolean }>())

  /** Finds real hits on Freesound for each drum and puts the best match in. */
  const findSamples = useCallback(async (request: NonNullable<SongReply['samples']>, base: SongSpec) => {
    const pendingId = addBot(`🔎 Digging through Freesound for ${request.voices.map(sampleLabel).join(', ')}…`, { pending: true })
    setBusy(true)
    const edits: SongEdit[] = []
    const misses: string[] = []
    let problem: string | undefined
    try {
      for (const voice of request.voices) {
        const previous = sampleCursor.current.get(voice)
        let cursor = request.next && previous ? { ...previous, index: previous.index + 1 } : { description: request.description, results: [] as SampleRef[], index: 0, page: 0, more: true }
        if (cursor.index >= cursor.results.length) {
          if (!cursor.more) cursor = { ...cursor, index: 0 }
          else {
            const found = await searchSamples(voice, cursor.description, cursor.page + 1)
            cursor = { ...cursor, results: [...cursor.results, ...found.results], page: cursor.page + 1, more: found.more }
          }
        }
        // Skip the one already in the song when asking for another.
        if (cursor.results[cursor.index]?.id === base.samples?.[voice]?.id && cursor.index + 1 < cursor.results.length) cursor.index += 1
        sampleCursor.current.set(voice, cursor)
        const pick = cursor.results[cursor.index]
        if (pick) edits.push({ type: 'set_sample', voice, sample: pick })
        else misses.push(sampleLabel(voice))
      }
    } catch (reason) {
      problem = reason instanceof Error ? reason.message : 'Sample search failed.'
      // No Freesound here: the bundled recorded kit still gives real drums.
      if (reason instanceof SamplesUnavailable && !edits.length && base.kit.set !== 'acoustic') {
        edits.push({ type: 'set_instrument', part: 'drums', instrument: 'acoustic' })
        problem = `${problem} So I put the built-in recorded acoustic kit on for now.`
      }
    }
    const result = runEdits(edits, base)
    const credit = edits.some((edit) => edit.type === 'set_sample' && edit.sample?.license === 'CC BY') ? ' CC BY sounds need a credit if you release the song; the credits are on the song card.' : ''
    const miss = misses.length ? ` Found nothing for "${[request.description, misses.join(', ')].filter(Boolean).join(' ')}", try other words.` : ''
    const freesound = edits.some((edit) => edit.type === 'set_sample')
    const body = [problem ?? '', freesound ? `${result.text}${credit} Say "another ${sampleLabel(request.voices[0]).split(' ').pop()}" to hear the next one, or "back to synth drums".` : '', miss].filter(Boolean).join(' ').trim()
    resolveMessage(pendingId, body || 'No samples found.')
    setFlash(edits.length ? 'ready' : 'confused')
    setBusy(false)
    if (edits.length && result.song && !player.playing) runPlay({ type: 'play' }, result.song)
  }, [player.playing, runEdits, runPlay])

  /** Listens to an uploaded or recorded song and writes a new one in its spirit. */
  const makeLike = useCallback(async (audio: Blob, label: string) => {
    const genre = listenGenre.current
    listenGenre.current = undefined
    const pendingId = addBot(`🎧 Listening to ${label}…`, { pending: true })
    setBusy(true)
    setFlash('thinking')
    let body: string
    try {
      const [{ analyzeSong }, { songLike }, bytes] = await Promise.all([import('../../song/listen'), import('../../song/like'), audio.arrayBuffer()])
      const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const context = new AudioContextClass()
      let features
      try {
        const buffer = await context.decodeAudioData(bytes)
        // Let "Listening…" paint before the number crunching.
        await new Promise((resolve) => setTimeout(resolve, 30))
        features = analyzeSong({ sampleRate: buffer.sampleRate, channels: Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, index) => buffer.getChannelData(index)) })
      } finally {
        void context.close()
      }
      const like = songLike(features, seededRandom(newSeed()), genre)
      const base = currentVersion(historyRef.current)?.song
      const result = runEdits([like.edit], base)
      const name = getGenre(like.genreId).name
      if (result.song && result.song !== base) {
        player.setLoopSection(undefined)
        setSelected(undefined)
        const band = (['bass', 'chords', 'lead'] as const).map((part) => result.song!.sounds[part].name.toLowerCase()).join(', ')
        body = `🎧 I heard ${like.heard.join(', ')}. ${genre ? `You asked for ${name}` : `That's closest to ${name}`}, so here's a brand-new ${name} song in that spirit: "${result.song.title}" with ${band}. Every part is freshly written, nothing is copied. These are estimates, so if it's off, say "faster", "make it punk", "cleaner guitars" or hit Next.`
        runPlay({ type: 'play' }, result.song)
        setFlash('rocking')
      } else {
        body = result.text || "I couldn't turn that into a song. Try another part of it."
        setFlash('confused')
      }
    } catch (reason) {
      body = reason instanceof Error && /short/.test(reason.message) ? reason.message : "I couldn't read that audio. Try an MP3, WAV or M4A, or record it playing for 20 seconds."
      setFlash('confused')
    } finally {
      setBusy(false)
    }
    resolveMessage(pendingId, body)
  }, [player, runEdits, runPlay])

  /**
   * Listens to a song's instruments and puts their effects (distortion, chorus, echo, room) on
   * the current song. A quick read of the mix lands first; when the local server runs, Demucs
   * stems follow for a closer listen.
   */
  const copyFx = useCallback(async (audio: Blob, label: string, fileName?: string) => {
    const pendingId = addBot(`🎛️ Listening to the instruments in ${label}…`, { pending: true })
    setBusy(true)
    setFlash('thinking')
    const describe = (lines: string[]) => lines.map((line) => `• ${line}`).join('\n')
    let stemsWorth = false
    try {
      const [{ analyzeInstrumentFx }, bytes] = await Promise.all([import('../../song/fxMatch'), audio.arrayBuffer()])
      const mix = await decodeClip(bytes)
      await new Promise((resolve) => setTimeout(resolve, 30))
      let base = currentVersion(historyRef.current)?.song
      let made = ''
      if (!base) {
        // Nothing to put the sound on yet: write a song in its spirit first.
        const [{ analyzeSong }, { songLike }] = await Promise.all([import('../../song/listen'), import('../../song/like')])
        const like = songLike(analyzeSong(mix), seededRandom(newSeed()))
        base = runEdits([like.edit], undefined).song
        made = base ? `There was no song yet, so I wrote a new ${getGenre(base.genreId).name} one in its spirit, "${base.title}". ` : ''
      }
      const match = analyzeInstrumentFx(mix, {}, base?.bpm)
      // The drum tone (kick, snare, hats) and the closest bass rig, on top of the effects.
      const { matchDrumTone, closestBassRig } = await import('../../song/drumTone')
      const mono = new Float32Array(Math.min(mix.channels[0].length, mix.sampleRate * 45))
      for (const channel of mix.channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / mix.channels.length
      const drumTone = matchDrumTone(mono, mix.sampleRate)
      const rig = closestBassRig(match.parts.bass, base?.genreId)
      const edits: SongEdit[] = [
        ...(rig ? [{ type: 'bass_rig', ...rig } as SongEdit] : []),
        ...match.edits.filter((edit) => !(rig && edit.type === 'design_sound' && edit.part === 'bass')),
        ...(drumTone ? [{ type: 'design_sound', part: 'drums', settings: drumTone.settings } as SongEdit] : []),
      ]
      const result = runEdits(edits, base)
      const lines = [...match.summary.filter((line) => !line.startsWith('Drums')), ...(drumTone ? [`Drums: ${drumTone.readings.join(', ')}${drumTone.confidence === 'low' ? ' (rough guess through the mix)' : ''}`] : []), ...(rig ? [`Bass rig: ${result.song?.sounds.bass.name ?? `${rig.model}, ${rig.amp}`}`] : [])]
      resolveMessage(pendingId, `🎛️ ${made}Here's what I heard:\n${describe(lines)}\nPut that sound on ${made ? 'it' : 'your song'}. Your notes stayed the same, only the sound changed. These are estimates, so trust your ears: say "less distortion", "deeper kick", "go back to the drums from before" or "undo".`)
      setFlash('rocking')
      if (result.song) runPlay({ type: 'play' }, result.song)
      stemsWorth = Boolean(fileName)
    } catch (reason) {
      resolveMessage(pendingId, reason instanceof Error && /short/.test(reason.message) ? reason.message : "I couldn't read that audio. Try an MP3, WAV or M4A, or record it playing for 20 seconds.")
      setFlash('confused')
    } finally {
      setBusy(false)
    }
    if (!stemsWorth || !fileName) return
    // A closer listen with each instrument on its own, when Demucs runs on this computer.
    const { serverAvailable, splitWithServer } = await import('../../studio/vocalSplit')
    if (!(await serverAvailable())) return
    const stemId = addBot('🎚️ The Riffmancer server is running, so I\'m also splitting it into stems for a closer listen. That takes a few minutes; keep working meanwhile.', { pending: true })
    try {
      const stems = await splitWithServer(new File([audio], fileName, { type: audio.type }), () => undefined)
      const [{ analyzeInstrumentFx }, mix, bass, other, drums] = await Promise.all([
        import('../../song/fxMatch'), audio.arrayBuffer().then(decodeClip), decodeClip(stems.bass), decodeClip(stems.other), decodeClip(stems.drums),
      ])
      const base = currentVersion(historyRef.current)?.song
      const match = analyzeInstrumentFx(mix, { bass, other, drums }, base?.bpm)
      const result = runEdits(match.edits, base)
      resolveMessage(stemId, `🎚️ Listened again with each instrument on its own:\n${describe(match.summary)}\nUpdated your song with these. Say "undo" to go back to the first guess.`)
      if (result.song && !player.playing) runPlay({ type: 'play' }, result.song)
    } catch (reason) {
      resolveMessage(stemId, `The stem split didn't work (${reason instanceof Error ? reason.message : 'unknown problem'}), so the first guess stays.`)
    }
  }, [player, runEdits, runPlay])

  /** Handles a request. echo adds it to the chat first (buttons); typed messages are already there. */
  const send = useCallback(async (raw: string, echo = true) => {
    const text = raw.trim()
    if (!text || busy) return
    if (echo) addUser(text)
    const base = currentVersion(historyRef.current)?.song
    // Jamming on a keyboard (what the old Jam page did) is Play along on the Instruments page.
    if (base && /\b(play along|midi|my keyboard|piano keys)\b/i.test(text) && !/\b(make|write|add|give)\b/i.test(text)) {
      addBot('🎹 Opened Play along on Instruments → Keys. Play your MIDI keyboard, the screen keys, or the computer keys A to \', with the song\'s own sounds, locked to its key. Hit play there to jam over the song.')
      openInstrument('keys')
      return
    }
    if (base && MIX_REQUEST.test(text.toLowerCase())) { void fixMixRef.current(); return }
    if (SAVE_SONG.test(text)) {
      if (base) saveRef.current(base)
      else addBot('There\'s no song to save yet. Pick a style or tell me what to make first.')
      return
    }
    const reply = respondSong(text, base, { hasSound: Boolean(lastSound.current), focus: selectedRef.current })

    if (reply.unknown && live === 'live') {
      const pendingId = addBot('Thinking…', { pending: true })
      setBusy(true)
      try {
        const answer = await askSongLive(historyForLive(), base, fetch, { section: selectedRef.current, playing: player.playing })
        const result = runEdits(answer.edits, base)
        const body = [answer.answer, answer.edits.length && !answer.answer ? result.text : ''].filter(Boolean).join(' ') || result.text || 'Done.'
        resolveMessage(pendingId, body, { live: true })
        setFlash('ready')
        if (answer.edits.length && result.song) runPlay({ type: 'play' }, result.song)
      } catch {
        resolveMessage(pendingId, reply.text)
        setFlash('confused')
      } finally {
        setBusy(false)
      }
      return
    }

    if (reply.studio || reply.sendToStudio) {
      addBot(reply.text)
      setFlash(reply.mood)
      if (reply.sendToStudio && base) void singOver(base, reply.studio)
      else {
        reply.studio?.filter((action) => action.type === 'customPreset' || action.type === 'matchReference').forEach(dispatchStudio)
        if (reply.studio?.some((action) => action.type === 'matchReference')) window.location.hash = '#/studio'
      }
      return
    }

    if (reply.learn) {
      addBot(reply.text)
      window.location.hash = '#/learn'
      return
    }

    if (reply.riffLab) {
      addBot(reply.text)
      dispatchRiffPrompt(text)
      window.location.hash = '#/riff'
      return
    }

    if (reply.listen) {
      listenGenre.current = reply.listen.genre
      addBot(reply.text)
      openAddAudio(reply.listen.fx ? 'fx' : 'like')
      setFlash(reply.mood)
      return
    }

    if (reply.sampler) {
      if (reply.text) addBot(reply.text)
      if (reply.sampler === true) openAddAudio('sound')
      else void placeSoundRef.current(reply.sampler)
      return
    }

    if (reply.bandlab) {
      addBot(reply.text)
      if (base) void sendToBandlabRef.current()
      else addBot('Make a song first, then I can pack it for BandLab.')
      return
    }

    if (reply.samples && base) {
      await findSamples(reply.samples, base)
      return
    }

    if (reply.theme) {
      applyThemeRequest(reply.theme)
      addBot(reply.text)
      return
    }

    if (reply.history) {
      setHistory((current) => (reply.history === 'undo' ? undo(current) : redo(current)))
      addBot(reply.text)
      return
    }
    if (reply.exportDawPack) void exportDawPack()
    const result = runEdits(reply.edits, base)
    const isNew = reply.edits.some((edit) => edit.type === 'new_song')
    const body = isNew && result.song ? `${reply.text.replace(/song coming up(.*?)\./, `song$1: "${result.song.title}".`)}` : result.text || reply.text
    // After a sound swap, the next few choices for that instrument as buttons.
    addBot(body, reply.soundOptions && result.song ? { actions: soundOptionActions(result.song, reply.soundOptions) } : {})
    setFlash(reply.mood)
    if (isNew) { player.setLoopSection(undefined); setSelected(undefined) }
    runPlay(reply.play, result.song ?? base)
  }, [busy, exportDawPack, live, player, runEdits, runPlay, singOver, findSamples])

  const sendToBandlabRef = useRef<() => Promise<void>>(async () => undefined)
  const placeSoundRef = useRef<(wants?: SamplerTarget) => Promise<void>>(async () => undefined)
  const sendRef = useRef(send)
  sendRef.current = send
  // Requests typed on other pages arrive here already in the chat.
  useEffect(() => registerSongPromptHandler((text) => void sendRef.current(text, false)), [])
  const makeLikeRef = useRef(makeLike)
  makeLikeRef.current = makeLike
  useEffect(() => registerAudioHandler('like', (handOff) => void makeLikeRef.current(handOff.audio, handOff.label)), [])
  const copyFxRef = useRef(copyFx)
  copyFxRef.current = copyFx
  useEffect(() => registerAudioHandler('fx', (handOff) => void copyFxRef.current(handOff.audio, handOff.label, handOff.fileName)), [])

  // A riff from the Riff Lab: a new song in its tempo and key, with the riff looping on top.
  const fromRiff = useCallback((request: SongRiffRequest) => {
    const base = currentVersion(historyRef.current)?.song
    const result = runEdits([
      { type: 'new_song', genre: request.genre, bpm: request.bpm, root: request.root, scale: request.scale },
      { type: 'set_riff', riff: request.riff, progression: request.progression, instrument: request.instrument },
    ], base)
    if (result.song && result.song !== base) {
      player.setLoopSection(undefined)
      setSelected(undefined)
      addBot(`🎸 Built a ${getGenre(result.song.genreId).name} song around your riff: "${result.song.title}", ${result.song.bpm} BPM. Your riff loops on the ${request.riff.part === 'bass' ? 'bass' : 'lead'}, and the chords follow it. Try "more energy in the chorus", hit Next for a different band, or say "take my riff out".`)
      runPlay({ type: 'play' }, result.song)
      setFlash('rocking')
    } else addBot(result.text || "I couldn't build a song around that riff.")
  }, [player, runEdits, runPlay])
  const fromRiffRef = useRef(fromRiff)
  fromRiffRef.current = fromRiff
  useEffect(() => registerSongRiffHandler((request) => fromRiffRef.current(request)), [])

  // A bassline transcribed from a stem in the Player arrives here (it used to open the old Jam page).
  useEffect(() => {
    const pending = takePendingBassImport()
    if (!pending) return
    const edits: SongEdit[] = [{ type: 'set_tempo', bpm: Math.round(pending.bpm) }, { type: 'set_key', root: pending.root, scale: pending.scale }, { type: 'set_bass', pattern: pending.pattern }]
    if (pending.progression.length) edits.push({ type: 'set_progression', progression: pending.progression })
    const result = runEdits(edits, currentVersion(historyRef.current)?.song)
    addBot(`🎸 The bassline from "${pending.sourceTitle}" (${pending.stem}) is now the bass of ${result.song ? `"${result.song.title}"` : 'this song'}: ${pending.pattern}, in ${NOTE_NAMES[pending.root]} ${pending.scale}. It's an estimate, so trust your ears. Say "new bass line" to go back.`)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** Song kit buttons and dials: apply, say what changed, keep the music going. */
  const kitEdit = useCallback((edit: SongEdit) => {
    const base = currentVersion(historyRef.current)?.song
    if (!base) return
    const result = runEdits([edit], base)
    if (result.text) addBot(`🧰 ${result.text}`)
    if (result.song && !player.playing) runPlay({ type: 'play' }, result.song)
  }, [player.playing, runEdits, runPlay])

  /** Packs the song for BandLab: MIDI, drum patterns, a WAV per part and a mix, in one zip. */
  const sendToBandlab = useCallback(async () => {
    const base = currentVersion(historyRef.current)?.song
    if (!base || exporting) return
    setExporting('Packing…')
    // Rendering swaps Tone's audio context for a while; the live song would fight it.
    if (player.playing) player.stop()
    const pendingId = addBot('📦 Packing the song for BandLab…', { pending: true })
    try {
      const { bandlabZip, bandlabFileName } = await import('../../song/export/bandlab')
      // Real drum hits from Freesound go into the stems too.
      const samples = await decodeSongSamples(base)
      const zip = await bandlabZip(base, { samples, onStage: (text) => setExporting(text) })
      const url = URL.createObjectURL(zip)
      const link = document.createElement('a')
      link.href = url
      link.download = bandlabFileName(base)
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10000)
      resolveMessage(pendingId, `📦 Downloaded ${bandlabFileName(base)}: song.mid (a track per part${base.songKit ? ', drum patterns A to D in drum-patterns.mid' : ''}), MIDI per part, a WAV per part, mix.wav and a README. In BandLab Studio set ${base.bpm} BPM, then drag the files in. Swap in BandLab's own instruments on the MIDI tracks, or keep Riffmancer's sound with the WAVs.`)
    } catch (reason) {
      resolveMessage(pendingId, `Couldn't pack it: ${reason instanceof Error ? reason.message : 'unknown problem'}.`)
    } finally {
      setExporting(undefined)
    }
  }, [exporting, player])

  sendToBandlabRef.current = sendToBandlab

  /** The self-fixing mix: measure every part, fix levels and EQ, set release loudness, then play it. */
  const [mixing, setMixing] = useState<string>()
  const fixMix = useCallback(async () => {
    const base = currentVersion(historyRef.current)?.song
    if (!base || mixing || exporting) return
    setMixing('Listening…')
    // Measuring renders offline, which swaps Tone's audio context; the live song would fight it.
    const wasPlaying = player.playing
    if (wasPlaying) player.stop()
    const pendingId = addBot('🎚️ Listening to every part on its own to fix the mix…', { pending: true })
    try {
      const [{ autoMix }, { mixSummary }] = await Promise.all([import('../../mix/autoMix'), import('../../mix/plan')])
      const samples = await decodeSongSamples(base)
      const { song: mixed, mix } = await autoMix(base, { samples, onStage: (text) => setMixing(text) })
      setHistory((current) => commit(current, mixed, 'fixed the mix'))
      resolveMessage(pendingId, mixSummary(mix))
      runPlay({ type: 'play' }, mixed)
    } catch (reason) {
      resolveMessage(pendingId, `Couldn't fix the mix: ${reason instanceof Error ? reason.message : 'unknown problem'}.`)
    } finally {
      setMixing(undefined)
    }
  }, [mixing, exporting, player, runPlay])
  const fixMixRef = useRef<() => Promise<void>>(async () => undefined)
  fixMixRef.current = fixMix

  // The sampler: the last sound brought in, so "make it the snare" can move it.
  const lastSound = useRef<{ mono: Float32Array; sampleRate: number; label: string } | undefined>(undefined)
  const placeSound = useCallback(async (wants?: SamplerTarget) => {
    const sound = lastSound.current
    if (!sound) { addBot('Bring a sound in first: say "sampler" or use + Add audio.'); return }
    const pendingId = addBot(`🥁 Cutting ${sound.label} into the sampler…`, { pending: true })
    try {
      const [{ planSampler, cutHit }, { saveMySample }, { default: toWav }] = await Promise.all([import('../../song/sampler'), import('../../services/mySamples'), import('audiobuffer-to-wav')])
      const drumWish = wants && !['bass', 'chords', 'lead'].includes(wants) ? (wants as DrumVoice) : undefined
      const plan = planSampler(sound.mono, sound.sampleRate, drumWish ?? (wants ? 'instrument' : undefined))
      if (!plan) { resolveMessage(pendingId, "I couldn't find a clear sound in that. Try a closer, louder recording with a little silence around it."); return }
      const save = async (data: Float32Array) => {
        const buffer = new AudioBuffer({ numberOfChannels: 1, length: data.length, sampleRate: sound.sampleRate })
        buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
        return saveMySample(toWav(buffer))
      }
      const name = sound.label.replace(/^(your |the )/i, '').replace(/["“”]/g, '').slice(0, 40) || 'Your sound'
      let base = currentVersion(historyRef.current)?.song
      let made = ''
      if (!base) {
        base = runEdits([{ type: 'new_song', genre: 'post-punk' }, { type: 'song_kit', fresh: true }], undefined).song
        made = base ? `There was no song yet, so I wrote a post punk song kit to hear it in, "${base.title}". ` : ''
      }
      const edits: SongEdit[] = []
      let said = ''
      if (plan.kind === 'instrument') {
        const data = cutHit(sound.mono, sound.sampleRate, plan.hit)
        const part = wants === 'bass' || wants === 'chords' || wants === 'lead' ? wants : plan.midi < 48 ? 'bass' : 'lead'
        edits.push({ type: 'use_my_sound', part, sample: await save(data), root: Math.max(24, Math.min(96, plan.midi)), name })
        said = `It has a pitch (about MIDI note ${plan.midi}), so it now plays the ${part === 'chords' ? 'chords' : part} on every note, pitched up and down from there.`
      } else {
        const hits = plan.kind === 'kit' ? plan.hits : [{ voice: plan.voice, hit: plan.hit }]
        for (const { voice, hit } of hits) {
          const data = cutHit(sound.mono, sound.sampleRate, hit)
          const url = await save(data)
          edits.push({ type: 'set_sample', voice, sample: { source: 'mine', id: Date.now(), name: hits.length > 1 ? `${name} (${sampleLabel(voice)})` : name, author: 'you', license: 'Yours', licenseUrl: '', page: '', url, duration: data.length / sound.sampleRate } })
        }
        said = plan.kind === 'kit'
          ? `I sliced it at each hit and kept one of each kind: ${hits.map(({ voice }) => sampleLabel(voice)).join(', ')}.`
          : `It sounds like a ${sampleLabel(plan.voice)}, so it's on the ${sampleLabel(plan.voice)} now.`
      }
      const result = runEdits(edits, base)
      if (!result.song) { resolveMessage(pendingId, result.text || "I couldn't put that sound in the song."); return }
      const move: MessageAction[] = plan.kind === 'drum' || plan.kind === 'instrument'
        ? (['kick', 'snare', 'clap', 'hats'] as const).filter((drum) => plan.kind !== 'drum' || !plan.voice.toLowerCase().includes(drum.replace('hats', 'hat'))).map((drum) => ({ kind: 'ask', label: `Make it the ${drum === 'hats' ? 'hi-hat' : drum}`, text: `make it the ${drum === 'hats' ? 'hi-hat' : drum}` }))
        : []
      resolveMessage(pendingId, `🥁 ${made}${said} It's saved in this browser only. Say "make it the snare", "put it on the bass" or "undo" to move it.`, move.length ? { actions: move } : {})
      setFlash('rocking')
      runPlay({ type: 'play' }, result.song)
    } catch (reason) {
      resolveMessage(pendingId, `I couldn't use that sound: ${reason instanceof Error ? reason.message : 'unknown problem'}.`)
    }
  }, [runEdits, runPlay])

  const takeSound = useCallback(async (audio: Blob, label: string) => {
    try {
      const clip = await decodeClip(await audio.arrayBuffer())
      const mono = new Float32Array(Math.min(clip.channels[0].length, clip.sampleRate * 30))
      for (const channel of clip.channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / clip.channels.length
      lastSound.current = { mono, sampleRate: clip.sampleRate, label }
      await placeSound()
    } catch {
      addBot("I couldn't read that audio. Try a WAV, MP3 or M4A, or record it again.")
    }
  }, [placeSound])
  const takeSoundRef = useRef(takeSound)
  takeSoundRef.current = takeSound
  useEffect(() => registerAudioHandler('sound', (handOff) => void takeSoundRef.current(handOff.audio, handOff.label)), [])

  // Beatbox: the mouth sounds become the kit, the rhythm becomes the drum beat.
  const takeBeatbox = useCallback(async (audio: Blob, label: string) => {
    const pendingId = addBot(`👄 Listening to ${label} for kicks, snares and hats…`, { pending: true })
    try {
      const clip = await decodeClip(await audio.arrayBuffer())
      const mono = new Float32Array(Math.min(clip.channels[0].length, clip.sampleRate * 30))
      for (const channel of clip.channels) for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / clip.channels.length
      const [{ beatboxToDrums, cutHit }, { saveMySample }, { default: toWav }] = await Promise.all([import('../../song/sampler'), import('../../services/mySamples'), import('audiobuffer-to-wav')])
      const beat = beatboxToDrums(mono, clip.sampleRate)
      if (!beat) { resolveMessage(pendingId, "I couldn't hear a groove in that. Beatbox a bar or two close to the mic: \"b\" for kick, \"k\" or \"pf\" for snare, \"ts\" for hats."); return }
      let base = currentVersion(historyRef.current)?.song
      let made = ''
      if (!base) {
        base = runEdits([{ type: 'new_song', genre: 'post-punk', bpm: Math.max(70, Math.min(180, beat.bpm)) }], undefined).song
        made = base ? `There was no song yet, so I wrote one at your tempo (${beat.bpm} BPM), "${base.title}". ` : ''
      }
      const edits: SongEdit[] = [{ type: 'set_drums', drums: beat.pattern }]
      for (const { voice, hit } of beat.kit) {
        const data = cutHit(mono, clip.sampleRate, hit)
        const buffer = new AudioBuffer({ numberOfChannels: 1, length: data.length, sampleRate: clip.sampleRate })
        buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
        const url = await saveMySample(toWav(buffer))
        edits.push({ type: 'set_sample', voice, sample: { source: 'mine', id: Date.now(), name: `Beatbox ${sampleLabel(voice)}`, author: 'you', license: 'Yours', licenseUrl: '', page: '', url, duration: data.length / clip.sampleRate } })
      }
      const result = runEdits(edits, base)
      if (!result.song) { resolveMessage(pendingId, result.text || "I couldn't put that beat in the song."); return }
      const lines = Object.entries(beat.pattern).map(([voice, line]) => `${sampleLabel(voice as DrumVoice)}: ${line}`)
      resolveMessage(pendingId, `👄 ${made}Heard ${beat.bars} bar${beat.bars === 1 ? '' : 's'} at about ${beat.bpm} BPM. Your sounds are the kit now (${beat.kit.map(({ voice }) => sampleLabel(voice)).join(', ')}), and your rhythm is the beat in every part:`, {
        list: lines,
        actions: [
          { kind: 'ask', label: 'Keep my beat, real drums', text: 'different drums' },
          { kind: 'ask', label: 'Undo', text: 'undo' },
        ],
      })
      setFlash('rocking')
      runPlay({ type: 'play' }, result.song)
    } catch (reason) {
      resolveMessage(pendingId, `I couldn't use that beatbox: ${reason instanceof Error ? reason.message : 'unknown problem'}.`)
    }
  }, [runEdits, runPlay])
  const takeBeatboxRef = useRef(takeBeatbox)
  takeBeatboxRef.current = takeBeatbox
  useEffect(() => registerAudioHandler('beatbox', (handOff) => void takeBeatboxRef.current(handOff.audio, handOff.label)), [])
  placeSoundRef.current = placeSound
  const handEdit = useCallback((edit: SongEdit, note: string) => {
    const base = currentVersion(historyRef.current)?.song
    if (!base) return
    const outcome = applyEdits(base, [edit])
    if (outcome.summaries.length) setHistory((current) => commit(current, outcome.song, note, true))
  }, [])

  const handSong = useCallback((next: SongSpec, note: string) => setHistory((current) => commit(current, next, note, true)), [])
  // Fret's lyric replies write into this song's undo history while Create is open.
  useEffect(() => registerSongEditor({ get: () => currentVersion(historyRef.current)?.song, set: handSong }), [handSong])

  const nextSong = () => {
    if (!song) return
    const result = runEdits([{ type: 'next_song' }], song)
    if (result.song && result.song !== song) {
      player.setLoopSection(undefined)
      setSelected(undefined)
      addBot(`⏭ ${result.text}`)
      runPlay({ type: 'play' }, result.song)
    } else if (result.text) addBot(result.text)
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      {song ? (
        <>
          <CreateHeader
            song={song}
            playing={player.playing}
            saved={saved}
            onPlay={() => (player.playing ? player.stop() : void player.play(0))}
            onNext={nextSong}
            onRename={(title) => handEdit({ type: 'set_title', title }, 'renamed')}
            onSave={() => saveToLibrary(song)}
            onStyle={(prompt) => void send(prompt)}
          />
          <SongCard
            song={song}
            history={history}
            position={player.position}
            selected={selected}
            loopSection={player.loopSection}
            onSelect={(index) => setSelected((current) => (current === index ? undefined : index))}
            onPlayFrom={(index) => void player.play(index)}
            onLoop={(index) => { player.setLoopSection(index); if (index !== undefined) void player.play(index) }}
            onAskAbout={(index) => draftRef.current?.(`In ${sectionName(song, index).toLowerCase()}, `)}
            onUndo={() => setHistory(undo)}
            onRedo={() => setHistory(redo)}
            onVersion={(index) => setHistory((current) => goTo(current, index))}
            onExportDawPack={() => void exportDawPack()}
            exportingDawPack={exportingPack || Boolean(exporting)}
            onBandlab={() => void sendToBandlab()}
            lyricsOpen={lyricsOpen || hasLyrics(song)}
            onToggleLyrics={() => setLyricsOpen((open) => !(open || hasLyrics(song)))}
            loadingSounds={player.loadingSounds}
            onRemoveSample={(voice) => handEdit({ type: 'set_sample', voice }, `synth ${sampleLabel(voice)} back`)}
            bouncing={player.bouncing}
            onSingOver={() => { if (player.bouncing) player.stop(); else { addBot(`🎤 Recording "${song.title}" into the Studio. It plays through once, then the Studio opens with a vocal preset that fits.`); void singOver(song) } }}
          />
          {(lyricsOpen || hasLyrics(song)) && (
            <LyricLane
              song={song}
              section={lyricSection(song, selected)}
              onSection={setSelected}
              extra={({ dict }) => (
                <LyricTools
                  song={song}
                  section={lyricSection(song, selected)}
                  player={player}
                  dict={dict}
                  guiding={guiding && player.playing}
                  onGuiding={setGuiding}
                  onChange={(text) => { const index = lyricSection(song, selected); handSong(withSectionLyrics(song, index, text), `lyrics for ${sectionName(song, index)}`) }}
                />
              )}
            />
          )}
          <PickOne
            song={song}
            playing={player.playing}
            hearing={preview?.side}
            onHear={(version, side) => {
              setPreview(version && side ? { song: version, side } : undefined)
              if (version && !player.playing) void player.play(0, version)
            }}
            onKeep={(version, note) => setHistory((current) => commit(current, version, note))}
          />
          {exportError && <p role="alert" className="alert-error">{exportError}</p>}
          {player.error && <p role="alert" className="alert-error">{player.error}</p>}
          <BandView song={song} />
          <SongLanes
            song={song}
            section={selected ?? 0}
            playStep={player.position && player.position.sectionIndex === (selected ?? 0) ? player.position.step : undefined}
            playAt={player.position && player.position.sectionIndex === (selected ?? 0) ? player.position.barInSection * 16 + player.position.step : undefined}
            onSection={setSelected}
            onEdit={handEdit}
            onSong={handSong}
            onAsk={(text) => draftRef.current?.(text)}
            onFixMix={() => void fixMix()}
            mixing={mixing}
            onAudition={(voice) => void player.audition(voice)}
          />
          <BandStagePanel guitarStrings={getGuitarTuning(song.guitar?.tuning).strings} chordsOn={partInstrument(song, 'chords') === 'keys' ? 'keys' : 'guitar'} leadOn={partInstrument(song, 'lead') === 'guitar' ? 'guitar' : 'keys'} storageKey="riffmancer.create.band3d" defaultOpen={false} />
          {song.songKit && <SongKitPanel song={song} busy={busy} exporting={exporting} onPiece={(piece) => kitEdit({ type: 'song_kit', piece })} onDials={(dials) => kitEdit({ type: 'song_kit', dials })} onBandlab={() => void sendToBandlab()} />}
        </>
      ) : (
        <section className="flex flex-col items-center rounded-3xl border border-foreground/10 bg-surface px-5 py-10 text-center">
          <FretBot mood={mood} size={120} />
          <h1 className={`mt-4 ${PAGE_TITLE}`}>What are we making?</h1>
          <p className="mt-2 max-w-md text-sm leading-6 text-foreground/60">Tell {ASSISTANT_NAME} what you want to hear. You get a whole song, then {ASSISTANT_NAME} changes anything you ask. No production skills needed.</p>
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-foreground/40">How should it feel?</p>
          <div className="mt-2 flex max-w-xl flex-wrap justify-center gap-2">
            {moodButtons().map((feeling) => (
              <button key={feeling.id} type="button" onClick={() => void send(feeling.prompt)} className="rounded-full border border-secondary/50 px-4 py-2 text-sm font-black text-foreground transition hover:border-secondary hover:bg-secondary hover:text-background">{feeling.label}</button>
            ))}
          </div>
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-foreground/40">Or pick a genre</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {genreButtons().map((genre) => (
              <button key={genre.id} type="button" onClick={() => void send(genre.prompt)} className="rounded-full border border-primary/40 px-4 py-2 text-sm font-black text-foreground transition hover:border-primary hover:bg-primary hover:text-background">{genre.label}</button>
            ))}
            <button type="button" onClick={() => void send('Surprise me')} className="rounded-full border border-foreground/15 px-4 py-2 text-sm font-black text-foreground/70 transition hover:border-primary hover:bg-primary hover:text-background">Surprise me</button>
          </div>
          <details className="mt-4 w-full max-w-xl">
            <summary className="cursor-pointer list-none text-xs font-bold uppercase tracking-wider text-foreground/45 hover:text-foreground [&::-webkit-details-marker]:hidden">More styles: metal and rock kinds ▾</summary>
          <p className="mt-3 text-xs font-bold uppercase tracking-wider text-foreground/40">🤘 Or pick a metal kind</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {metalKindButtons().map((kind) => (
              <button key={kind.id} type="button" title={kind.detail} onClick={() => void send(kind.prompt)} className="rounded-full border border-primary/30 px-3.5 py-1.5 text-xs font-black text-foreground/80 transition hover:border-primary hover:bg-primary hover:text-background">{kind.label}</button>
            ))}
          </div>
          <p className="mt-3 text-xs font-bold uppercase tracking-wider text-foreground/40">🎸 Or a rock kind</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {rockKindButtons().map((kind) => (
              <button key={kind.id} type="button" title={kind.detail} onClick={() => void send(kind.prompt)} className="rounded-full border border-primary/30 px-3.5 py-1.5 text-xs font-black text-foreground/80 transition hover:border-primary hover:bg-primary hover:text-background">{kind.label}</button>
            ))}
          </div>
          </details>
          <button type="button" onClick={() => void send('Make me a post punk song kit')} className="mt-4 rounded-full border border-primary/50 px-4 py-2 text-sm font-black text-primary hover:bg-primary hover:text-background">🧰 Song kit: hook, drum patterns A–D, guitar answer</button>
          <button type="button" onClick={() => openAddAudio('like')} className="mt-2 rounded-full border border-secondary/60 px-4 py-2 text-sm font-black text-secondary hover:bg-secondary hover:text-background">🎧 Make one like a song you love</button>
          <p className="mt-6 text-xs font-bold uppercase tracking-wider text-foreground/40">Or describe it in your own words</p>
          <div className="mt-2 flex max-w-xl flex-wrap justify-center gap-2">
            {DESCRIBE_IDEAS.map((idea) => (
              <button key={idea} type="button" onClick={() => void send(idea)} className="rounded-2xl border border-foreground/10 px-3 py-2 text-left text-xs text-foreground/70 hover:border-primary hover:text-foreground">“{idea}”</button>
            ))}
          </div>
        </section>
      )}

      <FretChat
        route="create"
        page={{
          handle: (text) => send(text, false),
          chips: song ? [{ label: '🎧 Like a song I love', onClick: () => openAddAudio('like'), accent: true }, { label: '✍️ Write the verse', accent: true }, ...QUICK_ASKS.map((label) => ({ label }))] : [],
          placeholder: song ? `Tell ${ASSISTANT_NAME} what to change…` : `Tell ${ASSISTANT_NAME} what to make…`,
          emptyHint: song ? `"${song.title}" is loaded. Ask me for anything: "heavier chorus", "new drums", "add a bridge", "faster", or "undo".` : 'Pick a genre above or just tell me, like "make me a dark post punk song" or "drum and bass at 174".',
          subtitle: live === 'live' ? 'Live AI on · understands anything you ask' : 'Built-in brain · writes and edits your song',
          mood,
          busy,
          draftRef,
        }}
      />
    </div>
  )
}

/** The one section a batch of edits changed (0-based), if they all point at the same one. */
export function editedSection(edits: SongEdit[]): number | undefined {
  const structural = new Set(['add_section', 'remove_section', 'move_section', 'new_song', 'next_song', 'change_genre'])
  if (edits.some((edit) => structural.has(edit.type))) return undefined
  const sections = new Set(edits.map((edit) => ('section' in edit && typeof edit.section === 'number' ? edit.section : undefined)).filter((value): value is number => value !== undefined))
  return sections.size === 1 ? [...sections][0] - 1 : undefined
}
