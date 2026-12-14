import * as Tone from 'tone'
import { DrumKit } from '../../beatmaker/engine/DrumKit'
import { PartEqStage } from '../../beatmaker/engine/PartEqStage'
import { LIFT_GAIN, SynthChannel } from '../../beatmaker/engine/SynthChannel'
import type { DrumVoice } from '../../beatmaker/genres'
import { SongConductor } from '../player'
import { totalBars, type SongSpec } from '../spec'
import type { MidiPart } from './midi'
import { limit } from '../../mix/limit'

const VOICES = { bass: 4, chords: 12, lead: 10 } as const

/**
 * Renders one part of the song to audio offline, faster than real time, with the same
 * instruments, samples and effects the player uses. Used for the BandLab stems; the mix is the
 * sum of the stems. Only the part's own instrument is built, which keeps each render quick.
 */
export async function renderPart(song: SongSpec, part: MidiPart, samples: Partial<Record<DrumVoice, AudioBuffer>> = {}, tail = 2): Promise<AudioBuffer> {
  const bars = totalBars(song)
  const seconds = (bars * 4 * 60) / song.bpm + tail
  const rendered = await Tone.Offline(async ({ transport, destination }) => {
    const eq = new PartEqStage(song.mix?.eq[part])
    eq.output.connect(destination)
    const volume = new Tone.Volume(Tone.gainToDb(Math.max(1e-4, song.levels[part] ?? 1))).connect(eq.input)
    let lift: (on: boolean, time: number) => void = () => undefined
    let play: (event: ReturnType<SongConductor['tick']>['events'][number], time: number) => void
    if (part === 'drums') {
      const kit = new DrumKit()
      kit.applyKit(song.kit)
      for (const [voice, buffer] of Object.entries(samples)) kit.setSample(voice as DrumVoice, buffer)
      kit.output.connect(volume)
      await kit.loaded()
      play = (event, time) => { if (event.part === 'drums') kit.hit(event.voice, time, event.velocity) }
    } else {
      const channel = new SynthChannel(song.sounds[part], VOICES[part])
      channel.output.connect(volume)
      await channel.loaded()
      lift = (on, time) => channel.setLift(on, time, LIFT_GAIN[part])
      const stepSeconds = 60 / song.bpm / 4
      play = (event, time) => {
        if (event.part !== part) return
        const length = event.part === 'chords' && event.muted ? stepSeconds * 0.45 : stepSeconds * event.steps * 0.95
        channel.play(event.notes, length, time, event.velocity)
      }
    }

    const conductor = new SongConductor(() => song)
    transport.bpm.value = song.bpm
    transport.swing = song.swing
    transport.swingSubdivision = '16n'
    let left = bars * 16
    const id = transport.scheduleRepeat((time) => {
      if (left-- <= 0) { transport.clear(id); return }
      const tick = conductor.tick()
      lift(tick.lift, time)
      for (const event of tick.events) play(event, time)
    }, '16n', 0)
    transport.start(0)
  }, seconds, 2, 44100)
  return rendered.get() as AudioBuffer
}

/** Adds stems into one buffer, scaled down if the sum would clip. */
export function sumBuffers(buffers: AudioBuffer[], make: (channels: number, length: number, rate: number) => AudioBuffer): AudioBuffer {
  const length = Math.max(...buffers.map((buffer) => buffer.length))
  const rate = buffers[0].sampleRate
  const out = make(2, length, rate)
  let peak = 0
  for (let channel = 0; channel < 2; channel++) {
    const target = out.getChannelData(channel)
    for (const buffer of buffers) {
      const source = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1))
      for (let i = 0; i < source.length; i++) target[i] += source[i]
    }
    for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(target[i]))
  }
  if (peak > 0.98) for (let channel = 0; channel < 2; channel++) { const data = out.getChannelData(channel); for (let i = 0; i < length; i++) data[i] *= 0.98 / peak }
  return out
}

/** Adds stems, applies the master gain and limits peaks to -1 dBFS (the self-fixing mix's master). */
export function limitedMix(buffers: AudioBuffer[], masterDb: number, make: (channels: number, length: number, rate: number) => AudioBuffer): AudioBuffer {
  const length = Math.max(...buffers.map((buffer) => buffer.length))
  const rate = buffers[0].sampleRate
  const sum = [0, 1].map((channel) => {
    const data = new Float32Array(length)
    for (const buffer of buffers) {
      const source = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1))
      for (let i = 0; i < source.length; i++) data[i] += source[i]
    }
    return data
  })
  const limited = limit(sum, rate, -1, masterDb)
  const out = make(2, length, rate)
  limited.forEach((data, channel) => out.getChannelData(channel).set(data))
  return out
}
