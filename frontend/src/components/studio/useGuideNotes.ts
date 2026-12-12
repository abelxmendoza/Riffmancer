import { useEffect, useRef } from 'react'
import * as Tone from 'tone'
import { lineAt } from '../../lyrics/analyze'
import type { LineGuide } from '../../lyrics/guide'
import { midiToFrequency } from '../../beatmaker/theory'

/**
 * Plays each line's suggested melody softly as the song reaches it, so the singer hears the
 * pitches and note lengths. Only for listening: it is not part of the mix or the export.
 */
export function useGuideNotes(enabled: boolean, guides: LineGuide[], times: number[], bpm: number, getPosition: () => number, playing: boolean) {
  const synth = useRef<Tone.PolySynth | undefined>(undefined)
  const data = useRef({ guides, times, bpm })
  data.current = { guides, times, bpm }

  useEffect(() => {
    if (!enabled || !playing) { synth.current?.releaseAll(); return }
    synth.current ??= new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.02, decay: 0.1, sustain: 0.6, release: 0.25 }, volume: -16 }).toDestination()
    const voice = synth.current
    voice.volume.value = -16
    let frame = 0
    let last = -2
    const loop = () => {
      const { guides: list, times: starts, bpm: tempo } = data.current
      const seconds = getPosition()
      const index = lineAt(starts, seconds)
      if (index !== last) {
        last = index
        const guide = list[index]
        const start = starts[index]
        if (guide && start !== undefined) {
          const beat = 60 / tempo
          const now = Tone.now()
          for (const note of guide.notes) {
            if (note.midi === null) continue
            const offset = start + note.beat * beat - seconds
            if (offset < -0.05) continue
            voice.triggerAttackRelease(midiToFrequency(note.midi), Math.max(0.08, note.beats * beat * 0.85), now + Math.max(0, offset))
          }
        }
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    // Silence notes already scheduled ahead when playback stops.
    return () => { cancelAnimationFrame(frame); voice.releaseAll(); voice.volume.value = -Infinity }
  }, [enabled, playing, getPosition])

  useEffect(() => () => { synth.current?.dispose(); synth.current = undefined }, [])
}
