import { BOOKING_POLICY } from './policy'
import type { IsoDate, TimeOfDay } from './types'

export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const
export const MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const

const pad2 = (n: number): string => String(n).padStart(2, '0')

export function toIsoDate(date: Date): IsoDate {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function parseIsoDate(value: IsoDate): Date {
  const [year = 0, month = 1, day = 1] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

/** Segunda-feira da semana de `date`. Domingo pertence à semana que termina nele. */
export function mondayOf(date: Date): Date {
  const isoWeekday = date.getDay() || 7
  return startOfDay(addDays(date, 1 - isoWeekday))
}

/** Dias de segunda a sábado da semana `weekOffset` (0 = atual, 1 = próxima). */
export function weekDays(today: Date, weekOffset: number): Date[] {
  const monday = addDays(mondayOf(today), weekOffset * 7)
  return Array.from({ length: BOOKING_POLICY.daysPerWeek }, (_, i) => addDays(monday, i))
}

/** Junta data e horário locais em um `Date`. */
export function combineDateTime(date: IsoDate, time: TimeOfDay): Date {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  const result = parseIsoDate(date)
  result.setHours(hours, minutes, 0, 0)
  return result
}

/** RN-03: término = início + duração. Ex.: 07:00 + 50 min = 07:50. */
export function computeEndTime(time: TimeOfDay, durationMin: number): TimeOfDay {
  const [hours = 0, minutes = 0] = time.split(':').map(Number)
  const total = hours * 60 + minutes + durationMin
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`
}

/** "Seg, 25 de nov" */
export function formatLongDate(date: Date): string {
  return `${WEEKDAY_SHORT[date.getDay()]}, ${date.getDate()} de ${MONTH_SHORT[date.getMonth()]}`
}

/** "25 nov" */
export function formatDayMonth(date: Date): string {
  return `${date.getDate()} ${MONTH_SHORT[date.getMonth()]}`
}

/** "31/12" */
export function formatDayMonthNumeric(value: IsoDate): string {
  const date = parseIsoDate(value)
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}`
}
