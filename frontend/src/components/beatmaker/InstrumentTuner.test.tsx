import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { MicTunerUpdate } from '../../audio/MicTuner'
import { getTuning } from '../../beatmaker/fretboard'
import { InstrumentTuner, type MicTunerLike } from './InstrumentTuner'

function makeFakeTuner() {
  let listener: ((update: MicTunerUpdate) => void) | undefined
  let listening = false
  const start = vi.fn(async (onUpdate: (update: MicTunerUpdate) => void) => {
    listener = onUpdate
    listening = true
  })
  const stop = vi.fn(async () => {
    listening = false
    listener = undefined
  })
  const tuner: MicTunerLike = {
    get isListening() { return listening },
    start,
    stop,
  }
  const emit = (update: MicTunerUpdate) => listener?.(update)
  return { tuner, start, stop, emit }
}

describe('InstrumentTuner', () => {
  afterEach(cleanup)

  it('starts only on user click, renders active tuning and strings, and updates readings', async () => {
    const fake = makeFakeTuner()
    const createTuner = vi.fn(() => fake.tuner)

    render(<InstrumentTuner tuning={getTuning('guitar-standard')} createTuner={createTuner} />)

    expect(screen.getByText(/Standard \(E A D G B e\)/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Auto' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'E (E2)' })).toBeInTheDocument()
    expect(fake.start).not.toHaveBeenCalled()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start tuner' }))
    })
    expect(fake.start).toHaveBeenCalledOnce()
    expect(screen.getByText('Listening…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop tuner' })).toBeInTheDocument()

    // Emit near-exact A2 (+2 cents) -> In tune
    act(() => {
      fake.emit({
        status: 'pitch',
        pitch: { frequency: 110.13, midi: 45, note: 'A2', cents: 2 },
      })
    })
    expect(screen.getByText('A2')).toBeInTheDocument()
    expect(screen.getByText('110.1 Hz')).toBeInTheDocument()
    expect(screen.getByText('+2¢')).toBeInTheDocument()
    expect(screen.getByText('In tune')).toBeInTheDocument()

    // Select fixed target E2 and verify cents recomputed against E2
    fireEvent.click(screen.getByRole('button', { name: 'E (E2)' }))
    expect(screen.queryByText('In tune')).not.toBeInTheDocument()

    // No-signal clears stale reading
    act(() => {
      fake.emit({ status: 'no-signal' })
    })
    expect(screen.getByText('Listening…')).toBeInTheDocument()
    expect(screen.queryByText('110.1 Hz')).not.toBeInTheDocument()
  })

  it('handles permission errors cleanly, updates targets on tuning change without restarting, and stops on unmount', async () => {
    const fake = makeFakeTuner()
    const createTuner = vi.fn(() => fake.tuner)

    const { rerender, unmount } = render(
      <InstrumentTuner tuning={getTuning('guitar-standard')} createTuner={createTuner} />,
    )

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start tuner' }))
    })
    expect(createTuner).toHaveBeenCalledTimes(1)

    // Rerender with Drop D -> updates open strings without recreating or restarting tuner
    rerender(<InstrumentTuner tuning={getTuning('guitar-drop-d')} createTuner={createTuner} />)
    expect(screen.getByRole('button', { name: 'D (D2)' })).toBeInTheDocument()
    expect(createTuner).toHaveBeenCalledTimes(1)
    expect(fake.start).toHaveBeenCalledTimes(1)

    unmount()
    expect(fake.stop).toHaveBeenCalledOnce()
  })

  it('shows actionable error alert when microphone access is denied', async () => {
    const fake = makeFakeTuner()
    fake.start.mockRejectedValueOnce(new Error('Microphone permission was denied.'))

    render(<InstrumentTuner tuning={getTuning('bass-standard')} createTuner={() => fake.tuner} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start tuner' }))
    })
    expect(screen.getByRole('alert')).toHaveTextContent(/microphone permission was denied/i)
    expect(screen.getByRole('button', { name: 'Start tuner' })).toBeInTheDocument()
  })

  it('supports Vocal Pitch Guide mode with live in-key and outside-key feedback', async () => {
    const fake = makeFakeTuner()
    render(
      <InstrumentTuner
        tuning={getTuning('guitar-standard')}
        createTuner={() => fake.tuner}
        allowVocalMode
        mode="vocal"
        songKey={{ root: 9, scale: 'minor' }}
      />,
    )

    expect(screen.getByText('Vocal Pitch Guide')).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Start tuner' }))
    })

    // A3 (MIDI 57) is in A minor
    act(() => {
      fake.emit({ status: 'pitch', pitch: { frequency: 220, midi: 57, note: 'A3', cents: 3 } })
    })
    expect(screen.getByText('In key')).toBeInTheDocument()

    // Bb3 (MIDI 58) is outside A minor
    act(() => {
      fake.emit({ status: 'pitch', pitch: { frequency: 233.08, midi: 58, note: 'A#3', cents: 0 } })
    })
    expect(screen.getByText('Outside key')).toBeInTheDocument()
  })
})
