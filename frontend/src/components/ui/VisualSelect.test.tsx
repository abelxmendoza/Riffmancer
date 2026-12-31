import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { VisualSelect } from './VisualSelect'

describe('VisualSelect', () => {
  afterEach(cleanup)
  it('shows illustrated grouped options and changes the native value', () => {
    const change = vi.fn()
    render(<VisualSelect aria-label="Vocal preset" art="vocal" defaultValue="clean" onChange={change}>
      <optgroup label="Metal"><option value="clean">Clean Lead</option><option value="fry">Scream / Fry</option></optgroup>
    </VisualSelect>)
    const select = screen.getByRole('combobox', { name: 'Vocal preset' })
    fireEvent.click(select)
    expect(screen.getByRole('listbox')).toBeTruthy()
    expect(screen.getByText('Metal')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Scream / Fry' }))
    expect((select as HTMLSelectElement).value).toBe('fry')
    expect(change).toHaveBeenCalledOnce()
  })
  it('supports keyboard selection and escape', () => {
    render(<VisualSelect aria-label="Sound" art="vocal"><option value="a">A</option><option value="b">B</option></VisualSelect>)
    const select = screen.getByRole('combobox', { name: 'Sound' })
    fireEvent.keyDown(select, { key: 'ArrowDown' })
    fireEvent.keyDown(select, { key: 'ArrowDown' })
    fireEvent.keyDown(select, { key: 'Enter' })
    expect((select as HTMLSelectElement).value).toBe('b')
    fireEvent.keyDown(select, { key: 'ArrowDown' })
    fireEvent.keyDown(select, { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
