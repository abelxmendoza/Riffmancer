import { describe, expect, it } from 'vitest'
import { LIVE_UPLOAD } from './FretChat'

describe('asking Fret to play along to your own song', () => {
  it('catches uploads to play over, not other uploads', () => {
    for (const ask of ['upload my live recording so i can play bass over it', 'import a song and mute the guitar so i can play it', 'mute the drums on my song', 'use this video of our gig so i can jam with it']) expect(LIVE_UPLOAD.test(ask)).toBe(true)
    for (const ask of ['upload a recording', 'make a song like this one', 'add a verse to my song']) expect(LIVE_UPLOAD.test(ask)).toBe(false)
  })
})
