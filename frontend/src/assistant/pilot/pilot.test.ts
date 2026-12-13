import { afterEach, describe, expect, it, vi } from 'vitest'
import { perform } from './act'
import { goalFrom, wantsPilot, wantsPilotStop } from './intent'
import { planOffline, splitClauses } from './recipes'
import { findByLabel, takeSnapshot } from './snapshot'
import { pilotActionFromToolCall, PILOT_TOOLS } from './tools'

const all = () => true

describe('take-the-wheel requests', () => {
  it('spots them and pulls out the goal', () => {
    expect(wantsPilot('Fret, take the wheel: make a metal song')).toBe(true)
    expect(goalFrom('Fret, take the wheel: make a metal song')).toBe('make a metal song')
    expect(goalFrom('use the app for me and make a punk song then sing over it')).toBe('make a punk song then sing over it')
    expect(wantsPilot('autopilot: mute the vocals')).toBe(true)
    expect(goalFrom('take control')).toBe('')
  })
  it('leaves ordinary requests and the Drive effect alone', () => {
    expect(wantsPilot('make a metal song')).toBe(false)
    expect(wantsPilot('more drive on the guitar')).toBe(false)
    expect(wantsPilotStop('stop')).toBe(true)
    expect(wantsPilotStop('stop the bass in the intro please')).toBe(true)
  })
})

describe('built-in routines', () => {
  it('splits a request into clauses', () => {
    expect(splitClauses('make a metal song, then sing over it and pick my presets')).toEqual(['make a metal song', 'sing over it', 'pick my presets'])
  })
  it('turns clauses into steps and skips what it cannot do', () => {
    const plan = planOffline('make a dark post punk song, then play it, then sing over it and pick my presets, then write me a novel')
    expect(plan.understood).toEqual(['make a dark post punk song', 'play it', 'sing over it', 'pick my presets'])
    expect(plan.skipped).toEqual(['write me a novel'])
    expect(plan.steps[0]).toEqual({ kind: 'go', page: 'create' })
    expect(plan.steps[1]).toEqual({ kind: 'chat', text: 'make a dark post punk song' })
    expect(plan.steps.filter((step) => step.kind === 'go' && step.page === 'studio')).toHaveLength(1)
    expect(plan.steps.some((step) => step.kind === 'click' && step.what === 'Pick my presets')).toBe(true)
  })
  it('knows karaoke and next', () => {
    expect(planOffline('mute the vocals').steps.some((step) => step.kind === 'click' && /Mute/.test(step.what))).toBe(true)
    expect(planOffline('give me another one').steps.some((step) => step.kind === 'click' && step.what === 'Next')).toBe(true)
  })
})

describe('tool calls', () => {
  it('has valid schemas and checks inputs', () => {
    for (const tool of PILOT_TOOLS) for (const key of tool.input_schema.required ?? []) expect(tool.input_schema.properties).toHaveProperty(key)
    expect(pilotActionFromToolCall('click', { id: 3 })).toEqual({ name: 'click', id: 3 })
    expect(pilotActionFromToolCall('click', { id: 'x' })).toBeUndefined()
    expect(pilotActionFromToolCall('go_to', { page: 'studio' })).toEqual({ name: 'go_to', page: 'studio' })
    expect(pilotActionFromToolCall('go_to', { page: 'admin' })).toBeUndefined()
    expect(pilotActionFromToolCall('wait', { seconds: 60 })).toEqual({ name: 'wait', seconds: 8 })
    expect(pilotActionFromToolCall('rm_rf', {})).toBeUndefined()
  })
})

describe('reading and using the page', () => {
  afterEach(() => { document.body.innerHTML = '' })

  function page() {
    document.body.innerHTML = `
      <h1>Studio</h1>
      <button aria-label="Play">▶</button>
      <button>New session</button>
      <label>Reverb mix <input type="range" min="0" max="100" value="20"></label>
      <label>Genre <select><option value="post-punk">Post Punk</option><option value="metal">Metal</option></select></label>
      <textarea placeholder="Tell Fret what to make…"></textarea>
      <div data-pilot-ignore><button>Stop (Esc)</button></div>`
  }

  it('lists controls with numbers, labels and state', () => {
    page()
    const snapshot = takeSnapshot(document, all)
    expect(snapshot.text).toContain('Headings: Studio')
    expect(snapshot.text).toContain('[1] button "Play"')
    expect(snapshot.text).toContain('slider "Reverb mix" value=20 min=0 max=100')
    expect(snapshot.text).toContain('menu "Genre" value="Post Punk" options=[Post Punk | Metal]')
    expect(snapshot.text).not.toContain('Stop (Esc)')
    expect(findByLabel(snapshot, /tell fret/i)?.kind).toBe('textbox')
  })

  it('clicks, sets sliders and menus, types, and refuses risky buttons unless asked', async () => {
    page()
    const snapshot = takeSnapshot(document, all)
    const play = vi.fn()
    snapshot.elements[0].el.addEventListener('click', play)
    expect(await perform({ name: 'click', id: 1 }, snapshot, { pace: 0 })).toBe('Clicked "Play".')
    expect(play).toHaveBeenCalledOnce()

    expect(await perform({ name: 'click', id: 2 }, snapshot, { pace: 0, goal: 'make a song' })).toMatch(/^Error: "New session" would throw work away/)
    expect(await perform({ name: 'click', id: 2 }, snapshot, { pace: 0, goal: 'start a new session' })).toBe('Clicked "New session".')

    const slider = document.querySelector('input') as HTMLInputElement
    const heard = vi.fn()
    slider.addEventListener('input', heard)
    expect(await perform({ name: 'set_value', id: 3, value: '250' }, snapshot, { pace: 0 })).toBe('Set "Reverb mix" to 100.')
    expect(slider.value).toBe('100')
    expect(heard).toHaveBeenCalled()

    expect(await perform({ name: 'set_value', id: 4, value: 'metal' }, snapshot, { pace: 0 })).toBe('Set "Genre" to "Metal".')
    expect((document.querySelector('select') as HTMLSelectElement).value).toBe('metal')

    const box = document.querySelector('textarea') as HTMLTextAreaElement
    const enter = vi.fn()
    box.addEventListener('keydown', (event) => enter(event.key))
    expect(await perform({ name: 'type', id: 5, text: 'make it heavier', submit: true }, snapshot, { pace: 0 })).toContain('pressed Enter')
    expect(box.value).toBe('make it heavier')
    expect(enter).toHaveBeenCalledWith('Enter')

    expect(await perform({ name: 'click', id: 99 }, snapshot, { pace: 0 })).toMatch(/^Error/)
  })
})
