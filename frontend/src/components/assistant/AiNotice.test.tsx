import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { asksAboutAi } from '../../assistant/aboutAi'
import { AiNotice } from './AiNotice'

describe('the notice that Fret has no AI model', () => {
  it('shows only when live AI is known to be off', () => {
    expect(renderToStaticMarkup(<AiNotice live="offline" />)).toContain('isn’t connected to an AI model')
    expect(renderToStaticMarkup(<AiNotice live="live" />)).toBe('')
    expect(renderToStaticMarkup(<AiNotice live="checking" />)).toBe('')
  })
  it.each(['are you an AI?', 'Are you ChatGPT', 'do you use an LLM', 'is Fret connected to AI?', 'what AI model are you'])('Fret owns up to: %s', (text) => expect(asksAboutAi(text)).toBe(true))
  it.each(['turn the AI singer off', 'match the AI vocal', 'make a song about AI', 'do you have a metal preset'])('leaves alone: %s', (text) => expect(asksAboutAi(text)).toBe(false))
})
