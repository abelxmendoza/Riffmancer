import type * as ToneNS from 'tone'

/** How Create's guide melody sings: a plain tone, or a hummed vowel. */
export type GuideVoiceKind = 'tone' | 'ooh' | 'aah' | 'mmm'

export const GUIDE_VOICES: { id: GuideVoiceKind; label: string }[] = [
  { id: 'ooh', label: 'Ooh' },
  { id: 'aah', label: 'Aah' },
  { id: 'mmm', label: 'Hum' },
  { id: 'tone', label: 'Tone' },
]

/** The first three resonances of each vowel (Hz) and how loud each is. Ported from the Antigravity guide voice. */
export const VOWEL_FORMANTS: Record<Exclude<GuideVoiceKind, 'tone'>, { freq: number; q: number; gain: number }[]> = {
  ooh: [{ freq: 320, q: 5, gain: 1 }, { freq: 800, q: 8, gain: 0.45 }, { freq: 2500, q: 12, gain: 0.18 }],
  aah: [{ freq: 700, q: 5, gain: 1 }, { freq: 1200, q: 8, gain: 0.6 }, { freq: 2600, q: 12, gain: 0.25 }],
  mmm: [{ freq: 260, q: 4, gain: 1 }, { freq: 1000, q: 10, gain: 0.2 }, { freq: 2200, q: 14, gain: 0.08 }],
}

const KEY = 'riffmancer.guideVoice'

export function loadGuideVoice(): GuideVoiceKind {
  try {
    const saved = window.localStorage.getItem(KEY)
    return GUIDE_VOICES.some((voice) => voice.id === saved) ? (saved as GuideVoiceKind) : 'ooh'
  } catch {
    return 'ooh'
  }
}

export function saveGuideVoice(kind: GuideVoiceKind) {
  try { window.localStorage.setItem(KEY, kind) } catch { /* private mode */ }
}

export interface GuideVoice {
  kind: GuideVoiceKind
  sing(frequency: number, duration: number, time: number): void
  dispose(): void
}

/**
 * A singing guide voice: a buzzy source with a slow vibrato through three vowel filters,
 * so the melody sounds hummed instead of beeped. 'tone' keeps the old triangle synth.
 */
export function makeGuideVoice(Tone: typeof ToneNS, kind: GuideVoiceKind, destination: ToneNS.InputNode): GuideVoice {
  if (kind === 'tone') {
    const synth = new Tone.Synth({ oscillator: { type: 'triangle' }, envelope: { attack: 0.02, decay: 0.1, sustain: 0.7, release: 0.12 }, volume: -8 }).connect(destination)
    return { kind, sing: (f, d, t) => synth.triggerAttackRelease(f, d, t), dispose: () => synth.dispose() }
  }
  const out = new Tone.Gain(2.6).connect(destination)
  const filters = VOWEL_FORMANTS[kind].map((formant) => {
    const gain = new Tone.Gain(formant.gain).connect(out)
    const filter = new Tone.Filter({ type: 'bandpass', frequency: formant.freq, Q: formant.q }).connect(gain)
    return [filter, gain] as const
  })
  const vibrato = new Tone.Vibrato({ frequency: 5.2, depth: 0.06 })
  filters.forEach(([filter]) => vibrato.connect(filter))
  const source = new Tone.Synth({ oscillator: { type: kind === 'mmm' ? 'triangle' : 'sawtooth' }, envelope: { attack: 0.07, decay: 0.15, sustain: 0.8, release: 0.2 }, volume: -10 }).connect(vibrato)
  return {
    kind,
    sing: (f, d, t) => source.triggerAttackRelease(f, d, t),
    dispose: () => { source.dispose(); vibrato.dispose(); filters.forEach(([filter, gain]) => { filter.dispose(); gain.dispose() }); out.dispose() },
  }
}
