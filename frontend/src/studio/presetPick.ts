import type { VoiceTraits } from './analysis/voice'
import { allVocalPresets, defaultPresetFor, getVocalPreset, MASTER_PRESETS, VOCAL_PRESETS, type VocalChain, type VocalPreset } from './presets'
import type { StudioProject, Track } from './project'

/**
 * Fret's preset pick: the best stock preset for each vocal track from the genre and the track's
 * job, the original singer's sound when it was copied from the song, then small changes for your
 * voice (bright S's, a jumpy level, a voice that's already deep or gritty).
 */

export interface PresetPick {
  trackId: string
  trackName: string
  presetId: string
  changes: Partial<VocalChain>
  why: string[]
}

export interface PresetPlan {
  picks: PresetPick[]
  /** Add a double track for the choruses (only one vocal track so far). */
  addDouble: boolean
  masterId?: string
  summary: string[]
}

const own = (genre: string, role: VocalPreset['role']) => VOCAL_PRESETS.find((preset) => preset.genre === genre && preset.role === role)

/** The stock preset that fits a track's job in this genre, nudged by the voice. */
export function presetFor(genre: string, track: Pick<Track, 'role'>, voice?: VoiceTraits): { id: string; why: string } {
  const role = track.role
  if (role === 'lead') {
    if (genre === 'metal') return voice && voice.grit > 0.55 ? { id: 'metal-scream', why: 'your take is gritty, so it gets the scream chain' } : { id: 'metal-clean', why: 'clean metal lead' }
    if (genre === 'post-punk') return voice && voice.range === 'high' ? { id: 'post-punk-shout', why: 'your voice sits high, so the mid-forward chant suits it better than the baritone room' } : { id: 'post-punk-baritone', why: 'the classic deep post punk room' }
    if (genre === 'drum-and-bass') return voice && voice.range !== 'low' && voice.pitch > 0 ? { id: 'dnb-liquid', why: 'you sing it melodically, so the liquid plate' } : { id: 'dnb-mc', why: 'MC delivery over the breaks' }
    return { id: defaultPresetFor(genre, 'lead').id, why: `the ${genre.replace(/-/g, ' ')} lead sound` }
  }
  if (role === 'scream') return voice && voice.range === 'low' ? { id: 'metal-guttural', why: 'your voice is low, so the guttural chain' } : { id: 'metal-scream', why: 'scream chain with drive and an octave layer' }
  if (role === 'double') return own(genre, 'double') ? { id: own(genre, 'double')!.id, why: 'the genre’s double' } : { id: 'harmony-pad', why: 'a wide, soft stack behind the lead' }
  if (role === 'ad-lib') return { id: own(genre, 'ad-lib')?.id ?? 'reggaeton-throw', why: 'delay throws for ad-libs' }
  if (role === 'harmony') return { id: 'harmony-pad', why: 'a wide harmony stack' }
  if (role === 'gang') return { id: 'punk-gang', why: 'gang shouts' }
  return { id: 'telephone', why: 'lo-fi effect voice' }
}

/** Small changes to a chain for the singer's voice. */
export function tuneForVoice(chain: VocalChain, voice: VoiceTraits, screamed: boolean): { changes: Partial<VocalChain>; why: string[] } {
  const changes: Partial<VocalChain> = {}
  const why: string[] = []
  if (voice.sibilance > 0.3) { changes.deess = Math.max(chain.deess, Math.min(0.8, 0.3 + voice.sibilance)); why.push('more de-esser: your S’s are bright') }
  if (voice.dynamics > 16) { changes.compRatio = Math.min(10, chain.compRatio + 2); changes.compThreshold = chain.compThreshold - 4; why.push('more compression: your level jumps between soft and loud') }
  else if (voice.dynamics > 0 && voice.dynamics < 7 && !screamed) { changes.compRatio = Math.max(2, chain.compRatio - 1); why.push('a lighter compressor: you already sing very evenly') }
  if (voice.range === 'low' && voice.pitch > 0) { changes.lowCut = Math.max(chain.lowCut, 90); changes.low = Math.round((chain.low - 1) * 10) / 10; why.push('a little less low end: your voice is already deep') }
  if (voice.range === 'high') { changes.lowCut = Math.max(chain.lowCut, 120); changes.low = Math.round((chain.low + 0.5) * 10) / 10; why.push('a bit of body and a higher low cut for a high voice') }
  if (voice.grit > 0.6 && !screamed && chain.drive > 0.1) { changes.drive = Math.round(chain.drive * 0.5 * 100) / 100; why.push('less drive: your voice has its own rasp') }
  return { changes, why }
}

export function pickPresets(project: StudioProject, options: { voice?: VoiceTraits; referencePresetId?: string } = {}): PresetPlan {
  const vocals = project.tracks.filter((track) => track.kind === 'vocal')
  const picks: PresetPick[] = vocals.map((track) => {
    const leadCopy = track.role === 'lead' && options.referencePresetId && vocals.filter((other) => other.role === 'lead')[0]?.id === track.id
    const choice = leadCopy ? { id: options.referencePresetId!, why: 'the original singer’s sound, copied from the song' } : presetFor(project.genre, track, options.voice)
    const preset = getVocalPreset(choice.id)
    const screamed = preset.role === 'scream' || preset.id === 'metal-scream' || preset.id === 'metal-guttural'
    const tuned = options.voice && track.role !== 'fx' ? tuneForVoice(preset.chain, options.voice, screamed) : { changes: {}, why: [] }
    return { trackId: track.id, trackName: track.name, presetId: preset.id, changes: tuned.changes, why: [choice.why, ...tuned.why] }
  })
  const master = MASTER_PRESETS.find((preset) => preset.genre === project.genre)
  const addDouble = vocals.length === 1 && project.tracks.length < 16
  const summary = picks.map((pick) => `${pick.trackName}: ${getVocalPreset(pick.presetId).name} (${pick.why.join('; ')})`)
  if (addDouble) summary.push(`Added a Double track with ${getVocalPreset(presetFor(project.genre, { role: 'double' }).id).name}: record the choruses on it a second time for a bigger hook`)
  if (master) summary.push(`Master: ${master.name}`)
  return { picks, addDouble, masterId: master?.id, summary }
}

/** Three alternatives at most, ordered by the track's role and song style. */
export function suggestVocalPresets(genre: string, role: VocalPreset['role'], currentId?: string): VocalPreset[] {
  const preferred = presetFor(genre, { role }).id
  const candidates = allVocalPresets().filter(preset => preset.id !== currentId)
  const score = (preset: VocalPreset) =>
    (preset.id === preferred ? 8 : 0) + (preset.genre === genre ? 4 : 0) +
    (preset.role === role ? 3 : 0) + (preset.genre === 'utility' ? 1 : 0)
  const ranked = [...candidates].sort((a, b) => score(b) - score(a))
  const picks: VocalPreset[] = []
  for (const preset of ranked) {
    if (picks.some(pick => pick.role === preset.role) && picks.length && ranked.some(other => other.role !== preset.role && !picks.includes(other) && score(other) >= score(preset) - 2)) continue
    picks.push(preset)
    if (picks.length === 3) break
  }
  return picks
}
