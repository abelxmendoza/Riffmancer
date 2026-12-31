import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { Timeline } from './Timeline'
import { addTakes, createProject } from '../../studio/project'

const take = (id: string, name: string) => ({ id, audioId: `a-${id}`, duration: 8, name, createdAt: 0 })

function setup() {
  const base = createProject()
  const vocal = base.tracks.find((track) => track.kind === 'vocal')!
  const project = addTakes(base, vocal.id, 2, [take('t1', 'Take 1'), take('t2', 'Take 2')])
  const onClipAction = vi.fn()
  render(<Timeline project={project} buffers={new Map()} pixelsPerSecond={40} length={30} playheadRef={createRef()} songDuration={30}
    onSeek={() => undefined} onSelectTrack={() => undefined} onSelectClip={() => undefined} onArrangementEdit={() => true} onUndoArrangement={() => undefined}
    canUndoArrangement={false} onTrack={() => undefined} onRemoveTrack={() => undefined} onClipAction={onClipAction} />)
  return { onClipAction, vocal }
}

describe('Timeline right-click', () => {
  afterEach(cleanup)

  it('opens a menu with every take of the clip and picks one', () => {
    const { onClipAction, vocal } = setup()
    fireEvent.contextMenu(screen.getByRole('button', { name: /clip at 2.0 seconds, 2 takes/ }), { clientX: 100, clientY: 100 })
    const menu = screen.getByRole('menu')
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual([expect.stringContaining('Take 1'), expect.stringContaining('Take 2')])
    fireEvent.click(screen.getByRole('menuitemradio', { name: /Take 1/ }))
    expect(onClipAction).toHaveBeenCalledWith(vocal.id, expect.any(String), { type: 'useTake', takeId: 't1' })
    expect(menu).not.toBeInTheDocument()
  })

  it('opens from the keyboard and closes with Escape', () => {
    setup()
    fireEvent.keyDown(screen.getByRole('button', { name: /clip at 2.0 seconds/ }), { key: 'ContextMenu' })
    expect(screen.getByRole('menu')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('Timeline redo', () => {
  afterEach(cleanup)

  it('offers to redo a vocal clip from its start to its end', () => {
    const { onClipAction, vocal } = setup()
    fireEvent.contextMenu(screen.getByRole('button', { name: /clip at 2.0 seconds/ }), { clientX: 100, clientY: 100 })
    fireEvent.click(screen.getByRole('menuitem', { name: /Redo this clip/ }))
    expect(onClipAction).toHaveBeenCalledWith(vocal.id, expect.any(String), { type: 'redo', from: 2, to: 10 })
  })
  it('splits a clip where you right-click it', () => {
    const { onClipAction, vocal } = setup()
    fireEvent.contextMenu(screen.getByRole('button', { name: /clip at 2.0 seconds/ }), { clientX: 100, clientY: 100 })
    const items = screen.getAllByRole('menuitem')
    expect(items[0]).toHaveTextContent(/Split here/)
    fireEvent.click(items[0])
    const action = onClipAction.mock.calls[0][2]
    expect(action.type).toBe('split')
    expect(action.at).toBeGreaterThan(2)
    expect(action.at).toBeLessThan(10)
  })
})

describe('Timeline groups', () => {
  afterEach(cleanup)

  it('folds grouped stems into one row and opens it to show each one', async () => {
    const { addInstrumentalTrack } = await import('../../studio/project')
    let project = createProject()
    for (const name of ['Drums', 'Bass', 'Guitar']) project = addInstrumentalTrack(project, name, `a-${name}`, 20)
    project = { ...project, tracks: project.tracks.map((track) => (track.kind === 'instrumental' ? { ...track, group: 'Band' } : track)) }
    const onTrack = vi.fn()
    render(<Timeline project={project} buffers={new Map()} pixelsPerSecond={40} length={30} playheadRef={createRef()} songDuration={30}
      onSeek={() => undefined} onSelectTrack={() => undefined} onSelectClip={() => undefined} onArrangementEdit={() => true} onUndoArrangement={() => undefined}
      canUndoArrangement={false} onTrack={onTrack} onRemoveTrack={() => undefined} />)
    expect(screen.queryByRole('button', { name: 'Remove Drums' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mute Band' }))
    expect(onTrack).toHaveBeenCalledTimes(3)
    const toggle = screen.getByRole('button', { name: /Band/, expanded: false })
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Remove Drums' })).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })
})
