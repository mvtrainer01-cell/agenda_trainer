import { useState } from 'react'
import { adminWeekRange, type AdminSession, type RosterEntry } from '../../domain/admin'
import { formatLongDate, parseIsoDate } from '../../domain/dates'
import { errorMessage } from '../../domain/messages'
import { useAdminSessions } from '../../queries/adminQueries'
import { useAdminCancelBooking, useMoveBooking } from '../../queries/managementQueries'
import { useModalityLookup } from '../../queries/useModalityLookup'
import { BottomSheet } from '../../shared/ui/BottomSheet'
import { useToast } from '../../shared/ui/toastContext'
import { FormError, Note, SheetActions } from './management/ui'

interface BookingActionsSheetProps {
  /** Reserva escolhida na chamada (`null` = fechado). */
  entry: RosterEntry | null
  session: AdminSession
  now: Date
  onClose: () => void
}

/** Ações do admin sobre a reserva de um aluno: cancelar (7.2) ou mover para outra aula (7.4). */
export function BookingActionsSheet({ entry, session, now, onClose }: BookingActionsSheetProps) {
  // Guarda a última pessoa para o conteúdo não sumir durante a animação de saída.
  const [shown, setShown] = useState<RosterEntry | null>(entry)
  if (entry && entry !== shown) setShown(entry)

  return (
    <BottomSheet open={entry !== null} onClose={onClose} label="Ações da reserva">
      {shown && <BookingActions key={shown.id} entry={shown} session={session} now={now} onClose={onClose} />}
    </BottomSheet>
  )
}

function BookingActions({ entry, session, now, onClose }: { entry: RosterEntry; session: AdminSession; now: Date; onClose: () => void }) {
  const toast = useToast()
  const lookup = useModalityLookup()
  const cancel = useAdminCancelBooking()
  const move = useMoveBooking()
  const [moving, setMoving] = useState(false)
  const [targetId, setTargetId] = useState('')

  // Aulas futuras, não canceladas, desta semana e da próxima.
  const thisWeek = adminWeekRange(now, 0)
  const nextWeek = adminWeekRange(now, 1)
  const weekA = useAdminSessions(thisWeek.start, thisWeek.end)
  const weekB = useAdminSessions(nextWeek.start, nextWeek.end)
  const targets = [...(weekA.data ?? []), ...(weekB.data ?? [])].filter(
    (s) => s.id !== session.id && !s.cancelled && s.startsAt.getTime() > now.getTime(),
  )
  const busy = cancel.isPending || move.isPending

  function handleCancel() {
    if (!window.confirm(`Cancelar a reserva de ${entry.fullName}? A vaga será liberada.`)) return
    const reason = window.prompt('Motivo (opcional, aparece para o aluno):', '')
    if (reason === null) return
    cancel.mutate(
      { bookingId: entry.id, reason: reason.trim() || null },
      {
        onSuccess: () => {
          toast('Reserva cancelada. A vaga foi liberada.')
          onClose()
        },
        onError: (error) => toast(errorMessage(error)),
      },
    )
  }

  function handleMove() {
    if (!targetId) return
    move.mutate(
      { bookingId: entry.id, targetSessionId: targetId, force: false },
      {
        onSuccess: () => {
          toast(`✅ ${entry.fullName} movido(a) de aula`)
          onClose()
        },
      },
    )
  }

  return (
    <div className="mg-sheet">
      <h3>{entry.fullName}</h3>
      <p className="mg-sub">Reserva nesta aula</p>

      {moving ? (
        <>
          <label className="adm-label" htmlFor="bk-target">
            Mover para
          </label>
          {weekA.isPending || weekB.isPending ? (
            <p className="mg-sub">Carregando aulas…</p>
          ) : targets.length === 0 ? (
            <Note>Nenhuma outra aula futura nesta semana ou na próxima.</Note>
          ) : (
            <select id="bk-target" className="adm-input" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">Escolha a aula</option>
              {targets.map((s) => {
                const free = s.capacity - s.bookedCount
                return (
                  <option key={s.id} value={s.id} disabled={free <= 0}>
                    {formatLongDate(parseIsoDate(s.date))} · {s.time} · {lookup(s.modalityId).name} ({free > 0 ? `${free} vagas` : 'lotada'})
                  </option>
                )
              })}
            </select>
          )}
          <FormError error={move.error} />
          <SheetActions>
            <button type="button" className="adm-btn primary block" onClick={handleMove} disabled={busy || !targetId} aria-busy={move.isPending}>
              {move.isPending ? 'Movendo…' : 'Mover reserva'}
            </button>
            <button type="button" className="adm-btn ghost block" onClick={() => setMoving(false)}>
              Voltar
            </button>
          </SheetActions>
        </>
      ) : (
        <SheetActions>
          <button type="button" className="adm-btn ghost block" onClick={() => setMoving(true)} disabled={busy}>
            Mover para outra aula
          </button>
          <button type="button" className="adm-btn danger block" onClick={handleCancel} disabled={busy} aria-busy={cancel.isPending}>
            Cancelar reserva
          </button>
          <button type="button" className="adm-btn ghost block" onClick={onClose}>
            Fechar
          </button>
        </SheetActions>
      )}
    </div>
  )
}
