import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ChatCopy, ChatText } from './ChatText'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('selectable Fret chat', () => {
  it('renders emphasis as selectable text without interpreting HTML', () => {
    render(<ChatText text="Try **Natural** <script>bad()</script>" />)
    expect(screen.getByText('Natural').tagName).toBe('STRONG')
    expect(screen.getByText(/<script>bad/)).toBeTruthy()
    expect(document.querySelector('script')).toBeNull()
  })
  it('copies the complete message', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    render(<ChatCopy text="Your query" label="Copy your message" />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy your message' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('Your query'))
    vi.unstubAllGlobals()
  })
  it('offers selectable text when clipboard access fails', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } })
    render(<ChatCopy text="Copy me" label="Copy response" />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy response' }))
    const field = await screen.findByRole('textbox', { name: 'Text to copy' }) as HTMLTextAreaElement
    expect(field.value).toBe('Copy me')
    expect(field.selectionEnd).toBe(7)
    vi.unstubAllGlobals()
  })
})
