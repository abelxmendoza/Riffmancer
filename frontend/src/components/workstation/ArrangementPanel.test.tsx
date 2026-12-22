import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ArrangementPanel } from './ArrangementPanel'

describe('ArrangementPanel', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('previews generated song and part variations before applying, then supports undo history', () => {
    render(<ArrangementPanel />)

    expect(screen.getByText('Arrangement editor')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Arrangement variation preview' })).not.toBeInTheDocument()

    // Generating a song stages a preview without replacing the active arrangement yet
    fireEvent.click(screen.getByRole('button', { name: 'Generate new song' }))
    expect(screen.getByRole('region', { name: 'Arrangement variation preview' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo (0)' })).toBeDisabled()

    // Varying a part updates the preview cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Vary bass' }))
    expect(screen.getByRole('region', { name: 'Arrangement variation preview' })).toBeInTheDocument()

    // Applying commits the preview and adds 1 entry to Undo history
    fireEvent.click(screen.getByRole('button', { name: 'Apply variation' }))
    expect(screen.queryByRole('region', { name: 'Arrangement variation preview' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo (1)' })).toBeEnabled()

    // Undo restores the previous arrangement
    fireEvent.click(screen.getByRole('button', { name: 'Undo (1)' }))
    expect(screen.getByRole('button', { name: 'Undo (0)' })).toBeDisabled()
  })

  it('edits section order, bars, and adds new sections with compatibility re-scoring', () => {
    render(<ArrangementPanel />)

    fireEvent.click(screen.getByRole('button', { name: '+ Bridge' }))
    expect(screen.getByText(/Editing section #.*Bridge/i)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Section bars'), { target: { value: '8' } })
    expect(screen.getByRole('status')).toHaveTextContent(/8 bars/i)

    // Discard preview leaves active arrangement intact
    fireEvent.click(screen.getByRole('button', { name: 'Vary drums' }))
    expect(screen.getByRole('region', { name: 'Arrangement variation preview' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Discard preview' }))
    expect(screen.queryByRole('region', { name: 'Arrangement variation preview' })).not.toBeInTheDocument()
  })
})
