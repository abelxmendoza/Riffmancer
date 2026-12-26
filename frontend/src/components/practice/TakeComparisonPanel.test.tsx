import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addTake, deleteTake, resetTakesStore } from '../../takes/store'
import { TakeComparisonPanel } from './TakeComparisonPanel'

const pause = vi.fn()
const play = vi.fn(async () => undefined)

vi.mock('../../services/api', () => ({
  uploadProject: vi.fn(), startSeparation: vi.fn(), getSeparation: vi.fn(),
}))
vi.mock('../../audio/VocalChain', () => ({
  VOCAL_TONE_PRESETS: [{ id: 'clean', label: 'Clean', description: 'Clean' }],
  VocalPlaybackChain: class { attach = vi.fn(); resume = vi.fn(); setRecipe = vi.fn(); dispose = vi.fn() },
}))

describe('TakeComparisonPanel lifecycle', () => {
  beforeEach(() => {
    resetTakesStore()
    pause.mockClear()
    play.mockClear()
    vi.stubGlobal('Audio', class {
      src = ''
      currentTime = 0
      pause = pause
      play = play
      addEventListener = vi.fn()
    })
  })
  afterEach(() => { resetTakesStore(); vi.unstubAllGlobals() })

  it('stops an active audition when its selected take disappears', async () => {
    const first = addTake({ blob: new Blob(['a']), extension: 'wav', mimeType: 'audio/wav', durationSeconds: 2, source: 'mic' })
    addTake({ blob: new Blob(['b']), extension: 'wav', mimeType: 'audio/wav', durationSeconds: 2, source: 'mic' })
    render(<TakeComparisonPanel />)
    await act(async () => Promise.resolve())
    fireEvent.change(screen.getByLabelText('Select Take A'), { target: { value: first.id } })
    fireEvent.click(screen.getByRole('button', { name: 'Play Take A' }))
    expect(play).toHaveBeenCalledOnce()

    act(() => deleteTake(first.id))
    expect(pause).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Pause Take A' })).not.toBeInTheDocument()
  })
})
