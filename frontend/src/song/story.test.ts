import { describe, expect, it } from 'vitest'
import { generateSong } from './generate'
import { keepLyrics } from './songLyrics'
import { sectionJob, storyIsSet, storyLine } from './story'

const song = () => {
  const made = generateSong('post-punk', { seed: 3 })
  return { ...made, story: { speaker: 'a night-shift nurse', listener: 'her brother', turn: 'she stops covering for him' } }
}

describe('story map', () => {
  it('gives every sung section a job that uses the story', () => {
    const s = song()
    const verse = s.sections.findIndex((section) => section.kind === 'verse')
    const chorus = s.sections.findIndex((section) => section.kind === 'chorus')
    expect(sectionJob(s, verse)).toContain('a night-shift nurse')
    expect(sectionJob(s, chorus)).toContain('her brother')
    const lastChorus = s.sections.map((section) => section.kind).lastIndexOf('chorus')
    if (lastChorus !== chorus) expect(sectionJob(s, lastChorus)).toContain('she stops covering for him')
  })

  it('stays quiet until a story is set', () => {
    const s = { ...song(), story: undefined }
    expect(sectionJob(s, 0)).toBeUndefined()
    expect(storyIsSet({ speaker: ' ', listener: '', turn: '' })).toBe(false)
    expect(storyLine(song().story)).toMatch(/Speaker: a night-shift nurse · To: her brother · By the end/)
  })

  it('survives rebuilding the song', () => {
    const before = song()
    const after = { ...before, story: undefined, title: 'Next one' }
    expect(keepLyrics(before, after).story?.speaker).toBe('a night-shift nurse')
  })
})
