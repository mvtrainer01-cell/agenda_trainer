import { describe, expect, it } from 'vitest'
import { combineDateTime } from './dates'
import { BookingError } from './errors'
import {
  assertCanBook,
  assertCanCancel,
  canCancel,
  getBookingWindow,
  getClassStatus,
  isLowSeats,
  occupancyPercent,
  seatsLeft,
  splitBookings,
} from './rules'
import type { Booking, ClassSession } from './types'

const NOW = new Date(2026, 10, 26, 9, 0) // quinta, 26/11/2026 09:00

function session(overrides: Partial<ClassSession> = {}): ClassSession {
  const date = overrides.date ?? '2026-11-26'
  const time = overrides.time ?? '17:00'
  return {
    id: `${date}_${time}_func`,
    modalityId: 'func',
    date,
    time,
    startsAt: combineDateTime(date, time),
    durationMin: 50,
    capacity: 15,
    coach: 'Prof. Ana',
    room: 'Sala Funcional',
    takenSeats: 5,
    myBookingId: null,
    cancelled: false,
    cancelReason: null,
    myWaitlistPosition: null,
    ...overrides,
  }
}

function expectCode(fn: () => void, code: string) {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(BookingError)
    expect((error as BookingError).code).toBe(code)
    return
  }
  throw new Error(`esperava BookingError ${code}`)
}

describe('vagas e ocupação', () => {
  it('calcula vagas restantes sem ficar negativo', () => {
    expect(seatsLeft({ capacity: 15, takenSeats: 12 })).toBe(3)
    expect(seatsLeft({ capacity: 15, takenSeats: 20 })).toBe(0)
  })

  it('RN-12: destaque com 3 vagas ou menos', () => {
    expect(isLowSeats(3)).toBe(true)
    expect(isLowSeats(1)).toBe(true)
    expect(isLowSeats(4)).toBe(false)
    expect(isLowSeats(0)).toBe(false)
  })

  it('ocupação limitada a 100%', () => {
    expect(occupancyPercent({ capacity: 20, takenSeats: 5 })).toBe(25)
    expect(occupancyPercent({ capacity: 12, takenSeats: 14 })).toBe(100)
  })
})

describe('estado do botão', () => {
  it('reservado tem prioridade', () => {
    expect(getClassStatus(session({ myBookingId: 'b1', time: '06:00' }), NOW)).toBe('booked')
  })
  it('RN-09: aula iniciada fica Encerrada', () => {
    expect(getClassStatus(session({ time: '08:00' }), NOW)).toBe('closed')
  })
  it('RN-08: sem vagas fica Lotada', () => {
    expect(getClassStatus(session({ takenSeats: 15 }), NOW)).toBe('full')
  })
  it('com vaga e futura: Reservar', () => {
    expect(getClassStatus(session(), NOW)).toBe('available')
  })
})

describe('RN-06: janela de agendamento', () => {
  it('vai da segunda atual ao sábado da próxima semana', () => {
    expect(getBookingWindow(new Date(2026, 10, 26))).toEqual({ start: '2026-11-23', end: '2026-12-05' })
  })
})

describe('assertCanBook', () => {
  it('aceita aula futura, com vaga, dentro da janela', () => {
    expect(() => assertCanBook(session(), NOW)).not.toThrow()
  })
  it('RN-06: recusa fora da janela', () => {
    expectCode(() => assertCanBook(session({ date: '2026-12-07' }), NOW), 'OUT_OF_WINDOW')
  })
  it('RN-09: recusa aula iniciada', () => {
    expectCode(() => assertCanBook(session({ time: '07:00' }), NOW), 'CLASS_STARTED')
  })
  it('RN-07: recusa reserva duplicada', () => {
    expectCode(() => assertCanBook(session({ myBookingId: 'b1' }), NOW), 'ALREADY_BOOKED')
  })
  it('RN-08: recusa aula lotada', () => {
    expectCode(() => assertCanBook(session({ takenSeats: 15 }), NOW), 'CLASS_FULL')
  })
})

describe('RN-14: prazo de cancelamento', () => {
  it('permite com mais de 2h', () => {
    expect(canCancel(new Date(2026, 10, 26, 11, 1), NOW)).toBe(true)
  })
  it('bloqueia com exatamente 2h ou menos', () => {
    expect(canCancel(new Date(2026, 10, 26, 11, 0), NOW)).toBe(false)
    expectCode(() => assertCanCancel(new Date(2026, 10, 26, 10, 0), NOW), 'CANCEL_DEADLINE_PASSED')
  })
})

describe('Minhas aulas', () => {
  it('separa próximas e realizadas, em ordem de data e horário', () => {
    const make = (id: string, date: string, time: string): Booking => ({
      id,
      createdAt: NOW,
      session: session({ id, date, time }),
      status: 'booked',
      cancelReason: null,
    })
    const { upcoming, past } = splitBookings(
      [make('c', '2026-11-27', '07:00'), make('a', '2026-11-25', '07:00'), make('b', '2026-11-26', '17:00')],
      NOW,
    )
    expect(upcoming.map((b) => b.id)).toEqual(['b', 'c'])
    expect(past.map((b) => b.id)).toEqual(['a'])
  })
})
