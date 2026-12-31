import { songLyricsText } from '../../song/songLyrics'
import * as Tone from 'tone'
import audioBufferToWav from 'audiobuffer-to-wav'
import { DrumKit } from '../../beatmaker/engine/DrumKit'
import { SynthChannel } from '../../beatmaker/engine/SynthChannel'
import { getGenre } from '../../beatmaker/genres'
import { SongConductor } from '../../song/player'
import { totalBars, type SongSpec } from '../../song/spec'
import { projectDuration, type StudioProject } from '../../studio/project'
import { renderProject } from '../../studio/engine/mixdown'
import {
  addAudacityFiles, assembleDawPack, buildMidiFile, dawPackReadme, safeFileName, songGenreMeta,
  songKeyLabel, songMidiTracks, songSectionsMeta, SONG_PART_LABELS, type SongPart,
} from '../dawPack'

/** Seconds of tail so reverb/delay ring out; every stem gets the same tail, so lengths match. */
const TAIL = 3
export const EXPORT_SAMPLE_RATE = 44100

/**
 * Renders a Create song (or one part of it) offline with the same kit/channels as live
 * playback. All parts render the identical duration, so stems align at bar 1 in any DAW.
 */
export async function renderSong(song: SongSpec, part: SongPart | 'mix'): Promise<AudioBuffer> {
  const stepSeconds = 60 / song.bpm / 4
  const duration = totalBars(song) * 16 * stepSeconds + TAIL
  const rendered = await Tone.Offline(() => {
    const master = new Tone.Limiter(-1)
    const masterVolume = new Tone.Volume(-2)
    masterVolume.chain(master, Tone.getDestination())
    const mixers: Record<SongPart, Tone.Volume> = {
      drums: new Tone.Volume(0).connect(masterVolume),
      bass: new Tone.Volume(0).connect(masterVolume),
      chords: new Tone.Volume(0).connect(masterVolume),
      lead: new Tone.Volume(0).connect(masterVolume),
    }
    for (const [name, level] of Object.entries(song.levels)) {
      const mixer = mixers[name as SongPart]
      if (!mixer) continue
      mixer.mute = level <= 0
      mixer.volume.value = level <= 0 ? -Infinity : Tone.gainToDb(level)
    }
    const kit = new DrumKit()
    kit.applyKit(song.kit)
    kit.output.connect(mixers.drums)
    const channels = {
      bass: new SynthChannel(song.sounds.bass, 4),
      chords: new SynthChannel(song.sounds.chords, 12),
      lead: new SynthChannel(song.sounds.lead, 10),
    }
    channels.bass.output.connect(mixers.bass)
    channels.chords.output.connect(mixers.chords)
    channels.lead.output.connect(mixers.lead)

    const conductor = new SongConductor(() => song)
    const totalSteps = totalBars(song) * 16
    for (let step = 0; step < totalSteps; step += 1) {
      const tick = conductor.tick()
      const time = step * stepSeconds + (step % 2 === 1 ? song.swing * stepSeconds : 0)
      for (const event of tick.events) {
        if (part !== 'mix' && event.part !== part) continue
        if (event.part === 'drums') kit.hit(event.voice, time, event.velocity)
        else {
          const length = event.part === 'chords' && event.muted ? stepSeconds * 0.45 : stepSeconds * event.steps * 0.95
          channels[event.part].play(event.notes, length, time, event.velocity, event.part === 'lead' ? event.bend ?? 0 : 0)
        }
      }
    }
  }, duration, 2, EXPORT_SAMPLE_RATE)
  const buffer = rendered.get()
  if (!buffer) throw new Error('The export came back empty.')
  return buffer
}

function wavBytes(buffer: AudioBuffer, float32: boolean): Uint8Array {
  return new Uint8Array(audioBufferToWav(buffer, { float32 }))
}

