import { useMemo } from 'react'
import { ADMIN_POLICY, adminWeekRange, getClassProgress, type AdminSession, type ClassProgress } from '../../domain/admin'
import { formatLongDate, MONTH_SHORT, parseIsoDate, startOfDay, toIsoDate, WEEKDAY_SHORT, weekDays } from '../../domain/dates'
import { occupancyPercent } from '../../domain/rules'
import type { IsoDate, ModalityId } from '../../domain/types'
import { useAdminSessions } from '../../queries/adminQueries'
import { useModalityLookup } from '../../queries/useModalityLookup'
import { joinMeta } from '../../shared/format'
import { accentStyle } from '../../shared/ui/accent'
import { LoadError, Loading } from '../../shared/ui/QueryStatus'
import './AdminHome.css'

export interface AdminHomeView {
  weekOffset: number
  selectedDate: IsoDate
  filter: ModalityId | 'all'
}

interface AdminHomeProps {
  now: Date
  view: AdminHomeView
  onSelectDay: (date: IsoDate) => void
  onSelectFilter: (filter: ModalityId | 'all') => void
  onChangeWeek: (delta: number) => void
  onOpenSession: (session: AdminSession) => void
}

const WEEK_LABEL = (offset: number) => (offset === 0 ? 'Esta semana' : offset < 0 ? 'Semana passada' : 'Próxima semana')

