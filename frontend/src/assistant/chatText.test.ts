import { describe, expect, it } from 'vitest'
import { chatParts, conversationCopyText, messageCopyText, plainChatText } from './chatText'

describe('chat copying', () => {
  it('preserves user queries exactly and strips formatting from responses', () => {
    expect(messageCopyText({ id: 1, from: 'user', text: 'Use **this**' })).toBe('Use **this**')
    expect(plainChatText('\\*\\*Clean\\*\\* the `take`')).toBe('Clean the take')
    expect(chatParts('Try **Natural**.')).toEqual([
      { kind: 'text', text: 'Try ' }, { kind: 'bold', text: 'Natural' }, { kind: 'text', text: '.' },
    ])
  })
  it('copies completed turns, lists and lyrics without action buttons', () => {
    expect(conversationCopyText([
      { id: 1, from: 'user', text: 'Help' },
      { id: 2, from: 'bot', text: '**Done**', list: ['Noise reduced'], lyrics: ['A line'], actions: [{ kind: 'ask', label: 'Again', text: 'Again' }] },
      { id: 3, from: 'bot', text: 'Thinking', pending: true },
    ])).toBe('You\nHelp\n\nFret\nDone\n• Noise reduced\nA line')
  })
})
