import audioBufferToWav from 'audiobuffer-to-wav'
import { zipSync } from 'fflate'
import type { DrumVoice } from '../../beatmaker/genres'
import type { SongSpec } from '../spec'
import { bandlabReadme, MIDI_PARTS, partMidis, patternsToMidi, songToMidi, trackName, type MidiPart } from './midi'
import { limitedMix, renderPart, sumBuffers } from './render'

/**
 * "Send to BandLab": one zip with the song as MIDI (whole and per part), the song kit's drum
 * patterns, a WAV per part rendered with Riffmancer's sounds, a mix, and a README.
 */

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part'

export async function bandlabZip(song: SongSpec, options: { samples?: Partial<Record<DrumVoice, AudioBuffer>>; onStage?: (text: string) => void; audio?: boolean } = {}): Promise<Blob> {
  const files: Record<string, Uint8Array> = {}
  files['song.mid'] = songToMidi(song)
  for (const [part, bytes] of Object.entries(partMidis(song)) as [MidiPart, Uint8Array][]) files[`midi-per-part/${slug(trackName(song, part))}.mid`] = bytes
  if (song.songKit) files['drum-patterns.mid'] = patternsToMidi(song, song.songKit.patterns)

  if (options.audio !== false) {
    const stems: AudioBuffer[] = []
    for (const part of MIDI_PARTS) {
      const plays = song.sections.some((section) => section.parts[part]) && (song.levels[part] ?? 1) > 0
      if (!plays) continue
      options.onStage?.(`Rendering the ${trackName(song, part).toLowerCase()}…`)
      const buffer = await renderPart(song, part, options.samples)
      stems.push(buffer)
      files[`stems/${slug(trackName(song, part))}.wav`] = new Uint8Array(audioBufferToWav(buffer))
    }
    if (stems.length) {
      options.onStage?.('Mixing…')
      const make = (channels: number, length: number, rate: number) => new AudioBuffer({ numberOfChannels: channels, length, sampleRate: rate })
      // With a self-fixed mix, the master gain and a limiter bring it to release loudness; otherwise the plain sum.
      const mix = song.mix ? limitedMix(stems, song.mix.masterDb, make) : sumBuffers(stems, make)
      files['mix.wav'] = new Uint8Array(audioBufferToWav(mix))
    }
  }
  const names = Object.keys(files).sort()
  files['README.txt'] = new TextEncoder().encode(bandlabReadme(song, names))
  return new Blob([zipSync(files, { level: 0 }) as BlobPart], { type: 'application/zip' })
}

export const bandlabFileName = (song: SongSpec) => `${slug(song.title)}-for-bandlab.zip`
