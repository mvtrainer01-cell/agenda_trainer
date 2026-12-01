import type { ReactNode } from 'react'
import { computeEndTime, MONTH_SHORT, parseIsoDate, WEEKDAY_SHORT } from '../../domain/dates'
import { splitBookings } from '../../domain/rules'
import type { Booking, Modality } from '../../domain/types'
import { useMyBookings } from '../../queries/agendaQueries'
import { useModalityLookup } from '../../queries/useModalityLookup'
import { accentStyle } from '../../shared/ui/accent'
import { EmptyState } from '../../shared/ui/EmptyState'
import { LoadError, Loading } from '../../shared/ui/QueryStatus'
import './MyClassesScreen.css'

interface MyClassesScreenProps {
  now: Date
  onOpenClass: (sessionId: string) => void
  onGoToAgenda: () => void
}

const PAST_COLOR = '#9aa39a'

/** Aba "Minhas aulas": próximas (com cancelar) e já realizadas (sem ações). */
export function MyClassesScreen({ now, onOpenClass, onGoToAgenda }: MyClassesScreenProps) {
  const bookingsQuery = useMyBookings()
  const getModality = useModalityLookup()

  if (bookingsQuery.isPending) return <Loading />
  if (bookingsQuery.isError) return <LoadError onRetry={() => void bookingsQuery.refetch()} />

  // 6.5: reservas canceladas pela academia aparecem com o aviso (sem botão).
  const { upcoming, past } = splitBookings(bookingsQuery.data, now)
  const activeCount = upcoming.filter((b) => b.status === 'booked').length

  return (
    <>
      <div className="section-title is-first">
        <span>Próximas aulas</span>
        <span>{activeCount}</span>
      </div>
      <div className="list">
        {upcoming.length === 0 && (
          <EmptyState emoji="📭">
            Você ainda não tem aulas reservadas.
            <br />
            <br />
            <button type="button" className="btn book" onClick={onGoToAgenda}>
              Ver agenda
            </button>
          </EmptyState>
        )}
        {upcoming.map((booking) => {
          const modality = getModality(booking.session.modalityId)
          if (booking.status === 'cancelled') {
            return (
              <BookingCard key={booking.id} booking={booking} modality={modality} color={PAST_COLOR} isCancelled>
                <span className="btn off">Cancelada</span>
              </BookingCard>
            )
          }
          return (
            <BookingCard key={booking.id} booking={booking} modality={modality} color={modality.color}>
              <button type="button" className="btn danger" onClick={() => onOpenClass(booking.session.id)}>
                Cancelar
              </button>
            </BookingCard>
          )
        })}
      </div>

      {past.length > 0 && (
        <>
          <div className="section-title is-group">
            <span>Já realizadas</span>
            <span>{past.length}</span>
          </div>
          <div className="list">
            {past.filter((b) => b.status === 'booked').map((booking) => (
              <BookingCard key={booking.id} booking={booking} modality={getModality(booking.session.modalityId)} color={PAST_COLOR} isPast />
            ))}
          </div>
        </>
      )}
    </>
  )
}

interface BookingCardProps {
  booking: Booking
  modality: Modality
  color: string
  isPast?: boolean
  /** Cancelada pela academia: mostra o motivo. */
  isCancelled?: boolean
  children?: ReactNode
}

function BookingCard({ booking, modality, color, isPast = false, isCancelled = false, children }: BookingCardProps) {
  const { session } = booking
  const date = parseIsoDate(session.date)
  return (
    <div className={`mine ${isPast ? 'is-past' : ''} ${isCancelled ? 'is-cancelled' : ''}`} style={accentStyle(color)}>
      <div className="date">
        <small>{WEEKDAY_SHORT[date.getDay()]}</small>
        <b>{date.getDate()}</b>
        <small>{MONTH_SHORT[date.getMonth()]}</small>
      </div>
      <div className="info">
        <div className="name">{modality.name}</div>
        {isPast ? (
          <div className="meta">
            {session.time}
          </div>
        ) : (
          <>
            <div className="meta">
              {session.time} – {computeEndTime(session.time, session.durationMin)}
            </div>
            {session.room.trim() && <div className="meta">{session.room}</div>}
            {isCancelled && (
              <div className="meta cancelled-note">Cancelada pela academia{booking.cancelReason ? `: ${booking.cancelReason}` : ''}</div>
            )}
          </>
        )}
      </div>
      {children}
    </div>
  )
}
