import { describe, expect, it } from 'vitest'
import { savedSounds, soundReply } from '../assistant/soundChat'
import { respondSong } from '../assistant/songBrain'
import { applyEdit, applyEdits } from './edit'
import { generateSong } from './generate'
import { commit, EMPTY_HISTORY } from './history'
import { drumVoiceAsks, nextSoundAsk, soundChoices, tryAsAsk } from './soundSwap'
import { isSongSpec } from './spec'

const punk = () => generateSong('post-punk', { seed: 4 })

describe('one instrument at a time', () => {
  it('reads swap asks and leaves pattern asks alone', () => {
    expect(nextSoundAsk('different drums')).toBe('drums')
    expect(nextSoundAsk('I want the drums to sound different')).toBe('drums')
    expect(nextSoundAsk('change the bass sound')).toBe('bass')
    expect(nextSoundAsk('another guitar tone')).toBe('chords')
    expect(nextSoundAsk('next synth')).toBe('lead')
    expect(nextSoundAsk("i don't like the drums")).toBe('drums')
    expect(nextSoundAsk('new drums')).toBeUndefined()
    expect(nextSoundAsk('different drum beat')).toBeUndefined()
    expect(nextSoundAsk('a different bass line')).toBeUndefined()
    expect(tryAsAsk('try the drums as live drums, roomy')).toEqual({ part: 'drums', description: 'live drums, roomy' })
  })
  it('swaps a sound, keeps every note, and moves on each press', () => {
    let song = punk()
    const seen = new Set<string>()
    for (const part of ['drums', 'bass', 'chords', 'lead'] as const) {
      for (let press = 0; press < 3; press++) {
        const next = applyEdit(song, { type: 'next_sound', part }).song
        expect(isSongSpec(next)).toBe(true)
        expect(next.sections).toEqual(song.sections)
        const sound = part === 'drums' ? JSON.stringify(next.kit) : next.sounds[part].name
        expect(sound).not.toBe(part === 'drums' ? JSON.stringify(song.kit) : song.sounds[part].name)
        seen.add(sound)
        song = next
      }
    }
    expect(seen.size).toBeGreaterThanOrEqual(8)
    expect(soundChoices(song, 'bass', 2)).toHaveLength(2)
  })
  it('shapes one drum and leaves the others', () => {
    expect(drumVoiceAsks('deeper kick')).toEqual([{ target: 'kick', tweaks: ['deeper'] }])
    expect(drumVoiceAsks('make the snare sound like a gunshot')).toEqual([{ target: 'snare', tweaks: ['gunshot'] }])
    expect(drumVoiceAsks('808 kick, live snare')).toEqual([{ target: 'kick', tweaks: [], source: 'tr808' }, { target: 'snare', tweaks: [], source: 'acoustic' }])
    expect(drumVoiceAsks('shorter hi-hats')).toEqual([{ target: 'hats', tweaks: ['shorter'] }])
    expect(drumVoiceAsks('kick on every beat')).toBeUndefined()
    const song = punk()
    const { song: next } = applyEdits(song, [{ type: 'drum_voice', target: 'kick', tweaks: ['deeper'] }, { type: 'drum_voice', target: 'snare', source: 'acoustic' }])
    expect(next.kit.voices?.kick?.tune).toBe(-3)
    expect(next.kit.kickPitch).toBeLessThan(song.kit.kickPitch)
    expect(next.kit.snareDecay).toBe(song.kit.snareDecay)
    expect(next.samples?.snare?.url).toBe('/drums/acoustic/snare.mp3')
    expect(isSongSpec(next)).toBe(true)
  })
  it('goes through Fret: swap with options, per-drum talk, save, use and go back', () => {
    localStorage.clear()
    const song = punk()
    const reply = respondSong('different drums', song)
    expect(reply.edits).toEqual([{ type: 'next_sound', part: 'drums' }])
    expect(reply.soundOptions).toBe('drums')
    expect(respondSong('snare like a gunshot', song).edits[0]).toMatchObject({ type: 'drum_voice', target: 'snare' })

    const swapped = applyEdits(song, reply.edits).song
    let history = commit(commit(EMPTY_HISTORY, song, 'new song'), swapped, 'different drums')
    const back = soundReply('go back to the drums from before', swapped, history)!
    const restored = applyEdits(swapped, back.edits).song
    expect(restored.kit).toEqual(song.kit)

    soundReply('save these drums as Basement kit', swapped, history)
    expect(savedSounds()[0]).toMatchObject({ name: 'Basement kit', part: 'drums' })
    history = commit(history, restored, 'back')
    const used = applyEdits(restored, soundReply('use my basement kit', restored, history)!.edits).song
    expect(used.kit).toEqual(swapped.kit)
  })
})

describe('going back to one instrument', () => {
  it('restores only that part, not a whole undo', () => {
    const song = generateSong('punk', { seed: 4 })
    const reply = respondSong('go back to the bass from before', song)
    expect(reply.history).toBeUndefined()
    expect(respondSong('undo', song).history).toBe('undo')
  })
})
