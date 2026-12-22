import { STEM_NAMES, type StemControls } from '../audio/SharedStemTransport'
import type { StemFocusPresetId } from './types'

export interface StemFocusPreset {
  id: StemFocusPresetId
  label: string
  description: string
  controls: () => StemControls
}

function baseControls(): StemControls {
  return {
    vocals: { muted: false, soloed: false, volume: 1 },
    drums: { muted: false, soloed: false, volume: 1 },
    bass: { muted: false, soloed: false, volume: 1 },
    other: { muted: false, soloed: false, volume: 1 },
  }
}

export const STEM_FOCUS_PRESETS: ReadonlyArray<StemFocusPreset> = [
  {
    id: 'full-mix',
    label: 'Full mix',
    description: 'All four stems at unity gain',
    controls: () => baseControls(),
  },
  {
    id: 'mute-bass',
    label: 'Mute bass',
    description: 'Mute the bass stem to practice your own bass line',
    controls: () => ({ ...baseControls(), bass: { muted: true, soloed: false, volume: 1 } }),
  },
  {
    id: 'solo-bass',
    label: 'Solo bass',
    description: 'Isolate the bass stem to hear phrasing and tone clearly',
    controls: () => ({ ...baseControls(), bass: { muted: false, soloed: true, volume: 1 } }),
  },
  {
    id: 'mute-vocals',
    label: 'Karaoke (no vocals)',
    description: 'Mute the original vocal stem for karaoke or vocal overdubbing',
    controls: () => ({ ...baseControls(), vocals: { muted: true, soloed: false, volume: 1 } }),
  },
  {
    id: 'vocals-down',
    label: 'Guide vocals (35%)',
    description: 'Keep guide vocals quiet at 35% while singing along',
    controls: () => ({ ...baseControls(), vocals: { muted: false, soloed: false, volume: 0.35 } }),
  },
  {
    id: 'solo-vocals',
    label: 'Solo vocals',
    description: 'Isolate the vocal stem to study phrasing, pitch, and lyrics',
    controls: () => ({ ...baseControls(), vocals: { muted: false, soloed: true, volume: 1 } }),
  },
  {
    id: 'vocal-boost',
    label: 'Vocal boost',
    description: 'Bring vocals forward over a gentler 70% backing mix',
    controls: () => ({
      vocals: { muted: false, soloed: false, volume: 1 },
      drums: { muted: false, soloed: false, volume: 0.7 },
      bass: { muted: false, soloed: false, volume: 0.7 },
      other: { muted: false, soloed: false, volume: 0.7 },
    }),
  },
  {
    id: 'mute-drums',
    label: 'Mute drums',
    description: 'Mute drums so a drummer can play along',
    controls: () => ({ ...baseControls(), drums: { muted: true, soloed: false, volume: 1 } }),
  },
  {
    id: 'mute-other',
    label: 'Mute guitar / other',
    description: 'Mute guitars and keys to play your part over rhythm and vocals',
    controls: () => ({ ...baseControls(), other: { muted: true, soloed: false, volume: 1 } }),
  },
]

export function controlsForStemPreset(presetId: StemFocusPresetId): StemControls {
  const match = STEM_FOCUS_PRESETS.find((preset) => preset.id === presetId)
  return (match ?? STEM_FOCUS_PRESETS[0]).controls()
}

export function detectStemPreset(controls: StemControls): StemFocusPresetId | null {
  for (const preset of STEM_FOCUS_PRESETS) {
    const target = preset.controls()
    const matches = STEM_NAMES.every(
      (name) =>
        controls[name].muted === target[name].muted
        && controls[name].soloed === target[name].soloed
        && Math.abs(controls[name].volume - target[name].volume) < 0.02,
    )
    if (matches) return preset.id
  }
  return null
}
