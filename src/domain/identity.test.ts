import { describe, expect, it } from 'vitest'
import { formatPhone, isSameIdentity, maskPhone, normalizeName, normalizePhone, validateIdentity } from './identity'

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
      value: { fullName: 'Matheus Leander', phone: '11987654321', studentType: null },
    })
  })

  it('primeiro acesso com celular novo: exige "Aula experimental" ou "Já sou aluno"', () => {
    const base = { fullName: 'Ana Lima', phone: '11987654321' }
    const missing = validateIdentity(base, { requireType: true })
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.errors.studentType).toBe('Marque uma opção.')
    expect(validateIdentity({ ...base, studentType: 'experimental' }, { requireType: true })).toEqual({
      ok: true,
      value: { ...base, studentType: 'experimental' },
    })
    // Sem as opções na tela, o valor é ignorado.
    expect(validateIdentity({ ...base, studentType: 'aluno' })).toMatchObject({ ok: true, value: { studentType: null } })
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

  it('máscara do celular: formata enquanto digita e para em 11 números', () => {
    expect(maskPhone('')).toBe('')
    expect(maskPhone('1')).toBe('(1')
    expect(maskPhone('11')).toBe('(11')
    expect(maskPhone('119')).toBe('(11) 9')
    expect(maskPhone('119876')).toBe('(11) 9876')
    expect(maskPhone('1198765')).toBe('(11) 9876-5')
    expect(maskPhone('1134567890')).toBe('(11) 3456-7890')
    expect(maskPhone('11987654321')).toBe('(11) 98765-4321')
    expect(maskPhone('119876543210000')).toBe('(11) 98765-4321')
    expect(maskPhone('abc(11) 98765-4321xyz')).toBe('(11) 98765-4321')
    expect(maskPhone('+55 11 98765-4321')).toBe('(11) 98765-4321')
    // Apagar o último número não deixa traço sobrando.
    expect(maskPhone('(11) 9876-')).toBe('(11) 9876')
  })

  it('compara identidades', () => {
    const a = { fullName: 'Ana Lima', phone: '11987654321' }
    expect(isSameIdentity(a, { ...a })).toBe(true)
    expect(isSameIdentity(a, { ...a, phone: '11900000000' })).toBe(false)
  })
})
