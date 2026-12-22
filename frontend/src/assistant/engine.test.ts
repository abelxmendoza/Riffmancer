import { describe, expect, it } from 'vitest'
import { GENRES } from '../beatmaker/genres'
import { NOTE_NAMES } from '../beatmaker/theory'
import type { BeatStatus } from './bus'
import { chipsFor, findGenre, findKey, genreDescription, respond } from './engine'

const beat: BeatStatus = { ready: true, playing: false, genreId: 'post-punk', bpm: 142, root: 4, scale: 'minor' }
const ctx = { route: 'beats' as const, beat }

describe('assistant brain', () => {
  it('recognizes genres, with post punk winning over punk', () => {
    expect(findGenre('make it post punk')).toBe('post-punk')
    expect(findGenre('some punk please')).toBe('punk')
    expect(findGenre('dnb vibes')).toBe('drum-and-bass')
    expect(findGenre('dembow')).toBe('reggaeton')
    expect(findGenre('thrash it')).toBe('metal')
  })

  it('reads keys without mistaking ordinary words', () => {
    expect(findKey('key of a minor')).toEqual({ root: 9, scale: 'minor' })
    expect(findKey('in f# major')).toEqual({ root: 6, scale: 'major' })
    expect(findKey('in a minute')).toBeUndefined()
  })

  it('turns a request into Beat Maker actions', () => {
    const result = respond('Make a metal beat at 170 bpm', ctx)
    expect(result.actions).toEqual([{ type: 'genre', id: 'metal' }, { type: 'tempo', bpm: 170 }, { type: 'play' }])
    expect(result.mood).toBe('rocking')
    expect(result.unknown).toBe(false)
  })

  it('handles transport, fills, variations and parts', () => {
    const playing = { ...ctx, beat: { ...beat, playing: true } }
    expect(respond('faster', playing).actions).toEqual([{ type: 'tempo', delta: 10 }])
    expect(respond('add a fill', playing).actions).toEqual([{ type: 'fill' }])
    expect(respond('switch to beat B', playing).actions).toEqual([{ type: 'variation', which: 'alt' }])
    expect(respond('drop the bass', playing).actions).toEqual([{ type: 'part', part: 'bass', on: false }])
    expect(respond('stop', playing).actions).toEqual([{ type: 'stop' }])
  })

  it('tells apart a darker synth from a darker song', () => {
    expect(respond('make the synth darker', ctx).actions).toEqual([{ type: 'synth', tweak: 'darker' }])
    expect(respond('make it more evil', ctx).actions).toEqual([{ type: 'key', scale: 'phrygian' }])
  })

  it('opens the Beat Maker when a command comes from another page', () => {
    expect(respond('make it reggaeton', { ...ctx, route: 'home' }).navigate).toBe('beats')
    expect(respond('open the stem lab', ctx).navigate).toBe('stems')
  })

  it('answers how-to questions without changing anything', () => {
    const result = respond('How do I play chords?', ctx)
    expect(result.actions).toEqual([])
    expect(result.text).toMatch(/white key/)
  })

  it('admits when it does not know', () => {
    const result = respond('what is the capital of peru', ctx)
    expect(result.unknown).toBe(true)
    expect(result.mood).toBe('confused')
  })

  it('offers chips that fit the page', () => {
    expect(chipsFor('beats', { ...beat, playing: true })).toContain('Add a fill')
    expect(chipsFor('home', beat).length).toBeGreaterThan(2)
  })

  it('describes every genre from its real preset', () => {
    for (const genre of GENRES) {
      const text = genreDescription(genre.id)
      expect(text).toContain(genre.tagline)
      expect(text).toContain(`${genre.bpm.min}–${genre.bpm.max} BPM`)
      expect(text).toContain(`starts at ${genre.bpm.default}`)
      expect(text).toContain(NOTE_NAMES[genre.key.root])
      expect(text).toContain(genre.progression.join('-'))
    }
  })

  it('answers genre questions without touching the band', () => {
    const metal = GENRES.find((genre) => genre.id === 'metal')!
    const result = respond('Tell me about metal', { ...ctx, route: 'home' })
    expect(result.actions).toEqual([])
    expect(result.navigate).toBeUndefined()
    expect(result.text).toContain(`${metal.bpm.min}–${metal.bpm.max} BPM`)
    expect(respond('what is post punk?', ctx).text).toMatch(/^Post Punk:/)
  })

  it('gives tips for the loaded genre, or a named one', () => {
    const house = GENRES.find((genre) => genre.id === 'house')!
    const metal = GENRES.find((genre) => genre.id === 'metal')!
    expect(respond('Give me a tip for this genre', { ...ctx, beat: { ...beat, genreId: 'house' } }).text).toContain(house.tips[0])
    expect(respond('any metal tips?', ctx).text).toContain(metal.tips[0])
  })

  it('explains the computer keys instead of starting the band', () => {
    const result = respond('Which keys play what?', ctx)
    expect(result.actions).toEqual([])
    expect(result.text).toMatch(/Z X C V B N M/)
  })

  it('explains chord progressions', () => {
    expect(respond('what does chord progression mean?', ctx).text).toMatch(/1-6-3-7/)
  })

  it('answers every starter chip that is a question', () => {
    for (const route of ['home', 'beats', 'stems'] as const) {
      for (const chip of chipsFor(route, beat)) expect(respond(chip, { route, beat }).unknown, chip).toBe(false)
    }
  })

  it('controls recording without accidentally starting playback', () => {
    expect(respond('start recording', ctx).actions).toEqual([{ type: 'record', on: true }])
    expect(respond('record a take', ctx).actions).toEqual([{ type: 'record', on: true }])
    expect(respond('stop recording', { ...ctx, beat: { ...beat, playing: true, recording: true } }).actions).toEqual([{ type: 'record', on: false }])
    expect(chipsFor('beats', { ...beat, recording: true })).toContain('Stop recording')
  })

  it('triggers take ingestion and stem separation without forcing navigation', () => {
    const ingest = respond('ingest my take', { ...ctx, route: 'stems' })
    expect(ingest.actions).toEqual([{ type: 'ingestTake', separate: false }])
    expect(ingest.navigate).toBeUndefined()

    const split = respond('separate my take', ctx)
    expect(split.actions).toEqual([{ type: 'ingestTake', separate: true }])

    const sendToLab = respond('send my take to stem lab', ctx)
    expect(sendToLab.actions).toEqual([{ type: 'ingestTake', separate: false }])
  })

  it('switches between keyboard, guitar, and bass fretboards and tunings without muting bass', () => {
    expect(respond('switch to guitar fretboard', ctx).actions).toEqual([{ type: 'instrument', view: 'guitar', tuning: undefined, playMode: undefined }])
    expect(respond('drop d bass', ctx).actions).toEqual([{ type: 'instrument', view: 'bass', tuning: 'bass-drop-d', playMode: undefined }])
    expect(respond('5 string bass', ctx).actions).toEqual([{ type: 'instrument', view: 'bass', tuning: 'bass-5-string', playMode: undefined }])
    expect(respond('drop c with power chords', ctx).actions).toEqual([{ type: 'instrument', view: 'guitar', tuning: 'guitar-drop-c', playMode: 'power' }])
    expect(respond('show keyboard', ctx).actions).toEqual([{ type: 'instrument', view: 'keyboard', tuning: undefined, playMode: undefined }])
    // Still mutes bass when asked to drop the bass.
    expect(respond('drop the bass', ctx).actions).toEqual([{ type: 'part', part: 'bass', on: false }])
  })

  it('picks presets by exact name, vibe, cycling, and undo offline with interactive suggestions', () => {
    const exact = respond('load Acid squelch', ctx)
    expect(exact.actions).toEqual([{ type: 'preset', part: 'lead', patchName: 'Acid squelch' }])
    expect(exact.suggestions?.length).toBeGreaterThanOrEqual(1)

    const vibe = respond('recommend a dreamy chords preset', ctx)
    expect(vibe.unknown).toBe(false)
    expect(vibe.suggestions?.length).toBeGreaterThanOrEqual(1)
    expect(vibe.suggestions?.[0]).toMatchObject({ kind: 'preset', part: 'chords' })

    const next = respond('next bass preset', ctx)
    expect(next.actions).toEqual([{ type: 'cyclePreset', part: 'bass', direction: 1 }])

    const undo = respond('undo preset', ctx)
    expect(undo.actions).toEqual([{ type: 'undoPreset', part: undefined }])

    const targeted = respond('make the bass heavier', ctx)
    expect(targeted.actions).toEqual([{ type: 'synth', part: 'bass', tweak: 'heavier' }])
  })

  it('drives vocal rehearsal, stem presets, pitch transpose, lyrics, and overdubbing via workstation actions', () => {
    const karaoke = respond('karaoke mode', { ...ctx, route: 'practice' })
    expect(karaoke.workstationActions).toEqual([{ type: 'stemPreset', presetId: 'mute-vocals' }])
    expect(karaoke.suggestions?.length).toBeGreaterThanOrEqual(1)

    const setup = respond('vocal rehearsal setup', { ...ctx, route: 'create' })
    expect(setup.navigate).toBe('practice')
    expect(setup.workstationActions).toEqual([
      { type: 'stemPreset', presetId: 'vocals-down' },
      { type: 'openVocalTuner' },
    ])

    const pitch = respond('drop 2 semitones for my voice', { ...ctx, route: 'practice' })
    expect(pitch.workstationActions).toEqual([{ type: 'pitchShift', delta: -2 }])

    const slow = respond('slow the song to 80%', { ...ctx, route: 'practice' })
    expect(slow.workstationActions).toEqual([{ type: 'speed', rate: 0.8 }])

    const lyrics = respond('extract lyrics', { ...ctx, route: 'practice' })
    expect(lyrics.workstationActions).toEqual([{ type: 'extractLyrics' }])

    const overdub = respond('record a vocal overdub', { ...ctx, route: 'practice' })
    expect(overdub.workstationActions).toEqual([{ type: 'startVocalOverdub' }])

    const coach = respond('analyze my vocal take', { ...ctx, route: 'practice' })
    expect(coach.workstationActions).toEqual([{ type: 'analyzeVocalTake' }])

    const questionCoach = respond('how did my vocals sound?', { ...ctx, route: 'practice' })
    expect(questionCoach.workstationActions).toEqual([{ type: 'analyzeVocalTake' }])

    const postPunkVox = respond('post punk vocals', { ...ctx, route: 'practice' })
    expect(postPunkVox.workstationActions?.[0]).toMatchObject({ type: 'applyVocalFx', recipe: { id: 'post-punk-slap' } })
    expect(postPunkVox.suggestions?.[0]).toMatchObject({ kind: 'vocalFx', recipe: { id: 'post-punk-slap' } })

    const mudVox = respond('fix muddy vocals', { ...ctx, route: 'practice' })
    expect(mudVox.workstationActions?.[0]).toMatchObject({ type: 'applyVocalFx', recipe: { id: 'de-mud-presence' } })

    const sibVox = respond('tame sibilance', { ...ctx, route: 'practice' })
    expect(sibVox.workstationActions?.[0]).toMatchObject({ type: 'applyVocalFx', recipe: { id: 'de-ess-smooth' } })

    const grittyVox = respond('gritty vocals', { ...ctx, route: 'practice' })
    expect(grittyVox.workstationActions?.[0]).toMatchObject({ type: 'applyVocalFx', recipe: { id: 'grit-punch' } })

    const guide = respond('hum a post punk baritone melody', { ...ctx, route: 'practice' })
    expect(guide.workstationActions?.[0]).toEqual({
      type: 'soundOutVocal',
      style: 'post-punk',
      register: 'baritone',
      vowel: 'mmm',
    })

    const bassTab = respond('transcribe the bass line', { ...ctx, route: 'practice' })
    expect(bassTab.workstationActions?.[0]).toEqual({ type: 'transcribeChart', target: 'bass' })

    const guitarTab = respond('make a guitar tab', { ...ctx, route: 'create' })
    expect(guitarTab.workstationActions?.[0]).toEqual({ type: 'transcribeChart', target: 'guitar' })
    expect(guitarTab.navigate).toBe('practice')
  })

  it('drives section-aware arrangement previews, apply, discard, and undo offline', () => {
    const songVar = respond('generate a new song variation', ctx)
    expect(songVar.actions).toEqual([{ type: 'previewArrangement', scope: 'song' }])
    expect(songVar.createSubview).toBe('arrangement')

    const bassVar = respond('vary the bass', ctx)
    expect(bassVar.actions).toEqual([{ type: 'previewArrangement', scope: 'bass' }])

    const riffVar = respond('riff variation', { ...ctx, route: 'practice' })
    expect(riffVar.actions).toEqual([{ type: 'previewArrangement', scope: 'riff' }])
    expect(riffVar.navigate).toBe('create')

    expect(respond('apply the variation', ctx).actions).toEqual([{ type: 'applyArrangement' }])
    expect(respond('discard the preview', ctx).actions).toEqual([{ type: 'discardArrangement' }])
    expect(respond('undo arrangement', ctx).actions).toEqual([{ type: 'undoArrangement' }])
  })
})
