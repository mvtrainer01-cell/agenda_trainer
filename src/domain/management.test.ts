import { describe, expect, it } from 'vitest'
import { combineDateTime } from './dates'
import { attendanceRate, auditLabel, clampSetting, formatHours, isValidEmail, occupancy, toCsv, weekdayLabel, type ExportRow } from './management'
import { DEFAULT_SETTINGS } from './policy'
import { canCancel, getBookingWindow, getClassStatus } from './rules'
import type { ClassSession } from './types'

const row = (overrides: Partial<ExportRow> = {}): ExportRow => ({
  classDate: '2026-12-02',
  startTime: '07:00',
  modality: 'Funcional',
  location: 'MV Trainer',
  coach: '',
  student: 'Mariana Souza',
  phone: '11987654321',
  status: 'booked',
  attended: true,
  bookedAt: '2026-12-01T10:00:00Z',
  cancelledAt: null,
  cancelledBy: null,
  ...overrides,
})

describe('gestão: regras puras', () => {
  it('valida e-mail', () => {
    expect(isValidEmail(' prof@academia.com ')).toBe(true)
    expect(isValidEmail('prof@academia')).toBe(false)
    expect(isValidEmail('sem arroba.com')).toBe(false)
  })

  it('limita as regras às faixas do banco', () => {
    expect(clampSetting('cancelDeadlineHours', 99)).toBe(48)
    expect(clampSetting('bookingWindowWeeks', 0)).toBe(1)
    expect(clampSetting('penaltyAbsences', 2.6)).toBe(3)
    expect(clampSetting('cancelDeadlineHours', 1.4)).toBe(1.5)
    expect(clampSetting('bookingCutoffMinutes', 12)).toBe(10)
  })

  it('prazo em horas como texto', () => {
    expect(formatHours(0.5)).toBe('30 min')
    expect(formatHours(1)).toBe('1h')
    expect(formatHours(1.5)).toBe('1h30')
    expect(formatHours(24)).toBe('24h')
  })

  it('presença e ocupação', () => {
    expect(attendanceRate(9, 1)).toBe(90)
    expect(attendanceRate(0, 0)).toBeNull()
    expect(occupancy(12, 20)).toBe(60)
    expect(occupancy(25, 20)).toBe(100) // avulsos acima da capacidade
    expect(occupancy(3, 0)).toBe(0)
  })

  it('rótulos de dia e de ações do histórico', () => {
    expect(weekdayLabel(1)).toBe('Segunda')
    expect(weekdayLabel(6, 'short')).toBe('Sáb')
    expect(auditLabel('day.close')).toBe('Fechou a academia num dia')
    expect(auditLabel('acao.desconhecida')).toBe('acao.desconhecida')
  })

  it('planilha CSV com ; e aspas quando preciso', () => {
    const csv = toCsv([row(), row({ student: 'Ana; "Bia"', status: 'cancelled', cancelledBy: 'admin', attended: false }), row({ attended: null })])
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('Data;Horário;Modalidade;Local;Professor;Aluno;Celular;Situação;Presença;Reservou em;Cancelou em;Cancelado por')
    expect(lines[1]).toContain(';Reservada;Presente;')
    expect(lines[2]).toContain('"Ana; ""Bia"""')
    expect(lines[2]).toContain(';Cancelada;;')
    expect(lines[2]?.endsWith(';Academia')).toBe(true)
    expect(lines[3]).toContain(';Sem chamada;')
  })
})

describe('regras configuráveis no app do aluno', () => {
  const NOW = new Date(2026, 11, 1, 9, 0) // terça, 01/12/2026 09:00
  const session = (overrides: Partial<ClassSession> = {}): ClassSession => ({
    id: 's1',
    modalityId: 'func',
    date: '2026-12-01',
    time: '10:00',
    startsAt: combineDateTime('2026-12-01', '10:00'),
    durationMin: 50,
    capacity: 10,
    coach: '',
    room: 'MV Trainer',
    takenSeats: 10,
    myBookingId: null,
    cancelled: false,
    cancelReason: null,
    myWaitlistPosition: null,
    ...overrides,
  })

  it('aula cancelada e fila de espera', () => {
    expect(getClassStatus(session({ cancelled: true }), NOW)).toBe('cancelled')
    expect(getClassStatus(session({ myWaitlistPosition: 2 }), NOW)).toBe('waiting')
    expect(getClassStatus(session(), NOW)).toBe('full')
    expect(getClassStatus(session({ myBookingId: 'b1', cancelled: true }), NOW)).toBe('booked')
  })

  it('reservas fecham X minutos antes do início', () => {
    const open = session({ takenSeats: 0 })
    expect(getClassStatus(open, NOW, { bookingCutoffMinutes: 30 })).toBe('available')
    expect(getClassStatus(open, NOW, { bookingCutoffMinutes: 60 })).toBe('closed')
  })

  it('prazo de cancelamento configurável', () => {
    const startsAt = combineDateTime('2026-12-01', '10:00') // 1h depois de NOW
    expect(canCancel(startsAt, NOW)).toBe(false) // padrão: 2h
    expect(canCancel(startsAt, NOW, { cancelDeadlineHours: 0 })).toBe(true)
  })

  it('janela de semanas configurável', () => {
    expect(getBookingWindow(NOW).end).toBe('2026-12-12') // padrão: esta + próxima
    expect(getBookingWindow(NOW, { ...DEFAULT_SETTINGS, bookingWindowWeeks: 3 }).end).toBe('2026-12-19')
  })
})
