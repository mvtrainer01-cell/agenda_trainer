import { useState, type FormEvent } from 'react'
import type { AdminSession } from '../../domain/admin'
import { LIMITS } from '../../domain/management'
import { errorMessage } from '../../domain/messages'
import { useCancelSession, useLocations, useRestoreSession, useStaff, useUpdateSession } from '../../queries/managementQueries'
import { BottomSheet } from '../../shared/ui/BottomSheet'
import { useToast } from '../../shared/ui/toastContext'
import { Field, FormError, Note, SheetActions } from './management/ui'

interface SessionManageSheetProps {
  session: AdminSession
  open: boolean
  onClose: () => void
}

/**
 * "Gerenciar aula" (só admin): ajustar UMA aula (6.4) e cancelar/reativar (6.2).
 * O horário não muda aqui: para trocar, cancele e crie uma aula extra.
 */
export function SessionManageSheet({ session, open, onClose }: SessionManageSheetProps) {
  // Formulário recomeça a cada abertura, com os valores atuais da aula.
  const [round, setRound] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setRound((r) => r + 1)
  }

  return (
    <BottomSheet open={open} onClose={onClose} label="Gerenciar aula">
      {round > 0 && <SessionManageForm key={round} session={session} onClose={onClose} />}
    </BottomSheet>
  )
}

function SessionManageForm({ session, onClose }: { session: AdminSession; onClose: () => void }) {
  const toast = useToast()
  const locations = useLocations()
  const staff = useStaff()
  const update = useUpdateSession()
  const cancel = useCancelSession()
  const restore = useRestoreSession()

  const [capacity, setCapacity] = useState(String(session.capacity))
  const [duration, setDuration] = useState(String(session.durationMin))
  const [locationId, setLocationId] = useState(session.locationId ?? '')
  const [coachId, setCoachId] = useState(session.coachId ?? '')
  const [reason, setReason] = useState('')

  const coaches = (staff.data?.members ?? []).filter((m) => m.active || m.userId === session.coachId)
  const locationOptions = (locations.data ?? []).filter((l) => l.active || l.id === session.locationId)
  const busy = update.isPending || cancel.isPending || restore.isPending

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    update.mutate(
      {
        sessionId: session.id,
        capacity: Number(capacity),
        durationMin: Number(duration),
        locationId: locationId || null,
        coachId: coachId || null,
      },
      {
        onSuccess: () => {
          toast('✅ Aula atualizada')
          onClose()
        },
      },
    )
  }

  function handleCancel() {
    const text = reason.trim()
    if (!text) return
    if (!window.confirm('Cancelar esta aula? As reservas serão canceladas e os alunos verão o aviso no app.')) return
    cancel.mutate(
      { sessionId: session.id, reason: text },
      {
        onSuccess: (count) => {
          toast(`Aula cancelada. ${count} ${count === 1 ? 'reserva cancelada' : 'reservas canceladas'}`)
          onClose()
        },
        onError: (error) => toast(errorMessage(error)),
      },
    )
  }

  function handleRestore() {
    restore.mutate(session.id, {
      onSuccess: () => {
        toast('✅ Aula reativada')
        onClose()
      },
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <div className="mg-sheet">
      <h3>Gerenciar aula</h3>
      <p className="mg-sub">Vale só para esta aula. Para mudar toda semana, use Gestão → Grade semanal.</p>

      <form onSubmit={handleSave} noValidate>
        <div className="mg-two">
          <Field label="Vagas" htmlFor="sm-capacity">
            <input id="sm-capacity" className="adm-input" type="number" inputMode="numeric" min={1} max={LIMITS.capacityMax} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
          </Field>
          <Field label="Duração (min)" htmlFor="sm-duration">
            <input id="sm-duration" className="adm-input" type="number" inputMode="numeric" min={LIMITS.durationMin} max={LIMITS.durationMax} value={duration} onChange={(e) => setDuration(e.target.value)} />
          </Field>
        </div>
        <Field label="Local" htmlFor="sm-location">
          <select id="sm-location" className="adm-input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            <option value="">Sem local</option>
            {locationOptions.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Professor(a)" htmlFor="sm-coach">
          <select id="sm-coach" className="adm-input" value={coachId} onChange={(e) => setCoachId(e.target.value)}>
            <option value="">Sem professor</option>
            {coaches.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName}
              </option>
            ))}
          </select>
        </Field>
        <FormError error={update.error} />
        <SheetActions>
          <button type="submit" className="adm-btn primary block" disabled={busy || session.cancelled} aria-busy={update.isPending}>
            {update.isPending ? 'Salvando…' : 'Salvar ajustes'}
          </button>
        </SheetActions>
      </form>

      {session.cancelled ? (
        <>
          <Note tone="warn">Aula cancelada{session.cancelReason ? `: ${session.cancelReason}` : ''}. Reativar não devolve as reservas canceladas.</Note>
          <SheetActions>
            <button type="button" className="adm-btn ghost block" onClick={handleRestore} disabled={busy} aria-busy={restore.isPending}>
              Reativar aula
            </button>
          </SheetActions>
        </>
      ) : (
        <>
          <Field label="Motivo do cancelamento (aparece para o aluno)" htmlFor="sm-reason">
            <input id="sm-reason" className="adm-input" maxLength={LIMITS.reasonMax} placeholder="Ex.: professor em curso" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Note tone="warn">⚠️ As reservas desta aula serão canceladas e os alunos verão o aviso no app.</Note>
          <SheetActions>
            <button type="button" className="adm-btn danger block" onClick={handleCancel} disabled={busy || !reason.trim()} aria-busy={cancel.isPending}>
              Cancelar aula
            </button>
          </SheetActions>
        </>
      )}

      <SheetActions>
        <button type="button" className="adm-btn ghost block" onClick={onClose}>
          Fechar
        </button>
      </SheetActions>
    </div>
  )
}
