import { formatDayMonthNumeric, startOfDay, toIsoDate, weekDays } from '../../domain/dates'
import { formatPhone } from '../../domain/identity'
import { errorMessage, MESSAGES } from '../../domain/messages'
import type { Student } from '../../domain/types'
import { useForgetIdentity, useMyBookings, useStudent } from '../../queries/agendaQueries'
import { initials } from '../../shared/format'
import { LoadError, Loading } from '../../shared/ui/QueryStatus'
import { useToast } from '../../shared/ui/toastContext'
import './ProfileScreen.css'

/** Aba "Perfil": quem está usando o aparelho, totais e resumo das regras. */
export function ProfileScreen({ now }: { now: Date }) {
  const studentQuery = useStudent()
  const { data: bookings = [] } = useMyBookings()

  if (studentQuery.isPending) return <Loading />
  if (studentQuery.isError) return <LoadError onRetry={() => void studentQuery.refetch()} />

  const student = studentQuery.data
  const currentWeek = new Set(weekDays(startOfDay(now), 0).map(toIsoDate))
  const thisWeekCount = bookings.filter((b) => currentWeek.has(b.session.date)).length

  return (
    <div className="profile">
      {student ? (
        <div className="pcard">
          <div className="avatar" aria-hidden="true">
            {initials(student.fullName)}
          </div>
          <div>
            <b className="pname">{student.fullName}</b>
            <div className="pplan">{detailsLabel(student)}</div>
          </div>
        </div>
      ) : (
        <div className="pcard">
          <div className="avatar" aria-hidden="true">
            ?
          </div>
          <div>
            <b className="pname">Você ainda não se identificou</b>
            <div className="pplan">Seu nome e celular serão pedidos na primeira reserva.</div>
          </div>
        </div>
      )}

      <div className="stats">
        <div className="stat">
          <b>{thisWeekCount}</b>
          <small>aulas nesta semana</small>
        </div>
        <div className="stat">
          <b>{bookings.length}</b>
          <small>reservas no total</small>
        </div>
      </div>

      <div className="rules">
        <h4>Regras de agendamento</h4>
        • Agenda liberada para a semana atual e a próxima.
        <br />• Reserva por aula, sem recorrência automática.
        <br />• Cancelamento até 2h antes do início.
        <br />• Aulas lotadas ficam indisponíveis.
        <br />• Domingo: academia fechada.
      </div>

      {student && <ForgetButton />}
    </div>
  )
}

/** "Não sou eu": para aparelho compartilhado ou dados de outra pessoa. */
function ForgetButton() {
  const forget = useForgetIdentity()
  const toast = useToast()

  function handleClick() {
    if (!window.confirm('Desconectar este aparelho? Suas reservas continuam valendo, mas deixam de aparecer aqui.')) return
    forget.mutate(undefined, {
      onSuccess: () => toast(MESSAGES.identityForgotten),
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <button type="button" className="btn ghost block profile-action" disabled={forget.isPending} onClick={handleClick}>
      Não sou eu
    </button>
  )
}

/** Celular e, se o admin tiver cadastrado, o plano. */
function detailsLabel(student: Student): string {
  const phone = formatPhone(student.phone)
  if (!student.planName) return phone
  const plan = student.planValidUntil
    ? `${student.planName} · ativo até ${formatDayMonthNumeric(student.planValidUntil)}`
    : student.planName
  return `${phone} · ${plan}`
}
