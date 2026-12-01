import type { PublicSettings } from '../../domain/policy'
import { getClassStatus, isLowSeats, occupancyPercent, seatsLeft } from '../../domain/rules'
import type { ClassSession, ClassStatus, Modality } from '../../domain/types'
import { useBookingSettings } from '../../queries/agendaQueries'
import { joinMeta } from '../../shared/format'
import { accentStyle } from '../../shared/ui/accent'
import './ClassCard.css'

interface ClassCardProps {
  session: ClassSession
  modality: Modality
  now: Date
  onOpen: (sessionId: string) => void
}

/** Card de uma aula na agenda, com vagas, ocupação e botão de ação. */
export function ClassCard({ session, modality, now, onOpen }: ClassCardProps) {
  const settings = useBookingSettings()
  const status = getClassStatus(session, now, settings)
  const left = seatsLeft(session)

  return (
    <div className={`slot ${status === 'booked' ? 'is-booked' : ''} ${status === 'cancelled' ? 'is-cancelled' : ''}`} style={accentStyle(modality.color)}>
      <div className="time">
        <b>{session.time}</b>
        <small>{session.durationMin} min</small>
      </div>
      <div className="info">
        <div className="tag">{modality.name}</div>
        <div className="meta">{settings.showCoach ? joinMeta(session.coach, session.room) : session.room}</div>
        {status === 'cancelled' ? (
          <div className="meta cancelled-reason">Cancelada{session.cancelReason ? `: ${session.cancelReason}` : ''}</div>
        ) : (
          <>
            <div className="meta seats">
              {left > 0 ? (
                <>
                  <b className={isLowSeats(left) ? 'low' : ''}>
                    {left} vaga{left > 1 ? 's' : ''}
                  </b>{' '}
                  de {session.capacity}
                </>
              ) : (
                'Sem vagas'
              )}
            </div>
            <div className="bar" aria-hidden="true">
              <span style={{ width: `${occupancyPercent(session)}%` }} />
            </div>
          </>
        )}
      </div>
      <ClassAction status={status} session={session} settings={settings} onOpen={() => onOpen(session.id)} />
    </div>
  )
}

function ClassAction({ status, session, settings, onOpen }: {
  status: ClassStatus
  session: ClassSession
  settings: PublicSettings
  onOpen: () => void
}) {
  switch (status) {
    case 'booked':
      return (
        <button type="button" className="btn booked" onClick={onOpen}>
          Reservado ✓
        </button>
      )
    case 'cancelled':
      return (
        <button type="button" className="btn off" disabled>
          Cancelada
        </button>
      )
    case 'closed':
      return (
        <button type="button" className="btn off" disabled>
          Encerrada
        </button>
      )
    case 'waiting':
      return (
        <button type="button" className="btn queue" onClick={onOpen}>
          Na fila · {session.myWaitlistPosition}º
        </button>
      )
    case 'full':
      // 9.6: com a fila ligada, a aula lotada aceita entrar na lista de espera.
      return settings.waitlistEnabled ? (
        <button type="button" className="btn queue" onClick={onOpen}>
          Entrar na fila
        </button>
      ) : (
        <button type="button" className="btn off" disabled>
          Lotada
        </button>
      )
    case 'available':
      return (
        <button type="button" className="btn book" onClick={onOpen}>
          Reservar
        </button>
      )
  }
}
