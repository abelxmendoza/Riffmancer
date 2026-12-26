import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { defaultPracticeState } from '../../practice/store'
import { PracticeControlsBar } from './PracticeControlsBar'

describe('PracticeControlsBar', () => {
  it('explains native linked speed and pitch honestly', () => {
    render(<PracticeControlsBar
      currentTime={0} durationSeconds={60}
      state={{ ...defaultPracticeState('p'), pitchSemitones: 2 }}
      onSetLoopA={vi.fn()} onSetLoopB={vi.fn()} onToggleLoop={vi.fn()} onClearLoop={vi.fn()}
      onSpeedChange={vi.fn()} onPitchChange={vi.fn()} onToggleMetronome={vi.fn()} onMetronomeBpmChange={vi.fn()}
    />)
    expect(screen.getByText('Linked speed/pitch · experimental')).toBeInTheDocument()
    expect(screen.getByText(/pitch changes also affect effective playback speed/i)).toBeInTheDocument()
  })
})
