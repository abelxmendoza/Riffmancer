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
  const props = { onRecordFrom: vi.fn(), onRedoLine: vi.fn(), onPreviewTake: vi.fn(), onChooseTake: vi.fn(), onAllTakes: vi.fn(), onClose: vi.fn() }
  render(<TakeSpot spot={{ at: 6, x: 200, y: 600 }} voice={voice} lines={[{ text: 'first line', section: 'Verse 1' }, { text: 'second line', section: 'Verse 1' }]}
    windows={[{ start: 1.5, end: 5.25, from: 2, to: 5 }, { start: 5.25, end: 10, from: 5.5, to: 9 }]} part={{ name: 'Verse 1', time: 2, index: 1 }} busy={false} {...props} />)
  return props
}

describe('TakeSpot', () => {
  afterEach(cleanup)

  it('records from the clicked spot or the start of its part', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: /Record from here/ }))
    expect(props.onRecordFrom).toHaveBeenCalledWith(6)
    fireEvent.click(screen.getByRole('button', { name: /Record from the start of Verse 1/ }))
    expect(props.onRecordFrom).toHaveBeenLastCalledWith(2)
  })

  it('redoes the line at the spot and lists its takes', () => {
    const props = setup()
    fireEvent.click(screen.getByRole('button', { name: /Redo just “second line”/ }))
    expect(props.onRedoLine).toHaveBeenCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Use take 1' }))
    expect(props.onChooseTake).toHaveBeenCalledWith(1, 't1')
    fireEvent.click(screen.getByRole('button', { name: /All takes for Verse 1/ }))
    expect(props.onAllTakes).toHaveBeenCalledWith(1)
  })
})
