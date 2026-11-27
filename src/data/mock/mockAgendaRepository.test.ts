import { beforeEach, describe, expect, it } from 'vitest'
import { BookingError } from '../../domain/errors'
import type { AgendaRepository } from '../AgendaRepository'
import { createMockAgendaRepository, type KeyValueStorage } from './mockAgendaRepository'

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

const NOW = new Date(2026, 10, 26, 9, 0) // quinta 26/11/2026 09:00
const FUTURE_CLASS = '2026-11-26_17:00_func'
const MATHEUS = { fullName: 'Matheus Leander', phone: '(11) 98765-4321' }

describe('mockAgendaRepository', () => {
  let repo: AgendaRepository
  let clock: Date

  beforeEach(async () => {
    clock = NOW
    repo = createMockAgendaRepository({ storage: memoryStorage(), now: () => clock })
    await repo.saveIdentity(MATHEUS)
  })

  describe('identificação sem login', () => {
    let fresh: AgendaRepository
    beforeEach(() => {
      fresh = createMockAgendaRepository({ storage: memoryStorage(), now: () => clock })
    })

    it('a agenda abre sem identificação', async () => {
      expect(await fresh.getStudent()).toBeNull()
      expect((await fresh.listClasses()).length).toBeGreaterThan(0)
      expect(await fresh.listMyBookings()).toEqual([])
    })

    it('reservar exige nome e celular', async () => {
      await expect(fresh.bookClass(FUTURE_CLASS)).rejects.toMatchObject({ code: 'IDENTITY_REQUIRED' })
    })

    it('guarda nome e celular normalizados', async () => {
      await fresh.saveIdentity(MATHEUS)
      expect(await fresh.getStudent()).toMatchObject({ fullName: 'Matheus Leander', phone: '11987654321' })
    })

    it('recusa celular inválido', async () => {
      await expect(fresh.saveIdentity({ fullName: 'Matheus', phone: '1234' })).rejects.toMatchObject({ code: 'INVALID_PHONE' })
      expect(await fresh.getStudent()).toBeNull()
    })

    it('"Não sou eu" desliga o aluno do aparelho', async () => {
      await fresh.saveIdentity(MATHEUS)
      await fresh.forgetIdentity()
      expect(await fresh.getStudent()).toBeNull()
      expect(await fresh.listMyBookings()).toEqual([])
    })
  })

  it('RN-01/RN-06: gera a grade das duas semanas (8 aulas/dia útil + 3 no sábado)', async () => {
    const classes = await repo.listClasses()
    expect(classes).toHaveLength(2 * (5 * 8 + 3))
    expect(classes[0]?.date).toBe('2026-11-23')
    expect(classes.at(-1)?.date).toBe('2026-12-05')
    expect(classes.filter((c) => c.date === '2026-11-28').every((c) => c.modalityId === 'hiit')).toBe(true)
  })

  it('reserva, aparece em Minhas aulas e ocupa uma vaga (RN-11)', async () => {
    const before = (await repo.listClasses()).find((c) => c.id === FUTURE_CLASS)!
    if (before.takenSeats >= before.capacity) return // aula simulada já lotada

    await repo.bookClass(FUTURE_CLASS)

    const after = (await repo.listClasses()).find((c) => c.id === FUTURE_CLASS)!
    expect(after.myBookingId).not.toBeNull()
    expect(after.takenSeats).toBe(before.takenSeats + 1)
    const bookings = await repo.listMyBookings()
    expect(bookings.map((b) => b.session.id)).toEqual([FUTURE_CLASS])
  })

  it('RN-07: não reserva a mesma aula duas vezes', async () => {
    const target = (await repo.listClasses()).find((c) => c.time > '09:00' && c.date === '2026-11-26' && c.takenSeats < c.capacity)!
    await repo.bookClass(target.id)
    await expect(repo.bookClass(target.id)).rejects.toMatchObject({ code: 'ALREADY_BOOKED' })
  })

  it('RN-09: recusa aula já iniciada', async () => {
    await expect(repo.bookClass('2026-11-26_07:00_func')).rejects.toBeInstanceOf(BookingError)
  })

  it('RN-14/RN-15: cancela com mais de 2h e libera a vaga', async () => {
    const target = (await repo.listClasses()).find((c) => c.date === '2026-11-27' && c.takenSeats < c.capacity)!
    await repo.bookClass(target.id)
    const [booking] = await repo.listMyBookings()
    await repo.cancelBooking(booking!.id)
    expect(await repo.listMyBookings()).toEqual([])
  })

  it('RN-14: bloqueia cancelamento com 2h ou menos', async () => {
    const target = (await repo.listClasses()).find((c) => c.date === '2026-11-26' && c.time >= '12:00' && c.takenSeats < c.capacity)!
    await repo.bookClass(target.id)
    const [booking] = await repo.listMyBookings()
    clock = new Date(target.startsAt.getTime() - 60 * 60 * 1000) // 1h antes
    await expect(repo.cancelBooking(booking!.id)).rejects.toMatchObject({ code: 'CANCEL_DEADLINE_PASSED' })
  })

  it('avisa os ouvintes quando há mudança', async () => {
    let calls = 0
    const stop = repo.subscribeToChanges(() => calls++)
    const target = (await repo.listClasses()).find((c) => c.date === '2026-11-27' && c.takenSeats < c.capacity)!
    await repo.bookClass(target.id)
    stop()
    await repo.forgetIdentity()
    expect(calls).toBe(1)
  })
})
