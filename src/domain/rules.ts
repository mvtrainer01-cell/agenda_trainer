/**
 * Regras de negócio puras. Cada função cita a RN que implementa.
 *
 * Importante: o front usa estas regras para DESENHAR a tela (botões, avisos).
 * Quem DECIDE de verdade é o banco (funções `book_class` e `cancel_booking`),
 * que repete as mesmas validações. Nunca confie só no front.
 */
import { addDays, mondayOf, startOfDay, toIsoDate } from './dates'
import { BookingError } from './errors'
import { BOOKING_POLICY, DEFAULT_SETTINGS, type PublicSettings } from './policy'
import type { Booking, ClassSession, ClassStatus, IsoDate } from './types'

const HOUR_MS = 60 * 60 * 1000

export function seatsLeft(session: Pick<ClassSession, 'capacity' | 'takenSeats'>): number {
  return Math.max(0, session.capacity - session.takenSeats)
}

/** Percentual de ocupação para a barra (0 a 100). */
export function occupancyPercent(session: Pick<ClassSession, 'capacity' | 'takenSeats'>): number {
  if (session.capacity <= 0) return 0
  return Math.min(100, Math.round((session.takenSeats / session.capacity) * 100))
}

/** RN-12 */
export function isLowSeats(left: number): boolean {
  return left > 0 && left <= BOOKING_POLICY.lowSeatsThreshold
}

/** RN-09: a aula começou quando o horário de início já passou. */
export function hasStarted(startsAt: Date, now: Date): boolean {
  return startsAt.getTime() < now.getTime()
}

/** Reservas fecham `bookingCutoffMinutes` antes do início (0 = no início). RN-09 configurável. */
export function bookingClosed(startsAt: Date, now: Date, settings: Pick<PublicSettings, 'bookingCutoffMinutes'> = DEFAULT_SETTINGS): boolean {
  return startsAt.getTime() - settings.bookingCutoffMinutes * 60_000 <= now.getTime()
}

/** Estado do botão na agenda. A ordem de checagem segue o mock. */
export function getClassStatus(
  session: ClassSession,
  now: Date,
  settings: Pick<PublicSettings, 'bookingCutoffMinutes'> = DEFAULT_SETTINGS,
): ClassStatus {
  if (session.myBookingId) return 'booked'
  if (session.cancelled) return 'cancelled'
  if (hasStarted(session.startsAt, now) || bookingClosed(session.startsAt, now, settings)) return 'closed' // RN-09
  if (session.myWaitlistPosition !== null) return 'waiting'
  if (seatsLeft(session) <= 0) return 'full' // RN-08
  return 'available'
}

/** RN-14: só com MAIS de N horas para o início (configurável, padrão 2h). */
export function canCancel(startsAt: Date, now: Date, settings: Pick<PublicSettings, 'cancelDeadlineHours'> = DEFAULT_SETTINGS): boolean {
  return startsAt.getTime() - now.getTime() > settings.cancelDeadlineHours * HOUR_MS
}

/** RN-06: de segunda da semana atual até sábado da última semana visível (padrão: a próxima). */
export function getBookingWindow(
  today: Date,
  settings: Pick<PublicSettings, 'bookingWindowWeeks'> = DEFAULT_SETTINGS,
): { start: IsoDate; end: IsoDate } {
  const monday = mondayOf(today)
  const lastDay = addDays(monday, (settings.bookingWindowWeeks - 1) * 7 + BOOKING_POLICY.daysPerWeek - 1)
  return { start: toIsoDate(monday), end: toIsoDate(lastDay) }
}

export function isWithinBookingWindow(date: IsoDate, today: Date, settings: Pick<PublicSettings, 'bookingWindowWeeks'> = DEFAULT_SETTINGS): boolean {
  const { start, end } = getBookingWindow(today, settings)
  return date >= start && date <= end
}

/** Valida uma reserva. Lança `BookingError` com o motivo. RN-06, RN-07, RN-08, RN-09. */
export function assertCanBook(session: ClassSession, now: Date, settings: PublicSettings = DEFAULT_SETTINGS): void {
  if (session.cancelled) throw new BookingError('CLASS_CANCELLED')
  if (!isWithinBookingWindow(session.date, startOfDay(now), settings)) throw new BookingError('OUT_OF_WINDOW')
  if (hasStarted(session.startsAt, now) || bookingClosed(session.startsAt, now, settings)) throw new BookingError('CLASS_STARTED')
  if (session.myBookingId) throw new BookingError('ALREADY_BOOKED')
  if (seatsLeft(session) <= 0) throw new BookingError('CLASS_FULL')
}

/** Valida um cancelamento. RN-14. */
export function assertCanCancel(startsAt: Date, now: Date, settings: Pick<PublicSettings, 'cancelDeadlineHours'> = DEFAULT_SETTINGS): void {
  if (!canCancel(startsAt, now, settings)) throw new BookingError('CANCEL_DEADLINE_PASSED')
}

/** "Próximas aulas": reservas cujo início ainda não passou. */
export function isUpcomingBooking(booking: Booking, now: Date): boolean {
  return booking.session.startsAt.getTime() >= now.getTime()
}

export function sortBookingsByStart(bookings: readonly Booking[]): Booking[] {
  return [...bookings].sort((a, b) => a.session.startsAt.getTime() - b.session.startsAt.getTime())
}

/** Separa as reservas em "Próximas aulas" e "Já realizadas". */
export function splitBookings(bookings: readonly Booking[], now: Date): { upcoming: Booking[]; past: Booking[] } {
  const sorted = sortBookingsByStart(bookings)
  return {
    upcoming: sorted.filter((b) => isUpcomingBooking(b, now)),
    past: sorted.filter((b) => !isUpcomingBooking(b, now)),
  }
}
