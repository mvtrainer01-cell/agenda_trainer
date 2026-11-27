import { describe, expect, it } from 'vitest'
import { firstName, initials } from './format'

describe('format', () => {
  it('iniciais do nome', () => {
    expect(initials('Mariana Souza')).toBe('MS')
    expect(initials('  ana  ')).toBe('A')
    expect(initials('João da Silva')).toBe('JS')
  })
  it('primeiro nome', () => {
    expect(firstName('Mariana Souza')).toBe('Mariana')
  })
})
