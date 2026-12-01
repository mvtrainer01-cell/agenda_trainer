import { describe, expect, it } from 'vitest'
import { firstName, initials, joinMeta } from './format'

describe('format', () => {
  it('iniciais do nome', () => {
    expect(initials('Mariana Souza')).toBe('MS')
    expect(initials('  ana  ')).toBe('A')
    expect(initials('João da Silva')).toBe('JS')
  })
  it('junta só as partes preenchidas', () => {
    expect(joinMeta('Prof. X', 'Sala 1')).toBe('Prof. X · Sala 1')
    expect(joinMeta('', 'Sala 1')).toBe('Sala 1')
    expect(joinMeta('  ', null, undefined)).toBe('')
  })
  it('primeiro nome', () => {
    expect(firstName('Mariana Souza')).toBe('Mariana')
  })
})
