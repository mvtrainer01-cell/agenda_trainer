import { describe, expect, it } from 'vitest'
import {
  adminWeekRange,
  avatarColor,
  formatBookedAgo,
  freeSeats,
  getClassProgress,
  sortRoster,
  validateWalkIn,
  type RosterEntry,
} from './admin'

const NOW = new Date(2026, 10, 26, 9, 0) // quinta 26/11/2026 09:00
const at = (h: number, m = 0, day = 26) => new Date(2026, 10, day, h, m)

const entry = (over: Partial<RosterEntry>): RosterEntry => ({
  id: 'x',
  kind: 'booking',
  fullName: 'Fulano',
  phone: null,
  planName: null,
  createdAt: NOW,
  walkInType: null,
  present: false,
  ...over,
})

describe('painel do admin', () => {
  it('situação da aula: encerrada, em andamento (30 min antes) e agendada', () => {
    expect(getClassProgress({ startsAt: at(7), durationMin: 50 }, NOW)).toBe('done')
    expect(getClassProgress({ startsAt: at(8, 30), durationMin: 60 }, NOW)).toBe('open') // 30 min antes
    expect(getClassProgress({ startsAt: at(8, 20), durationMin: 60 }, NOW)).toBe('open') // em curso
    expect(getClassProgress({ startsAt: at(9, 31), durationMin: 60 }, NOW)).toBe('next')
  })

  it('semana exibida: segunda a sábado, com deslocamento', () => {
    expect(adminWeekRange(NOW, 0)).toEqual({ start: '2026-11-23', end: '2026-11-28' })
    expect(adminWeekRange(NOW, -1)).toEqual({ start: '2026-11-16', end: '2026-11-21' })
    expect(adminWeekRange(NOW, 1)).toEqual({ start: '2026-11-30', end: '2026-12-05' })
  })

  it('RN-21: vagas livres ou acima da capacidade', () => {
    expect(freeSeats(12, 10)).toBe(2)
    expect(freeSeats(12, 14)).toBe(-2)
  })

  it('RN-18: momento da reserva em texto', () => {
    expect(formatBookedAgo(at(8, 5), NOW)).toBe('hoje às 08:05')
    expect(formatBookedAgo(at(19, 2, 25), NOW)).toBe('ontem às 19:02')
    expect(formatBookedAgo(at(10, 0, 22), NOW)).toBe('há 4 dias')
  })

  it('ordem da chamada: avulsos recentes no topo, depois reservas por nome', () => {
    const sorted = sortRoster([
      entry({ id: 'b2', fullName: 'Zé Lima' }),
      entry({ id: 'w1', kind: 'walk_in', createdAt: at(8) }),
      entry({ id: 'b1', fullName: 'Ana Souza' }),
      entry({ id: 'w2', kind: 'walk_in', createdAt: at(8, 30) }),
    ])
    expect(sorted.map((e) => e.id)).toEqual(['w2', 'w1', 'b1', 'b2'])
  })

  it('cor do avatar é estável e avulso é preto', () => {
    expect(avatarColor({ fullName: 'Ana Souza', kind: 'booking' })).toBe(avatarColor({ fullName: 'Ana Souza', kind: 'booking' }))
    expect(avatarColor({ fullName: 'Ana Souza', kind: 'walk_in' })).toBe('#0a0a0a')
  })

  it('RN-20: avulso exige nome; telefone é opcional mas validado', () => {
    const base = { fullName: '  Carlos  Henrique ', phone: '', type: 'avulso' as const, present: true }
    expect(validateWalkIn(base)).toEqual({ ok: true, value: { ...base, fullName: 'Carlos Henrique', phone: '' } })
    expect(validateWalkIn({ ...base, fullName: 'Ca' })).toEqual({ ok: false, error: 'fullName' })
    expect(validateWalkIn({ ...base, phone: '123' })).toEqual({ ok: false, error: 'phone' })
    expect(validateWalkIn({ ...base, phone: '(31) 99999-9999' })).toMatchObject({ ok: true, value: { phone: '31999999999' } })
  })
})
