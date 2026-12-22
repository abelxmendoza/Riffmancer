import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { findHooks, withHookFirst } from './hookFinder'
import { parseDict } from './words'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))

describe('hook finder', () => {
  const sections = [
    { name: 'Verse 1', lyrics: 'the streetlights hum a broken tune\nI count the cracks beneath the moon\nyour coat still hangs behind the door' },
    { name: 'Verse 2', lyrics: 'I am all alone tonight\nyour coat still hangs behind the door\nand I just want to feel alive' },
  ]

  it('picks repeated, concrete phrases first', () => {
    const hooks = findHooks(sections, dict)
    expect(hooks.length).toBeGreaterThan(0)
    expect(hooks[0].phrase.toLowerCase()).toContain('door')
    expect(hooks[0].why.join(' ')).toMatch(/shows up 2 times/)
  })

  it('skips clichés and filler', () => {
    const phrases = findHooks(sections, dict, 10).map((hook) => hook.phrase.toLowerCase())
    expect(phrases.some((phrase) => phrase.includes('all alone'))).toBe(false)
    expect(phrases.some((phrase) => phrase.includes('feel alive'))).toBe(false)
    expect(phrases).not.toContain('and i')
  })

  it('does not offer a phrase and a piece of it', () => {
    const phrases = findHooks(sections, dict, 10).map((hook) => hook.phrase.toLowerCase())
    for (const phrase of phrases) expect(phrases.filter((other) => other !== phrase && other.includes(phrase))).toEqual([])
  })

  it('puts the hook at the top of the chorus once', () => {
    expect(withHookFirst('', 'behind the door')).toBe('Behind the door')
    expect(withHookFirst('line one', 'behind the door')).toBe('Behind the door\nline one')
    expect(withHookFirst('Behind the door\nline one', 'behind the door')).toBe('Behind the door\nline one')
  })
})
