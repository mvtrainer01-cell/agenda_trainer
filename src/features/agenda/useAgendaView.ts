import { useCallback, useState } from 'react'
import { toIsoDate } from '../../domain/dates'
import { SETTINGS_RANGES } from '../../domain/management'
import type { IsoDate, ModalityId } from '../../domain/types'

export type ModalityFilter = ModalityId | 'all'

export interface AgendaViewState {
  /** 0 = esta semana, 1 = próxima (RN-06). */
  weekOffset: number
  /** `null` = usar o dia padrão (hoje, ou o primeiro dia disponível). */
  selectedDate: IsoDate | null
  filter: ModalityFilter
}

/**
 * Estado de navegação da Agenda. Fica no App (e não na tela) para ser
 * preservado ao trocar de aba, como no mock.
 */
export function useAgendaView() {
  const [state, setState] = useState<AgendaViewState>({ weekOffset: 0, selectedDate: null, filter: 'all' })

  const selectDay = useCallback((date: IsoDate) => setState((s) => ({ ...s, selectedDate: date, filter: 'all' })), [])

  const selectFilter = useCallback((filter: ModalityFilter) => setState((s) => ({ ...s, filter })), [])

  const changeWeek = useCallback(
    (delta: number) =>
      setState((s) => ({
        // O limite real vem das regras do admin (WeekSelector desabilita o botão); aqui só o teto absoluto.
        weekOffset: Math.min(SETTINGS_RANGES.bookingWindowWeeks.max - 1, Math.max(0, s.weekOffset + delta)),
        selectedDate: null,
        filter: 'all',
      })),
    [],
  )

  return { state, selectDay, selectFilter, changeWeek }
}

/** Dia selecionado ao abrir a semana: hoje, senão o próximo dia, senão o primeiro. */
export function defaultSelectedDay(days: readonly Date[], today: Date): IsoDate {
  const todayIso = toIsoDate(today)
  const pick = days.find((d) => toIsoDate(d) === todayIso) ?? days.find((d) => d >= today) ?? days[0]
  return pick ? toIsoDate(pick) : todayIso
}
