import { expect, it } from 'vitest'
import { cutWindow, joinRows, WINDOW, windowCount } from './windows'

it('cuts a song into overlapping windows and joins them back at the right times', () => {
  // Every sample carries its own time, so a frame made from it says where it came from.
  const length = 22050 * 7 + 123
  const song = Float32Array.from({ length }, (_, i) => i + 1)
  const pieces = Array.from({ length: windowCount(length) }, (_, index) => {
    const cut = cutWindow(song, index)
    expect(cut.length).toBe(WINDOW)
    return Float32Array.from({ length: 172 }, (_, frame) => cut[frame * 256])
  })
  const rows = joinRows(pieces, 1, length)
  expect(rows.length).toBe(Math.floor((length * 86) / 22050))
  // A window gives 142 frames but moves on by 141.3, which basic-pitch corrects when it turns frames into seconds.
  rows.forEach(([value], frame) => { if (value) expect(value - 1).toBe(frame * 256 - Math.floor(frame / 142) * (142 * 256 - (WINDOW - 30 * 256))) })
})

it('starts with silence and ends with it', () => {
  const cut = cutWindow(new Float32Array(1000).fill(1), 0)
  expect([cut[3839], cut[3840], cut[4839], cut[4840]]).toEqual([0, 1, 1, 0])
})