/** Full DAW pack for a Create song: mix + per-part stems + MIDI + README, one zip. */
export async function exportSongDawPack(
  song: SongSpec,
  onProgress?: (done: number, total: number) => void,
): Promise<{ blob: Blob; name: string }> {
  const base = safeFileName(song.title)
  const tracks = songMidiTracks(song)
  const parts = tracks.map((track) => (Object.keys(SONG_PART_LABELS) as SongPart[]).find((part) => SONG_PART_LABELS[part] === track.name)!)
  const files: Record<string, Uint8Array | string> = {}
  const total = parts.length + 1
  let done = 0

  const mix = await renderSong(song, 'mix')
  files[`${base}-mix.wav`] = wavBytes(mix, false)
  onProgress?.(++done, total)
  for (const [index, part] of parts.entries()) {
    const buffer = await renderSong(song, part)
    files[`stems/${String(index + 1).padStart(2, '0')}-${part}.wav`] = wavBytes(buffer, true)
    onProgress?.(++done, total)
  }
  const midiOptions = { bpm: song.bpm, beatsPerBar: 4, title: song.title, swing: song.swing }
  files[`midi/${base}-all-parts.mid`] = buildMidiFile(tracks, midiOptions)
  for (const track of tracks) {
    files[`midi/${base}-${safeFileName(track.name)}.mid`] = buildMidiFile([track], midiOptions)
  }
  const songLyrics = songLyricsText(song)
  if (songLyrics) files['lyrics.txt'] = `${song.title} — lyrics\n\n${songLyrics}\n`
  const { genreLabel, tuningLabel } = songGenreMeta(song)
  const sections = songSectionsMeta(song)
  addAudacityFiles(files, sections, song.bpm, 4)
  files['README.txt'] = dawPackReadme({
    title: song.title,
    bpm: song.bpm,
    beatsPerBar: 4,
    keyLabel: songKeyLabel(song),
    genreLabel,
    tuningLabel,
    sections,
    files: Object.keys(files).sort(),
    audioNote: `Mix is 44.1 kHz / 16-bit WAV; stems are 44.1 kHz / 32-bit float WAV, all the same length (song + ${TAIL}s tail).`,
    midiNote: 'One combined .mid with every part on its own track, plus one .mid per part. Drums are General MIDI mapped (channel 10). Swing is baked into note timing.',
    lyricsIncluded: Boolean(songLyrics),
  })
  const zipped = assembleDawPack(files)
  return { blob: new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), name: `${base}-daw-pack.zip` }
}

/**
 * Full DAW pack for a Studio session: mix + per-track stems (same length) + lyrics + README.
 * Studio tracks are recorded/imported audio with no note data, so no MIDI is included —
 * the README says so plainly. (Stems-to-MIDI lives in Stem Lab.)
 */
export async function exportStudioDawPack(
  project: StudioProject,
  buffers: Map<string, Tone.ToneAudioBuffer>,
  onProgress?: (done: number, total: number) => void,
): Promise<{ blob: Blob; name: string }> {
  if (projectDuration(project) <= 0) throw new Error('Nothing to export yet. Import an instrumental or record a take first.')
  const base = safeFileName(project.name)
  const tracks = project.tracks.filter((track) => track.clips.length)
  const vocals = tracks.filter((track) => track.kind === 'vocal')
  const files: Record<string, Uint8Array | string> = {}
  const total = tracks.length + 1 + (vocals.length > 1 ? 1 : 0)
  let done = 0

  const mix = await renderProject(project, buffers, { master: true })
  files[`${base}-mix.wav`] = wavBytes(mix, false)
  onProgress?.(++done, total)
  for (const [index, track] of tracks.entries()) {
    const buffer = await renderProject(project, buffers, { trackIds: [track.id], master: false })
    files[`stems/${String(index + 1).padStart(2, '0')}-${safeFileName(track.name)}.wav`] = wavBytes(buffer, true)
    onProgress?.(++done, total)
  }
  if (vocals.length > 1) {
    const buffer = await renderProject(project, buffers, { trackIds: vocals.map((track) => track.id), master: false })
    files['stems/00-all-vocals.wav'] = wavBytes(buffer, true)
    onProgress?.(++done, total)
  }
  const lyrics = (project.lyrics?.text ?? '').trim()
  if (lyrics) files['lyrics.txt'] = `${project.name} — lyrics\n\n${lyrics}\n`
  let genreLabel = project.genre
  try { genreLabel = getGenre(project.genre).name } catch { /* keep the raw id */ }
  addAudacityFiles(files, undefined, project.bpm, project.beatsPerBar)
  files['README.txt'] = dawPackReadme({
    title: project.name,
    bpm: project.bpm,
    beatsPerBar: project.beatsPerBar,
    genreLabel,
    files: Object.keys(files).sort(),
    audioNote: `Mix is 16-bit WAV through the master bus; stems are 32-bit float WAV with each track's effects, no master bus. Every file is the same length (session + ${TAIL}s tail) and starts at the same point.`,
    midiNote: 'No MIDI in this pack: Studio tracks are recorded/imported audio, so there is no note data to export. To get MIDI from audio, run the song through Stem Lab stems-to-MIDI.',
    lyricsIncluded: Boolean(lyrics),
  })
  const zipped = assembleDawPack(files)
  return { blob: new Blob([zipped as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), name: `${base}-daw-pack.zip` }
}
