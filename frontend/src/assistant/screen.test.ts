import { afterEach, describe, expect, it } from 'vitest'
import { describeScreen } from './screen'
import { addBot, addUser, chatName, clearMessages, getMessages, historyForLive, setChatScope, setMessages, splitByScope } from './fretChat'
import { buttonForStudio, buttonForVocal } from './hands'
import type { StudioView } from './bus'

const view: StudioView = {
  loaded: true, song: 'Test Song', settingUp: false, lines: [{ words: 'first line' }], takes: 3, playing: false, recording: false,
  projectId: 'p1', mode: 'sing', position: 72.4, duration: 200,
  tracks: [{ name: 'Lead vocal', kind: 'vocal' }, { name: 'Drums', kind: 'instrumental', group: 'Band' }, { name: 'Bass', kind: 'instrumental', group: 'Band', muted: true }],
}

describe('what Fret sees', () => {
  it('names the song, the open line card and the band', () => {
    const screen = describeScreen('studio', view, { panel: 'Finish', showing: 'first line', card: { line: 'first line', at: 12.3, part: 'Chorus' } })
    expect(screen.scope).toBe('song:p1')
    expect(screen.label).toBe('Sing · Test Song · “first line”')
    expect(screen.context).toMatchObject({ song: 'Test Song', playhead: '1:12.4', open_panel: 'Finish', line_card_open: { line: 'first line', part: 'Chorus' }, track_groups: { Band: ['Drums', 'Bass'] }, tracks: ['Lead vocal'] })
  })
  it('shows the open panel when no line is picked, and nothing of Sing in Full Studio', () => {
    expect(describeScreen('studio', view, { panel: 'Finish' }).label).toBe('Sing · Test Song · Finish')
    const full = describeScreen('studio', { ...view, mode: 'full' }, { panel: 'Finish', card: { line: 'x', at: 1 } })
    expect(full.label).toBe('Full Studio · Test Song')
    expect(full.context).not.toHaveProperty('line_card_open')
  })
  it('keeps one "no song yet" chat on every page until a song is open', () => {
    expect(describeScreen('create', undefined, {})).toMatchObject({ scope: 'no-song', chat: 'No song yet', label: 'Make' })
    expect(describeScreen('studio', { ...view, settingUp: true }, {})).toMatchObject({ scope: 'no-song', chat: 'No song yet' })
    expect(describeScreen('studio', view, {})).toMatchObject({ scope: 'song:p1', chat: 'Test Song' })
  })
})

describe('a chat per song', () => {
  it('remembers each chat’s name', () => {
    setChatScope('song:z', 'Night Drive')
    expect(chatName('song:z')).toBe('Night Drive')
    expect(chatName(undefined)).toBe('Older chat')
  })

  afterEach(() => { setMessages([]); setChatScope('') })

  it('stamps messages with the song on screen, and sends only those to the AI', () => {
    setChatScope('song:a')
    addUser('about song a'); addBot('ok a')
    setChatScope('song:b')
    addUser('about song b')
    expect(historyForLive()).toEqual([{ role: 'user', text: 'about song b' }])
    const { here, earlier } = splitByScope(getMessages())
    expect(here.map((message) => message.text)).toEqual(['about song b'])
    expect(earlier).toHaveLength(2)
  })
  it('New chat only clears the song on screen', () => {
    setChatScope('song:a'); addUser('keep me')
    setChatScope('song:b'); addUser('clear me')
    clearMessages()
    expect(getMessages().map((message) => message.text)).toEqual(['keep me'])
  })
})

describe('the button Fret goes to', () => {
  it('matches what he was asked', () => {
    expect(buttonForVocal({ kind: 'finish', amount: 'singer' })).toMatchObject({ say: 'Matching you to the AI singer' })
    expect(buttonForVocal({ kind: 'finish', amount: 'singer' }).find?.test('✨ Finish')).toBe(true)
    expect(buttonForVocal({ kind: 'best' }).find?.test('🎙️ My takes')).toBe(true)
    expect(buttonForStudio({ type: 'play' }).find?.test('Play')).toBe(true)
    expect(buttonForVocal({ kind: 'listen' }).find).toBeUndefined()
  })
})
