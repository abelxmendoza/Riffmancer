import { describe, expect, it } from 'vitest'
import { guessRecording } from './recordings'

// Numbers measured on the app's test recordings (a mixed metal song, a pop song, a hum, a guitar riff, a bass line).
const heavySong = { seconds: 20, busyness: 7.1, lowEnd: 0.22, brightness: 471 }
const popSong = { seconds: 20, busyness: 8, lowEnd: 0.16, brightness: 852 }
const hum = { seconds: 40, busyness: 7.5, lowEnd: 0, brightness: 180 }
const lowRiff = { seconds: 9, busyness: 3.1, lowEnd: 0.85, brightness: 135 }
const bass = { seconds: 28, busyness: 4.6, lowEnd: 0.88, brightness: 98 }
const beat = { seconds: 60, busyness: 2.9, lowEnd: 0.38, brightness: 201 }

describe('guessing what a recording is', () => {
  it('reads full songs, a hum, riffs and a beat', () => {
    expect(guessRecording(heavySong, 'create').purposes[0]).toBe('like')
    expect(guessRecording(popSong, 'create').purposes[0]).toBe('like')
    expect(guessRecording(hum, 'create').what).toBe('a voice, a hum or a beatbox')
    expect(guessRecording(lowRiff, 'create').purposes[0]).toBe('tabs')
    expect(guessRecording(bass, 'create').what).toBe('a bass line or a low riff')
    expect(guessRecording(beat, 'create').what).toBe('a riff or a beat')
    expect(guessRecording({ ...heavySong, seconds: 2 }, 'create').purposes[0]).toBe('sound')
  })
  it('knows a take on a playing page is you playing', () => {
    expect(guessRecording(heavySong, 'riff').purposes[0]).toBe('tabs')
  })
})
