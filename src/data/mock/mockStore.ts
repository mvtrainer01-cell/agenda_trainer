/**
 * Base comum dos mocks do aluno e do admin: armazenamento local, chaves,
 * aulas da grade e ocupação simulada. Os dois apps leem os MESMOS dados, então
 * uma pessoa adicionada pelo admin ocupa vaga na agenda do aluno (RN-20, RN-22).
 */
import { combineDateTime, parseIsoDate } from '../../domain/dates'
import { BookingError } from '../../domain/errors'
import type { WalkInType } from '../../domain/admin'
import type { ClassInfo, IsoDate, TimeOfDay } from '../../domain/types'
import { gridForWeekday, MOCK_MODALITIES } from './mockSchedule'

/** Subconjunto do `Storage` do navegador. Permite testar sem `window`. */
export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export const MOCK_KEYS = {
  bookings: 'mv-agenda:mock-bookings:v1',
  identity: 'mv-agenda:mock-identity:v1',
  walkIns: 'mv-agenda:mock-walkins:v1',
  attendance: 'mv-agenda:mock-attendance:v1',
  adminSession: 'mv-agenda:mock-admin-session:v1',
} as const

/** Reserva do aluno deste navegador. */
export interface StoredBooking {
  bookingId: string
  sessionId: string
  createdAt: string
}
export type StoredBookings = Record<string, StoredBooking>

/** Pessoa adicionada pelo admin (RN-20). */
export interface StoredWalkIn {
  id: string
  fullName: string
  phone: string
  type: WalkInType
  createdAt: string
}
export type StoredWalkIns = Record<string, StoredWalkIn[]>

/** Ids presentes por aula (RN-19). */
export type StoredAttendance = Record<string, string[]>

export function readJson<T>(storage: KeyValueStorage, key: string): T | null {
  try {
    const raw = storage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

/** `null` apaga a chave. Falhas (navegação privada, cota cheia) são ignoradas: o mock segue sem persistir. */
export function writeJson(storage: KeyValueStorage, key: string, value: unknown): void {
  try {
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(value))
  } catch {
    // ver comentário acima
  }
}

/** Hash estável (mesmo do protótipo): gera sempre a mesma ocupação por aula. */
export function hash(value: string): number {
  let h = 0
  for (const char of value) h = (h * 31 + char.charCodeAt(0)) >>> 0
  return h
}

export const mockSessionId = (date: IsoDate, time: TimeOfDay, modalityId: string) => `${date}_${time}_${modalityId}`

export function buildMockClassInfo(date: IsoDate, time: TimeOfDay, modalityId: string): ClassInfo {
  const modality = MOCK_MODALITIES[modalityId]
  if (!modality) throw new BookingError('CLASS_NOT_FOUND')
  return {
    id: mockSessionId(date, time, modalityId),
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

/** Reconstrói a aula a partir do id `YYYY-MM-DD_HH:MM_modalidade`, se existir na grade. */
export function findMockClassInfo(sessionId: string): ClassInfo {
  const [date, time, modalityId] = sessionId.split('_')
  if (!date || !time || !modalityId) throw new BookingError('CLASS_NOT_FOUND')
  const scheduled = gridForWeekday(parseIsoDate(date).getDay()).some(([t, m]) => t === time && m === modalityId)
  if (!scheduled) throw new BookingError('CLASS_NOT_FOUND')
  return buildMockClassInfo(date, time, modalityId)
}

/** Aulas da grade em um dia. */
export function mockClassesOn(date: IsoDate): ClassInfo[] {
  return gridForWeekday(parseIsoDate(date).getDay()).map(([time, modalityId]) => buildMockClassInfo(date, time, modalityId))
}

/** Reservas "de outros alunos", simuladas: sempre o mesmo número por aula. */
export function simulatedTakenSeats(info: ClassInfo): number {
  return hash(info.id) % (info.capacity + 1)
}
