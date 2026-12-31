import { describe, expect, it } from 'vitest'
import { parseBuildInfo, prepareForUpdate, registerUpdateGuard, updateAvailable, updateLocation } from './appUpdates'

const info = { buildId: 'build-b', revision: 'abc123', builtAt: '2026-12-30T00:00:00.000Z' }

describe('app updates', () => {
  it('validates metadata and compares the running build', () => {
    expect(parseBuildInfo(info)).toEqual(info)
    expect(parseBuildInfo({ ...info, builtAt: 'invalid' })).toBeUndefined()
    expect(parseBuildInfo({ ...info, buildId: '' })).toBeUndefined()
    expect(parseBuildInfo(null)).toBeUndefined()
    expect(updateAvailable('build-a', info)).toBe(true)
    expect(updateAvailable('build-b', info)).toBe(false)
    expect(updateAvailable('', info)).toBe(false)
  })
  it('preserves the route and query when refreshing', () => {
    const url = new URL(updateLocation('https://riffmancer.example/?mode=solo#/studio', info.buildId))
    expect(url.hash).toBe('#/studio')
    expect(url.searchParams.get('mode')).toBe('solo')
    expect(url.searchParams.get('riffmancer-update')).toBe('build-b')
  })
  it('waits for registered saves and blocks on a failed save', async () => {
    const order: string[] = []
    const removeA = registerUpdateGuard(async () => { await Promise.resolve(); order.push('saved') })
    const removeB = registerUpdateGuard(() => { throw new Error('Recording in progress') })
    try {
      await expect(prepareForUpdate()).rejects.toThrow('Recording in progress')
      expect(order).toEqual(['saved'])
    } finally { removeA(); removeB() }
    await expect(prepareForUpdate()).resolves.toBeUndefined()
  })
})
