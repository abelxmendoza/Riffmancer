import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { TakeSpot } from './TakeSpot'
import { addTakes, createProject } from '../../studio/project'

const take = (id: string, name: string) => ({ id, audioId: `a-${id}`, duration: 20, name, createdAt: 0 })

function setup() {
  const base = createProject()
  const vocal = base.tracks.find((track) => track.kind === 'vocal')!
  let project = addTakes(base, vocal.id, 0, [take('t1', 'Take 1')])
  project = addTakes(project, vocal.id, 0, [take('t2', 'Take 2')])
  const voice = project.tracks.find((track) => track.id === vocal.id)!
  const props = { onRecord: vi.fn(), onRedoLine: vi.fn(), onPlayLine: vi.fn(), onPreviewTake: vi.fn(), onChooseTake: vi.fn(), onAllTakes: vi.fn(), onClose: vi.fn() }
  render(<TakeSpot spot={{ at: 6, x: 200, y: 600 }} voice={voice} lines={[{ text: 'first line', section: 'Verse 1' }, { text: 'second line', section: 'Verse 1' }]}
    windows={[{ start: 1.5, end: 5.25, from: 2, to: 5 }, { start: 5.25, end: 10, from: 5.5, to: 9 }]} part={{ name: 'Verse 1', time: 2, end: 10, index: 1 }} busy={false} {...props} />)
  return props
}

describe('TakeSpot', () => {
  afterEach(cleanup)

  it('punches in at the spot and out at the end of its part, so what follows stays', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: /More options/ }))
    fireEvent.click(screen.getByRole('button', { name: /Redo from here to the end of Verse 1/ }))
    expect(props.onRecord).toHaveBeenCalledWith(6, 10)
    fireEvent.click(screen.getByRole('button', { name: /Redo all of Verse 1/ }))
    expect(props.onRecord).toHaveBeenLastCalledWith(2, 10)
    fireEvent.click(screen.getByRole('button', { name: /Keep recording from here/ }))
    expect(props.onRecord).toHaveBeenLastCalledWith(6)
  })

  it('redoes the line at the spot and lists its takes', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Use take 1' }))
    expect(props.onChooseTake).toHaveBeenCalledWith(1, 't1')
    // Tapping a take keeps the card open, so you can compare takes.
    expect(props.onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /More options/ }))
    fireEvent.click(screen.getByRole('button', { name: /All takes for Verse 1/ }))
    expect(props.onAllTakes).toHaveBeenCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: /Sing it again/ }))
    expect(props.onRedoLine).toHaveBeenCalledWith(1)
  })

  it('plays the line and keeps the card open', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: /Hear it/ }))
    expect(props.onPlayLine).toHaveBeenCalledWith(1)
    expect(props.onClose).not.toHaveBeenCalled()
  })
})
