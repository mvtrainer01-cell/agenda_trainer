import { getClassStatus, isLowSeats, occupancyPercent, seatsLeft } from '../../domain/rules'
import type { ClassSession, ClassStatus, Modality } from '../../domain/types'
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
  const status = getClassStatus(session, now)
  const left = seatsLeft(session)

  return (
    <div className={`slot ${status === 'booked' ? 'is-booked' : ''}`} style={accentStyle(modality.color)}>
      <div className="time">
        <b>{session.time}</b>
        <small>{session.durationMin} min</small>
      </div>
      <div className="info">
        <div className="tag">{modality.name}</div>
        <div className="meta">
          {joinMeta(session.coach, session.room)}
        </div>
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
      </div>
      <ClassAction status={status} onOpen={() => onOpen(session.id)} />
    </div>
  )
}

function ClassAction({ status, onOpen }: { status: ClassStatus; onOpen: () => void }) {
  switch (status) {
    case 'booked':
      return (
        <button type="button" className="btn booked" onClick={onOpen}>
          Reservado ✓
        </button>
      )
    case 'closed':
      return (
        <button type="button" className="btn off" disabled>
          Encerrada
        </button>
      )
    case 'full':
      return (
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
