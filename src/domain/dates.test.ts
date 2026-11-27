import { describe, expect, it } from 'vitest'
import { combineDateTime, computeEndTime, formatLongDate, mondayOf, toIsoDate, weekDays } from './dates'

describe('dates', () => {
  it('RN-03: término = início + duração', () => {
    expect(computeEndTime('07:00', 50)).toBe('07:50')
    expect(computeEndTime('19:00', 60)).toBe('20:00')
    expect(computeEndTime('08:30', 45)).toBe('09:15')
  })

  it('segunda-feira da semana; domingo pertence à semana anterior', () => {
    expect(toIsoDate(mondayOf(new Date(2026, 10, 26)))).toBe('2026-11-23') // quinta
    expect(toIsoDate(mondayOf(new Date(2026, 10, 23)))).toBe('2026-11-23') // segunda
    expect(toIsoDate(mondayOf(new Date(2026, 10, 29)))).toBe('2026-11-23') // domingo
  })

  it('semana tem segunda a sábado; offset 1 é a próxima', () => {
    const today = new Date(2026, 10, 26)
    expect(weekDays(today, 0).map(toIsoDate)).toEqual([
      '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28',
    ])
    expect(toIsoDate(weekDays(today, 1)[0]!)).toBe('2026-11-30')
  })

  it('formata data longa como no mock', () => {
    expect(formatLongDate(new Date(2026, 10, 23))).toBe('Seg, 23 de nov')
  })

  it('combina data e hora locais', () => {
    expect(combineDateTime('2026-11-23', '07:00').getTime()).toBe(new Date(2026, 10, 23, 7, 0).getTime())
  })
})
