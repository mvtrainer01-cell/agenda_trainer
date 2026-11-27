import { describe, expect, it } from 'vitest'
import { formatPhone, isSameIdentity, normalizeName, normalizePhone, validateIdentity } from './identity'

describe('identificação do aluno (sem login)', () => {
  it('normaliza nome e celular', () => {
    expect(normalizeName('  Matheus   Leander ')).toBe('Matheus Leander')
    expect(normalizePhone('(11) 98765-4321')).toBe('11987654321')
    expect(normalizePhone('+55 11 98765-4321')).toBe('11987654321')
  })

  it('formata o celular para exibição', () => {
    expect(formatPhone('11987654321')).toBe('(11) 98765-4321')
    expect(formatPhone('1133334444')).toBe('(11) 3333-4444')
    expect(formatPhone('123')).toBe('123')
  })

  it('aceita nome e celular válidos e devolve normalizados', () => {
    expect(validateIdentity({ fullName: ' Matheus Leander ', phone: '(11) 98765-4321' })).toEqual({
      ok: true,
      value: { fullName: 'Matheus Leander', phone: '11987654321' },
    })
  })

  it('recusa nome curto e celular sem DDD', () => {
    const result = validateIdentity({ fullName: 'Ma', phone: '98765-4321' })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.errors.fullName).toBeDefined()
      expect(result.errors.phone).toBeDefined()
    }
  })

  it('recusa campos vazios e DDD começando com zero', () => {
    const empty = validateIdentity({ fullName: '', phone: '' })
    expect(empty.ok).toBe(false)
    expect(validateIdentity({ fullName: 'Ana Lima', phone: '01987654321' }).ok).toBe(false)
  })

  it('compara identidades', () => {
    const a = { fullName: 'Ana Lima', phone: '11987654321' }
    expect(isSameIdentity(a, { ...a })).toBe(true)
    expect(isSameIdentity(a, { ...a, phone: '11900000000' })).toBe(false)
  })
})
