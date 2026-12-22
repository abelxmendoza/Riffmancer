import { describe, expect, it } from 'vitest'
import { isSpanishLine, spanishLineSyllables, spanishRhyme, spanishStressIndex, spanishSyllables } from './spanish'

describe('Spanish lyrics', () => {
  it('counts syllables with diphthongs and hiatus', () => {
    expect(spanishSyllables('corazón')).toBe(3)
    expect(spanishSyllables('canción')).toBe(2)
    expect(spanishSyllables('quiero')).toBe(2)
    expect(spanishSyllables('guitarra')).toBe(3)
    expect(spanishSyllables('día')).toBe(2)
    expect(spanishSyllables('país')).toBe(2)
    expect(spanishSyllables('ciudad')).toBe(2)
    expect(spanishSyllables('aire')).toBe(2)
    expect(spanishSyllables('muy')).toBe(1)
  })

  it('finds the stressed syllable', () => {
    expect(spanishStressIndex('corazón')).toBe(2)
    expect(spanishStressIndex('noche')).toBe(0)
    expect(spanishStressIndex('bailar')).toBe(1)
    expect(spanishStressIndex('música')).toBe(0)
  })

  it('runs vowels together across words (sinalefa)', () => {
    expect(spanishLineSyllables('mi vida es tuya')).toBe(5)
    expect(spanishLineSyllables('te quiero a ti')).toBe(4)
  })

  it('tells consonante from asonante', () => {
    expect(spanishRhyme('corazón', 'canción')).toBe('consonante')
    expect(spanishRhyme('amor', 'dolor')).toBe('consonante')
    expect(spanishRhyme('noche', 'torre')).toBe('asonante')
    expect(spanishRhyme('puerta', 'fuera')).toBe('asonante')
    expect(spanishRhyme('luna', 'fuego')).toBeUndefined()
  })

  it('spots Spanish lines', () => {
    expect(isSpanishLine('dime que me quieres')).toBe(true)
    expect(isSpanishLine('bailando en la calle')).toBe(true)
    expect(isSpanishLine('the streetlights hum a broken tune')).toBe(false)
    expect(isSpanishLine('no me')).toBe(false)
  })
})
