/**
 * Implementação simulada do repositório do aluno, fiel ao protótipo HTML:
 * - a ocupação das aulas é "simulada" por um hash do id (sempre a mesma),
 *   somada à reserva deste navegador e às pessoas adicionadas pelo admin;
 * - a identificação (nome e celular) e as reservas ficam no localStorage;
 * - as mesmas regras de negócio do banco são aplicadas (domain/rules.ts).
 */
import { addDays, parseIsoDate, startOfDay, toIsoDate } from '../../domain/dates'
import { BookingError } from '../../domain/errors'
import { validateIdentity, type StudentIdentity } from '../../domain/identity'
import { DEFAULT_SETTINGS } from '../../domain/policy'
import { assertCanBook, assertCanCancel, getBookingWindow } from '../../domain/rules'
import type { Booking, ClassInfo, ClassSession, Student } from '../../domain/types'
import type { AgendaRepository } from '../AgendaRepository'
import { MOCK_MODALITIES } from './mockSchedule'
import {
  findMockClassInfo,
  MOCK_KEYS,
  mockClassesOn,
  readJson,
  simulatedTakenSeats,
  writeJson,
  type KeyValueStorage,
  type StoredBookings,
  type StoredWalkIns,
} from './mockStore'

export type { KeyValueStorage } from './mockStore'

export interface MockRepositoryOptions {
  storage: KeyValueStorage
  /** Relógio injetável (testes). */
  now?: () => Date
}

export function createMockAgendaRepository({ storage, now = () => new Date() }: MockRepositoryOptions): AgendaRepository {
  const listeners = new Set<() => void>()
  const notifyAll = () => listeners.forEach((notify) => notify())

  const readBookings = (): StoredBookings => readJson<StoredBookings>(storage, MOCK_KEYS.bookings) ?? {}
  const readIdentity = (): StudentIdentity | null => readJson<StudentIdentity>(storage, MOCK_KEYS.identity)
  const readWalkIns = (): StoredWalkIns => readJson<StoredWalkIns>(storage, MOCK_KEYS.walkIns) ?? {}

  function writeBookings(bookings: StoredBookings): void {
    writeJson(storage, MOCK_KEYS.bookings, bookings)
    notifyAll()
  }

  function buildSession(info: ClassInfo, bookings: StoredBookings, walkIns: StoredWalkIns): ClassSession {
    const mine = bookings[info.id]
    return {
      ...info,
      // RN-20/RN-21: pessoas adicionadas pelo admin contam e podem passar da capacidade.
      takenSeats: simulatedTakenSeats(info) + (mine ? 1 : 0) + (walkIns[info.id]?.length ?? 0),
      myBookingId: mine?.bookingId ?? null,
      cancelled: false,
      cancelReason: null,
      myWaitlistPosition: null,
    }
  }

  return {
    async getStudent(): Promise<Student | null> {
      const identity = readIdentity()
      return identity ? { id: 'mock-student', ...identity, planName: null, planValidUntil: null } : null
    },

    async saveIdentity(identity) {
      const result = validateIdentity(identity)
      if (!result.ok) throw new BookingError(result.errors.fullName ? 'INVALID_NAME' : 'INVALID_PHONE')
      writeJson(storage, MOCK_KEYS.identity, { ...result.value, studentType: identity.studentType ?? null })
      notifyAll()
    },

    async isPhoneRegistered(phone) {
      // No mock só existe o aluno deste navegador.
      return readIdentity()?.phone === phone
    },

    async forgetIdentity() {
      // No mock não há servidor para guardar as reservas: elas saem junto com a pessoa.
      writeJson(storage, MOCK_KEYS.identity, null)
      writeJson(storage, MOCK_KEYS.bookings, null)
      notifyAll()
    },

    async listModalities() {
      return Object.values(MOCK_MODALITIES)
        .map(({ id, name, color, sortOrder }) => ({ id, name, color, sortOrder }))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    },

    async listClasses() {
      const bookings = readBookings()
      const walkIns = readWalkIns()
      const bookingWindow = getBookingWindow(startOfDay(now()))
      const sessions: ClassSession[] = []
      for (let day = parseIsoDate(bookingWindow.start); toIsoDate(day) <= bookingWindow.end; day = addDays(day, 1)) {
        for (const info of mockClassesOn(toIsoDate(day))) sessions.push(buildSession(info, bookings, walkIns))
      }
      return sessions
    },

    async listMyBookings(): Promise<Booking[]> {
      return Object.values(readBookings()).flatMap((stored) => {
        try {
          const session = findMockClassInfo(stored.sessionId)
          return [{ id: stored.bookingId, createdAt: new Date(stored.createdAt), session, status: 'booked' as const, cancelReason: null }]
        } catch {
          return [] // reserva antiga de uma grade que não existe mais
        }
      })
    },

    async bookClass(sessionId) {
      if (!readIdentity()) throw new BookingError('IDENTITY_REQUIRED')
      const bookings = readBookings()
      const session = buildSession(findMockClassInfo(sessionId), bookings, readWalkIns())
      assertCanBook(session, now())
      bookings[sessionId] = { bookingId: `bk_${sessionId}`, sessionId, createdAt: now().toISOString() }
      writeBookings(bookings)
    },

    async cancelBooking(bookingId) {
      const bookings = readBookings()
      const stored = Object.values(bookings).find((b) => b.bookingId === bookingId)
      if (!stored) throw new BookingError('BOOKING_NOT_FOUND')
      assertCanCancel(findMockClassInfo(stored.sessionId).startsAt, now())
      delete bookings[stored.sessionId]
      writeBookings(bookings)
    },

    async getSettings() {
      return DEFAULT_SETTINGS
    },

    async joinWaitlist() {
      throw new BookingError('WAITLIST_DISABLED') // no mock a fila fica desligada
    },

    async leaveWaitlist() {
      throw new BookingError('WAITLIST_DISABLED')
    },

    subscribeToChanges(onChange) {
      listeners.add(onChange)
      // Outra aba (ex.: o painel do admin) mudou os dados simulados.
      const onStorage = (event: StorageEvent) => event.key?.startsWith('mv-agenda:') && onChange()
      if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(onChange)
        if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
      }
    },
  }
}