/** Tela 1 do mock: semana, resumo do dia, filtros e aulas. */
export function AdminHome({ now, view, onSelectDay, onSelectFilter, onChangeWeek, onOpenSession }: AdminHomeProps) {
  const today = startOfDay(now)
  const days = weekDays(today, view.weekOffset)
  const range = adminWeekRange(today, view.weekOffset)
  const sessionsQuery = useAdminSessions(range.start, range.end)
  const getModality = useModalityLookup()

  const byDay = useMemo(() => {
    const map = new Map<IsoDate, AdminSession[]>()
    for (const s of sessionsQuery.data ?? []) map.set(s.date, [...(map.get(s.date) ?? []), s])
    return map
  }, [sessionsQuery.data])

  const daySessions = byDay.get(view.selectedDate) ?? []
  const booked = daySessions.reduce((sum, s) => sum + s.bookedCount, 0)
  const capacity = daySessions.reduce((sum, s) => sum + s.capacity, 0)
  const present = daySessions.reduce((sum, s) => sum + s.presentCount, 0)

  // Filtros: só as modalidades que têm aula no dia (no sábado, só HIIT).
  const dayModalities = [...new Set(daySessions.map((s) => s.modalityId))].map(getModality).sort((a, b) => a.sortOrder - b.sortOrder)
  const visible = view.filter === 'all' ? daySessions : daySessions.filter((s) => s.modalityId === view.filter)
  const first = days[0]
  const last = days[days.length - 1]

  return (
    <div className="adm-content">
      <div className="adm-week">
        <div className="adm-inner">
          <div className="adm-week-nav">
            <button type="button" aria-label="Semana anterior" disabled={view.weekOffset <= ADMIN_POLICY.minWeekOffset} onClick={() => onChangeWeek(-1)}>
              ‹
            </button>
            <span>
              {WEEK_LABEL(view.weekOffset)}
              {first && last && ` · ${first.getDate()} ${MONTH_SHORT[first.getMonth()]} – ${last.getDate()} ${MONTH_SHORT[last.getMonth()]}`}
            </span>
            <button type="button" aria-label="Próxima semana" disabled={view.weekOffset >= ADMIN_POLICY.maxWeekOffset} onClick={() => onChangeWeek(1)}>
              ›
            </button>
          </div>
          <div className="adm-days">
            {days.map((day) => {
              const iso = toIsoDate(day)
              const total = (byDay.get(iso) ?? []).reduce((sum, s) => sum + s.bookedCount, 0)
              const classes = ['adm-day', iso === view.selectedDate ? 'sel' : '', iso === toIsoDate(today) ? 'today' : ''].join(' ')
              return (
                <button key={iso} type="button" className={classes} aria-pressed={iso === view.selectedDate} onClick={() => onSelectDay(iso)}>
                  <small>{WEEKDAY_SHORT[day.getDay()]}</small>
                  <b>{day.getDate()}</b>
                  <em>{sessionsQuery.data ? `${total} res.` : '–'}</em>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="adm-inner">
        {sessionsQuery.isPending ? (
          <Loading />
        ) : sessionsQuery.isError ? (
          <LoadError onRetry={() => void sessionsQuery.refetch()} />
        ) : (
          <>
            <div className="adm-summary">
              <div className="adm-sum">
                <b>{daySessions.length}</b>
                <small>aulas no dia</small>
              </div>
              <div className="adm-sum">
                <b>{booked}</b>
                <small>reservas ({capacity ? Math.round((booked / capacity) * 100) : 0}%)</small>
              </div>
              <div className="adm-sum">
                <b className="is-brand">{present}</b>
                <small>presenças</small>
              </div>
            </div>

            <div className="adm-filters" role="group" aria-label="Filtrar por modalidade">
              <button type="button" className={`adm-chip ${view.filter === 'all' ? 'on' : ''}`} onClick={() => onSelectFilter('all')}>
                Todas
              </button>
              {dayModalities.map((m) => (
                <button key={m.id} type="button" className={`adm-chip ${view.filter === m.id ? 'on' : ''}`} onClick={() => onSelectFilter(m.id)}>
                  <i style={{ background: m.color }} />
                  {m.name}
                </button>
              ))}
            </div>

            <div className="adm-section-title">
              <span>{formatLongDate(parseIsoDate(view.selectedDate))}</span>
              <span>Toque na aula para a chamada</span>
            </div>

            <div className="adm-list">
              {visible.length === 0 ? (
                <div className="adm-empty">
                  <div>📭</div>
                  Nenhuma aula neste filtro.
                </div>
              ) : (
                visible.map((session) => (
                  <SessionCard
                    key={session.id}
                    session={session}
                    progress={getClassProgress(session, now)}
                    modalityName={getModality(session.modalityId).name}
                    color={getModality(session.modalityId).color}
                    onOpen={() => onOpenSession(session)}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

interface SessionCardProps {
  session: AdminSession
  progress: ClassProgress
  modalityName: string
  color: string
  onOpen: () => void
}

function progressLabel(session: AdminSession, progress: ClassProgress): string {
  if (progress === 'done') return session.presentCount ? `Chamada: ${session.presentCount}/${session.bookedCount}` : 'Encerrada'
  return progress === 'open' ? 'Em andamento' : 'Agendada'
}

/** Mock: `.slot` do painel (horário, modalidade, ocupação, situação e total). */
function SessionCard({ session, progress, modalityName, color, onOpen }: SessionCardProps) {
  const fill = occupancyPercent({ capacity: session.capacity, takenSeats: session.bookedCount })
  return (
    <button type="button" className="adm-slot" style={accentStyle(color)} onClick={onOpen}>
      <div className="adm-time">
        <b>{session.time}</b>
        <small>{session.durationMin} min</small>
      </div>
      <div className="adm-info">
        <div className="adm-tag">{modalityName}</div>
        <div className="adm-meta">
          {joinMeta(session.coach, session.room)}
        </div>
        <div className="adm-bar">
          <span style={{ width: `${fill}%` }} />
        </div>
        <span className={`adm-state ${progress}`}>{progressLabel(session, progress)}</span>
      </div>
      <div className="adm-count">
        <b>{session.bookedCount}</b>
        <small>de {session.capacity}</small>
        {session.walkInCount > 0 && (
          <small className="adm-walkins">
            +{session.walkInCount} avulso{session.walkInCount > 1 ? 's' : ''}
          </small>
        )}
      </div>
      <span className="adm-chev" aria-hidden="true">
        ›
      </span>
    </button>
  )
}
