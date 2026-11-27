/**
 * Implementação simulada do repositório, fiel ao protótipo HTML:
 * - a ocupação das aulas é "simulada" por um hash do id (sempre a mesma);
 * - a identificação (nome e celular) e as reservas ficam no localStorage;
 * - as mesmas regras de negócio do banco são aplicadas (domain/rules.ts).
 */
import { addDays, combineDateTime, parseIsoDate, startOfDay, toIsoDate } from '../../domain/dates'
import { BookingError } from '../../domain/errors'
import { validateIdentity, type StudentIdentity } from '../../domain/identity'
import { assertCanBook, assertCanCancel, getBookingWindow } from '../../domain/rules'
import type { Booking, ClassInfo, ClassSession, IsoDate, Student, TimeOfDay } from '../../domain/types'
import type { AgendaRepository } from '../AgendaRepository'
import { gridForWeekday, MOCK_MODALITIES } from './mockSchedule'

/** Subconjunto do `Storage` do navegador. Permite testar sem `window`. */
export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

interface StoredBooking {
  bookingId: string
  sessionId: string
  createdAt: string
}

type StoredBookings = Record<string, StoredBooking>

export const MOCK_STORAGE_KEY = 'mv-agenda:mock-bookings:v1'
export const MOCK_IDENTITY_KEY = 'mv-agenda:mock-identity:v1'

export interface MockRepositoryOptions {
  storage: KeyValueStorage
  /** Relógio injetável (testes). */
  now?: () => Date
}

/** Mesmo hash do protótipo: gera uma ocupação estável por aula. */
function hash(value: string): number {
  let h = 0
  for (const char of value) h = (h * 31 + char.charCodeAt(0)) >>> 0
  return h
}

const sessionIdOf = (date: IsoDate, time: TimeOfDay, modalityId: string) => `${date}_${time}_${modalityId}`

export function createMockAgendaRepository({ storage, now = () => new Date() }: MockRepositoryOptions): AgendaRepository {
  const listeners = new Set<() => void>()

  const notifyAll = () => listeners.forEach((notify) => notify())

  function readJson<T>(key: string): T | null {
    try {
      const raw = storage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : null
    } catch {
      return null
    }
  }

  /** `null` apaga a chave. Falhas (navegação privada, cota cheia) são ignoradas: o mock segue sem persistir. */
  function writeJson(key: string, value: unknown): void {
    try {
      if (value === null) storage.removeItem(key)
      else storage.setItem(key, JSON.stringify(value))
    } catch {
      // ver comentário acima
    }
  }

  const readBookings = (): StoredBookings => readJson<StoredBookings>(MOCK_STORAGE_KEY) ?? {}
  const readIdentity = (): StudentIdentity | null => readJson<StudentIdentity>(MOCK_IDENTITY_KEY)

  function writeBookings(bookings: StoredBookings): void {
    writeJson(MOCK_STORAGE_KEY, bookings)
    notifyAll()
  }

  function buildClassInfo(date: IsoDate, time: TimeOfDay, modalityId: string): ClassInfo {
    const modality = MOCK_MODALITIES[modalityId]
    if (!modality) throw new BookingError('CLASS_NOT_FOUND')
    return {
      id: sessionIdOf(date, time, modalityId),
      modalityId,
      date,
      time,
      startsAt: combineDateTime(date, time),
      durationMin: modality.durationMin,
      capacity: modality.capacity,
      coach: modality.coach,
      room: modality.room,
    }
  }

  function buildSession(info: ClassInfo, bookings: StoredBookings): ClassSession {
    const mine = bookings[info.id]
    const simulatedTaken = hash(info.id) % (info.capacity + 1)
    return {
      ...info,
      takenSeats: Math.min(info.capacity, simulatedTaken + (mine ? 1 : 0)),
      myBookingId: mine?.bookingId ?? null,
    }
  }

  /** Reconstrói a aula a partir do id `YYYY-MM-DD_HH:MM_modalidade`. */
  function findClassInfo(sessionId: string): ClassInfo {
    const [date, time, modalityId] = sessionId.split('_')
    if (!date || !time || !modalityId) throw new BookingError('CLASS_NOT_FOUND')
    const scheduled = gridForWeekday(parseIsoDate(date).getDay()).some(([t, m]) => t === time && m === modalityId)
    if (!scheduled) throw new BookingError('CLASS_NOT_FOUND')
    return buildClassInfo(date, time, modalityId)
  }

  return {
    async getStudent(): Promise<Student | null> {
      const identity = readIdentity()
      return identity ? { id: 'mock-student', ...identity, planName: null, planValidUntil: null } : null
    },

    async saveIdentity(identity) {
      const result = validateIdentity(identity)
      if (!result.ok) throw new BookingError(result.errors.fullName ? 'INVALID_NAME' : 'INVALID_PHONE')
      writeJson(MOCK_IDENTITY_KEY, result.value)
      notifyAll()
    },

    async forgetIdentity() {
      // As reservas eram desta pessoa: saem do aparelho junto com ela.
      writeJson(MOCK_IDENTITY_KEY, null)
      writeJson(MOCK_STORAGE_KEY, null)
      notifyAll()
    },

    async listModalities() {
      return Object.values(MOCK_MODALITIES)
        .map(({ id, name, color, sortOrder }) => ({ id, name, color, sortOrder }))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    },

    async listClasses() {
      const bookings = readBookings()
      const bookingWindow = getBookingWindow(startOfDay(now()))
      const sessions: ClassSession[] = []
      for (let day = parseIsoDate(bookingWindow.start); toIsoDate(day) <= bookingWindow.end; day = addDays(day, 1)) {
        const date = toIsoDate(day)
        for (const [time, modalityId] of gridForWeekday(day.getDay())) {
          sessions.push(buildSession(buildClassInfo(date, time, modalityId), bookings))
        }
      }
      return sessions
    },

    async listMyBookings(): Promise<Booking[]> {
      return Object.values(readBookings()).flatMap((stored) => {
        try {
          const session = findClassInfo(stored.sessionId)
          return [{ id: stored.bookingId, createdAt: new Date(stored.createdAt), session }]
        } catch {
          return [] // reserva antiga de uma grade que não existe mais
        }
      })
    },

    async bookClass(sessionId) {
      if (!readIdentity()) throw new BookingError('IDENTITY_REQUIRED')
      const bookings = readBookings()
      const session = buildSession(findClassInfo(sessionId), bookings)
      assertCanBook(session, now())
      bookings[sessionId] = { bookingId: `bk_${sessionId}`, sessionId, createdAt: now().toISOString() }
      writeBookings(bookings)
    },

    async cancelBooking(bookingId) {
      const bookings = readBookings()
      const stored = Object.values(bookings).find((b) => b.bookingId === bookingId)
      if (!stored) throw new BookingError('BOOKING_NOT_FOUND')
      assertCanCancel(findClassInfo(stored.sessionId).startsAt, now())
      delete bookings[stored.sessionId]
      writeBookings(bookings)
    },

    subscribeToChanges(onChange) {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
  }
}
