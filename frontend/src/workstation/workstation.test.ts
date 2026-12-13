import { describe, expect, it } from 'vitest'
import { arpNoteAt, arpStepSeconds, clampArp, DEFAULT_ARP, expandArpNotes } from './arp'
import { isControlError, parseControlCommand } from './commands'
import { getWorkstationPreset, presetsInCategory, stepPreset, WORKSTATION_CATEGORIES, WORKSTATION_PRESETS } from './presets'

describe('workstation presets', () => {
  it('covers every category with unique ids', () => {
    expect(new Set(WORKSTATION_PRESETS.map((preset) => preset.id)).size).toBe(WORKSTATION_PRESETS.length)
    for (const category of WORKSTATION_CATEGORIES) {
      expect(presetsInCategory(category).length, category).toBeGreaterThanOrEqual(2)
    }
  })

  it('browses prev/next with wraparound', () => {
    const first = WORKSTATION_PRESETS[0]
    expect(stepPreset(first.id, -1).id).toBe(WORKSTATION_PRESETS[WORKSTATION_PRESETS.length - 1].id)
    expect(stepPreset(first.id, 1).id).toBe(WORKSTATION_PRESETS[1].id)
    expect(getWorkstationPreset('nope').id).toBe(first.id)
  })
})

describe('arpeggiator', () => {
  const held = [60, 64, 67]
  it('expands octaves and deduplicates', () => {
    expect(expandArpNotes([60, 72], 1)).toEqual([60, 72, 84])
    expect(expandArpNotes([], 2)).toEqual([])
  })

  it('walks up, down, and up-down', () => {
    const base = { ...DEFAULT_ARP, on: true, octaves: 0 }
    expect([0, 1, 2, 3].map((step) => arpNoteAt(held, base, step))).toEqual([60, 64, 67, 60])
    expect([0, 1, 2, 3].map((step) => arpNoteAt(held, { ...base, pattern: 'down' }, step))).toEqual([67, 64, 60, 67])
    expect([0, 1, 2, 3, 4].map((step) => arpNoteAt(held, { ...base, pattern: 'up-down' }, step))).toEqual([60, 64, 67, 64, 60])
  })

  it('random is deterministic and in-range; empty held is silent', () => {
    const settings = { ...DEFAULT_ARP, on: true, pattern: 'random' as const, octaves: 1 }
    const first = [0, 1, 2, 3, 4, 5].map((step) => arpNoteAt(held, settings, step))
    const again = [0, 1, 2, 3, 4, 5].map((step) => arpNoteAt(held, settings, step))
    expect(first).toEqual(again)
    for (const note of first) expect(expandArpNotes(held, 1)).toContain(note)
    expect(arpNoteAt([], settings, 0)).toBeUndefined()
  })

  it('step seconds follow tempo and division; settings clamp', () => {
    expect(arpStepSeconds(120, '16n')).toBeCloseTo(0.125)
    expect(arpStepSeconds(60, '4n')).toBeCloseTo(1)
    expect(clampArp({ ...DEFAULT_ARP, octaves: 9, gate: 5 }).octaves).toBe(3)
    expect(clampArp({ ...DEFAULT_ARP, gate: 5 }).gate).toBe(1)
  })
})

describe('control command parsing', () => {
  it('accepts the documented vocabulary with clamps', () => {
    expect(parseControlCommand({ command: 'genre', genre: 'phonk' })).toEqual({ command: 'genre', genre: 'phonk' })
    expect(parseControlCommand({ command: 'tempo', bpm: 999 })).toEqual({ command: 'tempo', bpm: 240 })
    expect(parseControlCommand({ command: 'arp', on: true, pattern: 'up-down', division: '8n.', octaves: 2 }))
      .toEqual({ command: 'arp', on: true, pattern: 'up-down', division: '8n.', octaves: 2 })
    expect(parseControlCommand({ command: 'note', midi: 60 })).toMatchObject({ command: 'note', midi: 60 })
    expect(parseControlCommand({ command: 'setlist-next' })).toEqual({ command: 'setlist-next' })
  })

  it('rejects malformed commands with actionable errors', () => {
    for (const bad of [null, {}, { command: 'explode' }, { command: 'tempo' }, { command: 'arp', pattern: 'sideways' }]) {
      const result = parseControlCommand(bad)
      expect(isControlError(result)).toBe(true)
    }
  })
})
