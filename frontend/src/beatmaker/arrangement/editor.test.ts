import { describe, expect, it } from 'vitest'
import { getGenre } from '../genres'
import { sessionForGenre } from '../session'
import { generatePart, generateSong } from './generator'
import {
  addSection,
  duplicateSection,
  moveSection,
  removeSection,
  sectionAtBar,
  summarizeArrangementDiff,
  totalArrangementBars,
  updateSection,
} from './editor'

describe('arrangement editor helpers', () => {
  it('resolves sectionAtBar across looping sections', () => {
    const genre = getGenre('post-punk')
    const arrangement = sessionForGenre(genre).arrangement
    const total = totalArrangementBars(arrangement)
    expect(total).toBeGreaterThanOrEqual(8)

    const bar0 = sectionAtBar(arrangement, 0)
    expect(bar0?.sectionIndex).toBe(0)
    expect(bar0?.barInSection).toBe(0)

    const looped = sectionAtBar(arrangement, total)
    expect(looped?.sectionIndex).toBe(0)
    expect(looped?.barInSection).toBe(0)
  })

  it('reorders, duplicates, updates, adds, and removes sections while re-scoring compatibility', () => {
    const genre = getGenre('post-punk')
    const base = sessionForGenre(genre).arrangement
    const initialCount = base.sections.length

    const moved = moveSection(genre, base, 0, 1)
    expect(moved.sections[1].kind).toBe(base.sections[0].kind)
    expect(moved.compatibility.score).toBeGreaterThan(0)

    const duplicated = duplicateSection(genre, moved, 1)
    expect(duplicated.sections).toHaveLength(initialCount + 1)

    const updated = updateSection(genre, duplicated, 1, { bars: 8, breakdown: true })
    expect(updated.sections[1].bars).toBe(8)
    expect(updated.sections[1].breakdown).toBe(true)

    const added = addSection(genre, updated, 'bridge')
    expect(added.sections.at(-1)?.kind).toBe('bridge')

    const removed = removeSection(genre, added, added.sections.length - 1)
    expect(removed.sections).toHaveLength(updated.sections.length)

    // Never removes the final remaining section
    let single = removed
    while (single.sections.length > 1) single = removeSection(genre, single, 0)
    expect(removeSection(genre, single, 0).sections).toHaveLength(1)
  })

  it('summarizes differences between active and previewed arrangements', () => {
    const genre = getGenre('post-punk')
    const base = sessionForGenre(genre).arrangement

    const bassVar = generatePart(genre, base, 'bass', 1)
    expect(bassVar.ok).toBe(true)
    if (bassVar.ok) {
      const summary = summarizeArrangementDiff(base, bassVar.arrangement)
      expect(summary.some((line) => line.startsWith('Updated bass in'))).toBe(true)
    }

    const songVar = generateSong(genre, 2)
    expect(songVar.ok).toBe(true)
    if (songVar.ok) {
      const summary = summarizeArrangementDiff(base, songVar.arrangement)
      expect(summary.length).toBeGreaterThan(0)
    }
  })
})
