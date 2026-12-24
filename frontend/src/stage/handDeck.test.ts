import { describe, expect, it } from 'vitest'
import { DECK_STEPS, deckMoment, RECORD, turnStart } from './handDeck'

describe('the hand on the deck', () => {
  it('presses every job in order, then waits', () => {
    const pressed: number[] = []
    for (let time = 0; time < turnStart(RECORD); time += 0.05) {
      const now = deckMoment(time)
      if (now.phase === 'press' && pressed.at(-1) !== now.button) pressed.push(now.button)
    }
    expect(pressed).toEqual(DECK_STEPS.map((_, index) => index))
    expect(deckMoment(turnStart(RECORD) + 0.1)).toMatchObject({ button: RECORD, phase: 'wait' })
  })
  it('never presses Record, however long it runs', () => {
    for (let time = 0; time < 120; time += 0.07) {
      const now = deckMoment(time)
      if (now.button === RECORD) expect(now.phase).toBe('wait')
      expect(now.at).toBeGreaterThanOrEqual(0)
      expect(now.at).toBeLessThanOrEqual(1)
    }
  })
  it('starts a button’s turn where a click sends it', () => {
    for (let button = 0; button < RECORD; button++) expect(deckMoment(turnStart(button) + 0.01)).toMatchObject({ button, phase: 'travel' })
  })
})
