import { formatDayMonth, toIsoDate, WEEKDAY_SHORT } from '../../domain/dates'
import type { IsoDate } from '../../domain/types'
import './WeekSelector.css'

interface WeekSelectorProps {
  days: readonly Date[]
  today: Date
  weekOffset: number
  selectedDate: IsoDate
  /** Dias em que o aluno tem reserva (ponto verde). */
  bookedDates: ReadonlySet<IsoDate>
  /** RN-06 configurável: quantas semanas o aluno enxerga (Gestão → Regras). */
  visibleWeeks: number
  onSelectDay: (date: IsoDate) => void
  onChangeWeek: (delta: number) => void
}

/** Seletor de semana (RN-06) e dias de segunda a sábado. */
export function WeekSelector({ days, today, weekOffset, selectedDate, bookedDates, visibleWeeks, onSelectDay, onChangeWeek }: WeekSelectorProps) {
  const first = days[0]
  const last = days[days.length - 1]
  const todayIso = toIsoDate(today)
  const label = weekOffset === 0 ? 'Esta semana' : weekOffset === 1 ? 'Próxima semana' : `Daqui a ${weekOffset} semanas`

  return (
    <div className="week">
      <div className="week-nav">
        <button type="button" aria-label="Semana anterior" disabled={weekOffset === 0} onClick={() => onChangeWeek(-1)}>
          ‹
        </button>
        <span>
          {label}
          {first && last && ` · ${formatDayMonth(first)} – ${formatDayMonth(last)}`}
        </span>
        <button type="button" aria-label="Próxima semana" disabled={weekOffset >= visibleWeeks - 1} onClick={() => onChangeWeek(1)}>
          ›
        </button>
      </div>
      <div className="days">
        {days.map((day) => {
          const iso = toIsoDate(day)
          const classes = ['day', iso === selectedDate && 'sel', day < today && 'past', iso === todayIso && 'today'].filter(Boolean).join(' ')
          return (
            <button key={iso} type="button" className={classes} aria-pressed={iso === selectedDate} onClick={() => onSelectDay(iso)}>
              <small>{WEEKDAY_SHORT[day.getDay()]}</small>
              <b>{day.getDate()}</b>
              {bookedDates.has(iso) && <span className="dot" aria-label="Você tem reserva neste dia" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
