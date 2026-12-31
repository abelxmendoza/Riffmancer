import { describe, expect, it } from 'vitest'
import { getBeatStatus, getStudioStatus, registerStudioView, type StudioView } from './bus'
import { respond } from './engine'

const studio = { route: 'studio' as const, beat: getBeatStatus(), studio: getStudioStatus() }

describe('Fret in the Studio', () => {
  it('opens the Studio from anywhere', () => {
    expect(respond('open the studio', { ...studio, route: 'home' }).navigate).toBe('studio')
    expect(respond('I want to record my vocals', { ...studio, route: 'beats' }).navigate).toBe('studio')
  })

  it('records and stops', () => {
    expect(respond('record', studio).studioActions).toEqual([{ type: 'record', on: true }])
    expect(respond('stop recording', studio).studioActions).toEqual([{ type: 'record', on: false }])
    expect(respond('stop', studio).studioActions).toEqual([{ type: 'stop' }])
    expect(respond('play it back', studio).studioActions).toEqual([{ type: 'play' }])
  })

  it('loads presets and genres', () => {
    expect(respond('use the scream preset', studio).studioActions).toEqual([{ type: 'preset', id: 'metal-scream' }])
    expect(respond('give me a telephone voice', studio).studioActions).toEqual([{ type: 'preset', id: 'telephone' }])
    expect(respond('make the vocals reggaeton', studio).studioActions).toEqual([{ type: 'genre', id: 'reggaeton' }])
  })

  it('adds tracks, exports and sets up the session', () => {
    expect(respond('add a double track', studio).studioActions).toEqual([{ type: 'addTrack', role: 'double' }])
    expect(respond('add a scream track', studio).studioActions).toEqual([{ type: 'addTrack', role: 'scream' }])
    expect(respond('export the stems', studio).studioActions).toEqual([{ type: 'export', what: 'stems' }])
    expect(respond('bounce the mix', studio).studioActions).toEqual([{ type: 'export', what: 'mix' }])
    expect(respond('turn the click off', studio).studioActions).toEqual([{ type: 'metronome', on: false }])
    expect(respond('count in 2 bars', studio).studioActions).toEqual([{ type: 'countIn', bars: 2 }])
    expect(respond('tempo 95', studio).studioActions).toEqual([{ type: 'tempo', bpm: 95 }])
  })

  it('exports a DAW pack for any named DAW', () => {
    for (const ask of ['export for Ableton', 'export for FL Studio', 'send it to Reaper', 'export for GarageBand', 'bounce for Audacity', 'export the daw pack']) {
      expect(respond(ask, studio).studioActions).toEqual([{ type: 'export', what: 'dawPack' }])
    }
    const fromHome = respond('export for Ableton', { ...studio, route: 'home' })
    expect(fromHome.navigate).toBe('studio')
    expect(fromHome.studioActions).toEqual([{ type: 'export', what: 'dawPack' }])
  })

  it('points Suno songs at Practice to sing over them', () => {
    const reply = respond('I have a Suno song', { ...studio, route: 'home' })
    expect(reply.navigate).toBe('practice')
    expect(reply.text).toMatch(/Suno/)
    expect(reply.text).toMatch(/sing over my Suno song/)
    expect(reply.text).toMatch(/rights to use/)
    expect(respond('import from Suno', studio).navigate).toBe('practice')
  })

  it('answers studio questions', () => {
    expect(respond('How do I fix latency?', studio).text).toMatch(/Latency fix/)
    expect(respond('what presets are there?', studio).text).toMatch(/Cold Baritone/)
    expect(respond('can it autotune my vocals?', studio).text).toMatch(/Subtle.*Natural.*Hard/)
  })

  it('still sends beat requests to the Beat Maker', () => {
    const reply = respond('make a metal beat', studio)
    expect(reply.navigate).toBe('beats')
    expect(reply.actions[0]).toEqual({ type: 'genre', id: 'metal' })
  })
})

describe('matching the AI singer in a Sing song', () => {
  const view = (takes: number) => registerStudioView(() => ({ loaded: true, song: 'Test', settingUp: false, lines: [], takes, playing: false, recording: false }) as unknown as StudioView)

  it('runs the match, even when asked as a question', () => {
    const stop = view(5)
    for (const ask of ['match my vocal effects to the AI guide', 'can you make my vocals sound like the AI singer?', 'match my takes to the ai singers effects']) {
      expect(respond(ask, studio).studioActions).toEqual([{ type: 'vocal', ask: { kind: 'finish', amount: 'singer' } }])
    }
    stop()
  })

  it('asks for takes first when nothing is sung', () => {
    const stop = view(0)
    const reply = respond('match my vocal to the AI singer', studio)
    expect(reply.studioActions).toBeUndefined()
    expect(reply.text).toMatch(/Sing a few lines first/)
    stop()
  })
})
