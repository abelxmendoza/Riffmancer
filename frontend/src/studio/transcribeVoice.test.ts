import { describe, expect, it } from 'vitest'
import { transcriptionError } from './transcribeVoice'

describe('transcription errors', () => {
  it('explains missing attention outputs without suggesting the timing was changed', () => {
    expect(transcriptionError('Model outputs must contain cross attentions to extract timestamps')).toContain('Tap along')
  })
  it('distinguishes network and memory failures', () => {
    expect(transcriptionError('Failed to fetch')).toContain('connection')
    expect(transcriptionError('Out of memory')).toContain('Close other tabs')
  })
})
