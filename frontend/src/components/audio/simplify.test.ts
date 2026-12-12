import { describe, expect, it, vi } from 'vitest'
import { addBot, addUser, clearMessages, getMessages, historyForLive, resolveMessage } from '../../assistant/fretChat'
import { hrefFor, routeFromHash } from '../../lib/route'
import { handOffAudio, registerAudioHandler } from './addAudioBus'

describe('one Fret conversation', () => {
  it('keeps one list of messages, saved in the browser', () => {
    clearMessages()
    addUser('make a punk song')
    const pending = addBot('Thinking…', { pending: true })
    resolveMessage(pending, 'Here you go.', { live: true })
    expect(getMessages().map((message) => message.text)).toEqual(['make a punk song', 'Here you go.'])
    expect(getMessages()[1].live).toBe(true)
    expect(historyForLive()).toEqual([{ role: 'user', text: 'make a punk song' }, { role: 'assistant', text: 'Here you go.' }])
    expect(JSON.parse(window.localStorage.getItem('riffmancer.fret.messages') ?? '[]')).toHaveLength(2)
    clearMessages()
  })
})

describe('four pages', () => {
  it('sends old links to the page that has those features now', () => {
    expect(routeFromHash('#/beats')).toBe('create')
    expect(routeFromHash('#/stems')).toBe('player')
    expect(routeFromHash('#/riff')).toBe('riff')
    expect(hrefFor('beats')).toBe('#/create')
    expect(hrefFor('stems')).toBe('#/player')
    expect(hrefFor('home')).toBe('#/')
  })
})

describe('Add audio hand-off', () => {
  it('holds audio until the page for its job opens, then hands it over once', async () => {
    const audio = new Blob(['x'])
    handOffAudio({ purpose: 'tabs', audio, label: 'your recording' })
    const handler = vi.fn()
    const off = registerAudioHandler('tabs', handler)
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(handler).toHaveBeenCalledWith({ purpose: 'tabs', audio, label: 'your recording' })
    handOffAudio({ purpose: 'tabs', audio, label: 'again' })
    expect(handler).toHaveBeenCalledTimes(2)
    off()
    const later = vi.fn()
    registerAudioHandler('like', later)
    handOffAudio({ purpose: 'tabs', audio, label: 'held' })
    expect(later).not.toHaveBeenCalled()
  })
})
