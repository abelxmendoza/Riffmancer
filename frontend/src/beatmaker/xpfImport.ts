import type { SynthPatch, SynthWave } from './genres'

/**
 * In-browser port of tools/xpf-convert.py: LMMS .xpf preset XML ->
 * SynthPatch. Same mapping rules; anything without a Riffmancer
 * equivalent lands in `unmapped` as hand-tune notes. Audio-free.
 *
 * License: LMMS sharing platform presets mix CC0 and CC-BY. Importing a
 * file you downloaded for your own playing is fine; check the preset's
 * license page before shipping converted parameters in a release.
 */

export interface XpfImportResult {
  patch: SynthPatch
  instrument: string
  unmapped: string[]
}

const WAVE_TYPES: Record<number, SynthWave> = {
  0: 'sine',
  1: 'triangle',
  2: 'sawtooth',
  3: 'square',
  4: 'sawtooth', // Moog-style saw
  5: 'sawtooth', // exponential wave, closest match
}

const FAT_WAVES: Partial<Record<SynthWave, SynthWave>> = {
  sawtooth: 'fatsawtooth',
  square: 'fatsquare',
  triangle: 'fattriangle',
}

const FX_HINTS: [string[], 'drive' | 'chorus' | 'delay' | 'reverb', number][] = [
  [['distort', 'overdrive', 'waveshaper', 'amp'], 'drive', 0.4],
  [['chorus', 'flanger', 'phaser'], 'chorus', 0.5],
  [['delay', 'echo'], 'delay', 0.35],
  [['reverb'], 'reverb', 0.45],
]

function num(el: Element | null, key: string, fallback = 0): number {
  if (!el) return fallback
  const value = Number.parseFloat(el.getAttribute(key) ?? '')
  return Number.isFinite(value) ? value : fallback
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places

export function convertXpf(xmlText: string, fileName = 'preset.xpf'): XpfImportResult {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml')
  const root = doc.documentElement
  if (!root || root.tagName !== 'lmms-project' || doc.querySelector('parsererror')) {
    throw new Error(`${fileName} is not an LMMS preset (.xpf XML with an <lmms-project> root).`)
  }
  const settings = doc.querySelector('instrumenttracksettings')
  const track = doc.querySelector('instrumenttrack')
  const instrument = doc.querySelector('instrument')
  const instrumentName = instrument?.getAttribute('name') ?? 'unknown'
  const unmapped: string[] = []

  const patch: SynthPatch = {
    name: settings?.getAttribute('name') || fileName.replace(/\.xpf$/i, ''),
    wave: 'sawtooth',
    spread: 20,
    octave: 0,
    attack: 0.005,
    decay: 0.2,
    sustain: 0.6,
    release: 0.3,
    cutoff: 2400,
    resonance: 1,
    filterEnv: 1.5,
    filterDecay: 0.25,
    drive: 0,
    chorus: 0,
    delay: 0,
    reverb: 0.15,
    glide: 0,
    volume: -10,
  }

  const triple = doc.querySelector('tripleoscillator')
  if (triple) {
    const oscs = [0, 1, 2]
      .map((i) => ({
        vol: num(triple, `vol${i}`),
        wave: Math.trunc(num(triple, `wavetype${i}`)),
        coarse: num(triple, `coarse${i}`),
        fine: Math.max(Math.abs(num(triple, `finel${i}`)), Math.abs(num(triple, `finer${i}`))),
      }))
      .filter((osc) => osc.vol > 0)
    if (oscs.length) {
      const main = oscs.reduce((best, osc) => (osc.vol > best.vol ? osc : best))
      let wave = WAVE_TYPES[main.wave]
      if (!wave) {
        unmapped.push(`oscillator wave type ${main.wave} (noise/user wave) approximated as sawtooth`)
        wave = 'sawtooth'
      }
      const spread = Math.max(...oscs.map((osc) => osc.fine))
      const fat = FAT_WAVES[wave]
      if (oscs.length > 1 && spread >= 3 && fat) {
        patch.wave = fat
        patch.spread = Math.round(clamp(spread, 3, 100))
      } else {
        patch.wave = wave
      }
      patch.octave = Math.round(main.coarse / 12)
      if (oscs.some((osc) => osc.coarse <= main.coarse - 12)) {
        unmapped.push('sub-oscillator an octave+ below the main oscillator (no Riffmancer equivalent)')
      }
    }
  } else if (instrumentName !== 'tripleoscillator') {
    unmapped.push(`instrument '${instrumentName}' has no direct oscillator mapping; wave/octave are defaults to hand-tune`)
  }

  const elvol = doc.querySelector('elvol')
  if (elvol && num(elvol, 'amt') > 0) {
    patch.attack = round(clamp(num(elvol, 'att'), 0.001, 4), 4)
    patch.decay = round(clamp(num(elvol, 'dec'), 0.01, 8), 4)
    patch.sustain = round(clamp(num(elvol, 'sustain'), 0, 1), 3)
    patch.release = round(clamp(num(elvol, 'rel'), 0.01, 8), 4)
    if (num(elvol, 'hold') > 0) unmapped.push('envelope hold stage (Riffmancer envelopes are ADSR only)')
  }

  const eldata = doc.querySelector('eldata')
  if (eldata && num(eldata, 'fwet') > 0) {
    patch.cutoff = Math.round(clamp(num(eldata, 'fcut', 2400), 40, 18000))
    patch.resonance = round(clamp(0.5 + num(eldata, 'fres') * 14, 0.5, 20), 2)
    if (Math.trunc(num(eldata, 'ftype')) !== 0) unmapped.push('non-lowpass filter type approximated as low-pass')
  }
  const elcut = doc.querySelector('elcut')
  if (elcut && num(elcut, 'amt') !== 0) {
    patch.filterEnv = round(clamp(num(elcut, 'amt') * 4, -4, 6), 2)
    patch.filterDecay = round(clamp(num(elcut, 'dec'), 0.01, 4), 4)
  }

  doc.querySelectorAll('effect').forEach((effect) => {
    const label = (effect.getAttribute('name') ?? '').toLowerCase()
    const hint = FX_HINTS.find(([needles]) => needles.some((needle) => label.includes(needle)))
    if (hint) {
      const [, field, amount] = hint
      patch[field] = Math.max(patch[field], amount)
    } else if (label) {
      unmapped.push(`effect '${effect.getAttribute('name')}' not mapped`)
    }
  })

  if (track) {
    const vol = num(track, 'vol', 100)
    if (vol > 0) patch.volume = round(clamp(20 * Math.log10(vol / 100) - 10, -30, 0), 1)
  }

  return { patch, instrument: instrumentName, unmapped }
}
