import { useMemo } from 'react'
import { formatLongDate, parseIsoDate, startOfDay, weekDays } from '../../domain/dates'
import { hasStarted, seatsLeft } from '../../domain/rules'
import type { IsoDate, Modality } from '../../domain/types'
import { useBookingSettings, useClasses, useMyBookings } from '../../queries/agendaQueries'
import { useModalityLookup } from '../../queries/useModalityLookup'
import { EmptyState } from '../../shared/ui/EmptyState'
import { LoadError, Loading } from '../../shared/ui/QueryStatus'
import { ClassCard } from './ClassCard'
import { ModalityFilters } from './ModalityFilters'
import { defaultSelectedDay, type AgendaViewState, type ModalityFilter } from './useAgendaView'
import { WeekSelector } from './WeekSelector'

interface AgendaScreenProps {
  now: Date
  view: AgendaViewState
  onSelectDay: (date: IsoDate) => void
  onSelectFilter: (filter: ModalityFilter) => void
  onChangeWeek: (delta: number) => void
  onOpenClass: (sessionId: string) => void
}

/** Aba "Agenda": semana, dia, filtros e lista de aulas do dia. */
export function AgendaScreen({ now, view, onSelectDay, onSelectFilter, onChangeWeek, onOpenClass }: AgendaScreenProps) {
  const classesQuery = useClasses()
  const { data: bookings } = useMyBookings()
  const getModality = useModalityLookup()
  const settings = useBookingSettings()

  const today = startOfDay(now)
  const days = weekDays(today, view.weekOffset)
  const selectedDate = view.selectedDate ?? defaultSelectedDay(days, today)
  const selectedDay = parseIsoDate(selectedDate)

  const bookedDates = useMemo(() => new Set((bookings ?? []).filter((b) => b.status === 'booked').map((b) => b.session.date)), [bookings])

  const dayClasses = useMemo(
    () => (classesQuery.data ?? []).filter((c) => c.date === selectedDate),
    [classesQuery.data, selectedDate],
  )

  // Filtros: só as modalidades que têm aula no dia.
  const dayModalities = useMemo(() => {
    const unique = new Map<string, Modality>()
    for (const c of dayClasses) unique.set(c.modalityId, getModality(c.modalityId))
    return [...unique.values()].sort((a, b) => a.sortOrder - b.sortOrder)
  }, [dayClasses, getModality])

  const visibleClasses = view.filter === 'all' ? dayClasses : dayClasses.filter((c) => c.modalityId === view.filter)
  const withSeatsCount = visibleClasses.filter((c) => !c.cancelled && !hasStarted(c.startsAt, now) && seatsLeft(c) > 0).length

  return (
    <>
      {settings.announcement && (
        <div className="announce" role="status">
          📢 {settings.announcement}
        </div>
      )}
      <WeekSelector
        days={days}
        today={today}
        weekOffset={view.weekOffset}
        selectedDate={selectedDate}
        bookedDates={bookedDates}
        visibleWeeks={settings.bookingWindowWeeks}
        onSelectDay={onSelectDay}
        onChangeWeek={onChangeWeek}
      />

      <ModalityFilters modalities={dayModalities} value={view.filter} onChange={onSelectFilter} />

      <div className="section-title">
        <span>{formatLongDate(selectedDay)}</span>
        <span>{withSeatsCount} com vagas</span>
      </div>

      <div className="list">
        {classesQuery.isPending ? (
          <Loading />
        ) : classesQuery.isError ? (
          <LoadError onRetry={() => void classesQuery.refetch()} />
        ) : visibleClasses.length === 0 ? (
          <EmptyState emoji="🧘">Nenhuma aula dessa modalidade neste dia.</EmptyState>
        ) : (
          visibleClasses.map((session) => (
            <ClassCard key={session.id} session={session} modality={getModality(session.modalityId)} now={now} onOpen={onOpenClass} />
          ))
        )}
      </div>

      <div className="notice">
        ℹ️ Cada reserva vale <b>só para a aula escolhida</b>. Para a mesma aula na semana seguinte, é preciso reservar de novo.
      </div>
    </>
  )
}
