import { beforeEach, describe, expect, it } from 'vitest'
import { DAWS } from '../lib/daws'
import { fretDone, fretGoes, getGuest, resumeGuest, STOPPED, stopGuest } from './guest'
import { callPageTool } from './pageTools'
import { isLearned, loadSession, NOT_THE_PROJECT, onDesktop, saveSession, SESSION_APPS, sessionPrompt } from './session'

describe('an AI session', () => {
  beforeEach(() => window.localStorage.clear())

  it('checks the setup the first time only', async () => {
    saveSession({ ai: 'claude', daw: 'GarageBand', opened: ['claude'] })
    expect(sessionPrompt(loadSession())).toContain('This is our first time')
    expect(await callPageTool('remember_setup', { suno: true, browser: true, daw: true, junk: true })).toContain('Saved')
    expect(isLearned(loadSession())).toBe(true)
    const prompt = sessionPrompt(loadSession())
    expect(prompt).toContain('Setup already works (Suno, the browser, GarageBand)')
    expect(prompt).not.toContain('first time')
  })
  it('checks again for a new desktop DAW, or one it couldn’t reach', async () => {
    saveSession({ daw: 'GarageBand', opened: ['claude'] })
    await callPageTool('remember_setup', { daw: true })
    saveSession({ daw: 'REAPER' })
    expect(isLearned(loadSession())).toBe(false)
    expect(sessionPrompt(loadSession())).not.toContain('GarageBand')
    await callPageTool('remember_setup', { daw: false })
    expect(isLearned(loadSession())).toBe(false)
    saveSession({ daw: 'Suno Studio' })
    expect(isLearned(loadSession())).toBe(true)
  })
  it('learns from any AI that reaches the page, but only after being opened', async () => {
    await callPageTool('read_guide')
    expect(loadSession().works).toEqual([])
    saveSession({ opened: ['claude'] })
    await callPageTool('read_guide')
    expect(loadSession().works).toEqual(['claude'])
    expect(await callPageTool('remember_setup', {})).toHaveProperty('error')
  })
  it('always carries the rules, for every AI and DAW', () => {
    for (const { id, launch, setup } of SESSION_APPS) for (const daw of ['', 'Suno Studio', ...DAWS.map((item) => item.name)]) {
      const prompt = sessionPrompt({ ...loadSession(), ai: id, daw, plan: 'Make “Niebla” & sing it' })
      expect(prompt).toContain('Never start a recording')
      expect(prompt).toContain('Ask before you spend credits')
      expect(prompt).toContain('Make “Niebla” & sing it')
      if (daw) expect(prompt).toContain(daw)
      if (onDesktop(daw) && id !== 'muse') expect(prompt).toContain('never overwrite or delete')
      const link = launch(prompt)
      if (link) expect(decodeURIComponent(link.split(/[?&](?:q|prompt)=/)[1])).toBe(id === 'chatgpt' ? `${prompt}\n\n${NOT_THE_PROJECT}` : prompt)
      expect(setup(daw).length).toBeLessThanOrEqual(4)
    }
  })
  it('survives a broken memory', () => {
    window.localStorage.setItem('riffmancer.aiSession', '{"ai":"other","works":"x","reach":null}')
    expect(loadSession()).toMatchObject({ ai: 'claude', works: [], reach: {} })
  })
})

describe('your AI as Fret', () => {
  beforeEach(() => { window.localStorage.clear(); resumeGuest() })
  it('shows whose AI it is and what it is doing', async () => {
    saveSession({ ai: 'chatgpt', opened: ['chatgpt'] })
    const work = callPageTool('read_guide')
    expect(getGuest()).toMatchObject({ on: true, working: true, name: 'ChatGPT', doing: 'Reading how this works' })
    await work
    expect(getGuest()).toMatchObject({ on: true, working: false })
  })
  it('really stops when someone presses Stop', async () => {
    await callPageTool('read_guide')
    stopGuest()
    expect(await callPageTool('read_guide')).toEqual({ error: STOPPED })
    resumeGuest()
    expect(await callPageTool('read_guide')).not.toHaveProperty('error')
  })
  it('stays stopped when Fret does something for the person meanwhile', async () => {
    await callPageTool('read_guide')
    stopGuest()
    await fretGoes('Finishing your vocal')
    expect(getGuest()).toMatchObject({ name: 'Fret', stopped: false })
    expect(await callPageTool('read_guide')).toEqual({ error: STOPPED })
    fretDone()
    expect(getGuest()).toMatchObject({ stopped: true })
    resumeGuest()
    expect(await callPageTool('read_guide')).not.toHaveProperty('error')
  })
})
