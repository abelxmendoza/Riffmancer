import { describe, expect, it } from 'vitest'
import { respondSong } from '../assistant/songBrain'
import { BASS_AMPS, BASS_MODELS, parseBassRigAsk } from './bassRig'
import { applyEdit } from './edit'
import { generateSong } from './generate'
import { isSongSpec } from './spec'

describe('bass rigs', () => {
  it('puts the bass on every model and amp and keeps the song valid', () => {
    const song = generateSong('punk', { seed: 3 })
    for (const model of BASS_MODELS) for (const amp of BASS_AMPS) {
      const { song: next } = applyEdit(song, { type: 'bass_rig', model: model.id, amp: amp.id })
      expect(isSongSpec(next)).toBe(true)
      expect(next.bassRig).toEqual({ model: model.id, amp: amp.id })
      expect(next.sounds.bass.sample).toBe(model.patch.sample)
      expect(next.sounds.bass.octave).toBe(-1)
    }
  })
  it('picks a rig for the genre when only one half is named', () => {
    const metal = applyEdit(generateSong('metal', { seed: 1 }), { type: 'bass_rig', amp: 'tube' }).song
    expect(metal.bassRig).toEqual({ model: 'active-five', amp: 'tube' })
  })
  it('reads rigs from chat, and a jazz bass is not an upright', () => {
    expect(parseBassRigAsk('put the bass through an svt')).toEqual({ amp: 'tube' })
    expect(parseBassRigAsk('darkglass on a 5 string bass')).toEqual({ model: 'active-five', amp: 'grind' })
    expect(parseBassRigAsk('make it a jazz bass')).toEqual({ model: 'j-style' })
    expect(parseBassRigAsk('P bass')).toEqual({ model: 'p-style' })
    expect(parseBassRigAsk('more bass')).toBeUndefined()
    const reply = respondSong('make the bass a jazz bass', generateSong('punk', { seed: 2 }))
    expect(reply.edits).toContainEqual({ type: 'bass_rig', model: 'j-style' })
    expect(reply.edits?.some((edit) => edit.type === 'design_sound' && edit.part === 'bass')).toBe(false)
  })
})
