import { useState, type FormEvent } from 'react'
import { formatDayMonthNumeric, toIsoDate } from '../../../domain/dates'
import { formatPhone } from '../../../domain/identity'
import type { StudentBookingItem, StudentDetail } from '../../../domain/management'
import { errorMessage } from '../../../domain/messages'
import { useAdminSessions } from '../../../queries/adminQueries'
import { useAdminCancelBooking, useBookForStudent, useStudentDetail, useUpdateStudent } from '../../../queries/managementQueries'
import { useModalityLookup } from '../../../queries/useModalityLookup'
import { useNow } from '../../../shared/hooks/useNow'
import { BottomSheet } from '../../../shared/ui/BottomSheet'
import { useToast } from '../../../shared/ui/toastContext'
import './StudentSheet.css'
import { Badge, Field, FormError, ListRow, Note, QueryView, SectionTitle, SettingRow, SheetActions, Switch } from './ui'

/** Ficha do aluno (8.2–8.4, 7.2, 7.3). `phone = null` = fechada. */
export function StudentSheet({ phone, onClose }: { phone: string | null; onClose: () => void }) {
  // Mantém o último aluno durante a animação de saída.
  const [shown, setShown] = useState<string | null>(phone)
  if (phone && phone !== shown) setShown(phone)

  return (
    <BottomSheet open={phone !== null} onClose={onClose} label="Ficha do aluno">
      {shown && <StudentDetailView key={shown} phone={shown} onClose={onClose} />}
    </BottomSheet>
  )
}

function StudentDetailView({ phone, onClose }: { phone: string; onClose: () => void }) {
  const detail = useStudentDetail(phone)
  return (
    <div className="mg-sheet">
      <QueryView query={detail}>{(student) => <StudentDetailContent student={student} onClose={onClose} />}</QueryView>
    </div>
  )
}

function StudentDetailContent({ student, onClose }: { student: StudentDetail; onClose: () => void }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'book'>('view')

  return (
    <>
      <h3>{student.fullName}</h3>
      <p className="mg-sub">
        {formatPhone(student.phone)} · {student.devices} {student.devices === 1 ? 'aparelho' : 'aparelhos'}
        {student.blocked && (
          <>
            {' '}
            <Badge tone="red">Bloqueado</Badge>
          </>
        )}
      </p>

      {mode === 'edit' ? (
        <EditStudentForm student={student} onDone={() => setMode('view')} />
      ) : mode === 'book' ? (
        <BookForStudentForm phone={student.phone} onDone={() => setMode('view')} />
      ) : (
        <>
          <div className="mg-kv">
            <span>Plano</span>
            <b>{student.planName ?? '—'}</b>
          </div>
          <div className="mg-kv">
            <span>Válido até</span>
            <b>{student.planValidUntil ? formatDayMonthNumeric(student.planValidUntil) + '/' + student.planValidUntil.slice(0, 4) : '—'}</b>
          </div>
          <div className="mg-kv">
            <span>Faltas (30 dias)</span>
            <b>{student.absences30d}</b>
          </div>
          {student.blocked && student.blockedReason && <Note tone="warn">Bloqueado: {student.blockedReason}</Note>}

          <SheetActions>
            <button type="button" className="adm-btn primary block" onClick={() => setMode('book')}>
              Reservar aula para este aluno
            </button>
            <button type="button" className="adm-btn ghost block" onClick={() => setMode('edit')}>
              Editar plano e bloqueio
            </button>
          </SheetActions>

          <SectionTitle>Histórico recente</SectionTitle>
          <BookingHistory bookings={student.bookings} />

          <SheetActions>
            <button type="button" className="adm-btn ghost block" onClick={onClose}>
              Fechar
            </button>
          </SheetActions>
        </>
      )}
    </>
  )
}

/** Situação da reserva no histórico. */
function bookingStatus(b: StudentBookingItem, now: Date): { label: string; tone: 'green' | 'red' | 'off' | 'dark' } {
  if (b.status === 'cancelled') return { label: 'Cancelada', tone: 'off' }
  if (b.startsAt.getTime() > now.getTime()) return { label: 'Reservada', tone: 'dark' }
  if (!b.attendanceTaken) return { label: 'Sem chamada', tone: 'off' }
  return b.attended ? { label: 'Presente', tone: 'green' } : { label: 'Falta', tone: 'red' }
}

function BookingHistory({ bookings }: { bookings: StudentBookingItem[] }) {
  const lookup = useModalityLookup()
  const toast = useToast()
  const cancel = useAdminCancelBooking()
  const now = useNow()

  if (bookings.length === 0) return <Note>Nenhuma reserva ainda.</Note>

  function handleCancel(b: StudentBookingItem) {
    if (!window.confirm('Cancelar esta reserva? A vaga será liberada.')) return
    cancel.mutate(
      { bookingId: b.bookingId, reason: null },
      {
        onSuccess: () => toast('Reserva cancelada. A vaga foi liberada.'),
        onError: (error) => toast(errorMessage(error)),
      },
    )
  }

  return (
    <div className="mg-list mg-list-flush">
      {bookings.map((b) => {
        const modality = lookup(b.modalityId)
        const status = bookingStatus(b, now)
        const canCancel = b.status === 'booked' && b.startsAt.getTime() > now.getTime()
        return (
          <ListRow
            key={b.bookingId}
            accent={modality.color}
            title={`${formatDayMonthNumeric(b.date)} · ${b.time} · ${modality.name}`}
            subtitle={b.status === 'cancelled' && b.cancelReason ? `Motivo: ${b.cancelReason}` : undefined}
            trailing={
              canCancel ? (
                <button type="button" className="adm-btn danger sm" onClick={() => handleCancel(b)} disabled={cancel.isPending}>
                  Cancelar
                </button>
              ) : (
                <Badge tone={status.tone}>{status.label}</Badge>
              )
            }
          />
        )
      })}
    </div>
  )
}

/** 8.3 e 8.4: plano, validade e bloqueio (valem para todos os aparelhos do celular). */
function EditStudentForm({ student, onDone }: { student: StudentDetail; onDone: () => void }) {
  const toast = useToast()
  const update = useUpdateStudent()
  const [planName, setPlanName] = useState(student.planName ?? '')
  const [validUntil, setValidUntil] = useState(student.planValidUntil ?? '')
  const [blocked, setBlocked] = useState(student.blocked)
  const [reason, setReason] = useState(student.blockedReason ?? '')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    update.mutate(
      {
        phone: student.phone,
        planName: planName.trim() || null,
        planValidUntil: validUntil || null,
        blocked,
        blockedReason: blocked ? reason.trim() || null : null,
      },
      {
        onSuccess: () => {
          toast('✅ Aluno atualizado')
          onDone()
        },
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Field label="Plano" htmlFor="st-plan">
        <input id="st-plan" className="adm-input" maxLength={40} placeholder="Ex.: Plano Completo" value={planName} onChange={(e) => setPlanName(e.target.value)} />
      </Field>
      <Field label="Válido até" htmlFor="st-valid">
        <input id="st-valid" className="adm-input" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
      </Field>
      <div style={{ marginTop: 14 }}>
        <SettingRow title="Bloquear reservas" description="O aluno não consegue reservar em nenhum aparelho.">
          <Switch checked={blocked} onChange={setBlocked} label="Bloquear reservas" />
        </SettingRow>
      </div>
      {blocked && (
        <Field label="Motivo (só a equipe vê)" htmlFor="st-reason">
          <input id="st-reason" className="adm-input" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      <FormError error={update.error} />
      <SheetActions>
        <button type="submit" className="adm-btn primary block" disabled={update.isPending} aria-busy={update.isPending}>
          {update.isPending ? 'Salvando…' : 'Salvar'}
        </button>
        <button type="button" className="adm-btn ghost block" onClick={onDone}>
          Voltar
        </button>
      </SheetActions>
    </form>
  )
}

/** 7.3: reserva em nome do aluno. */
function BookForStudentForm({ phone, onDone }: { phone: string; onDone: () => void }) {
  const toast = useToast()
  const lookup = useModalityLookup()
  const book = useBookForStudent()
  const now = useNow()
  const [date, setDate] = useState(() => toIsoDate(now))
  const [sessionId, setSessionId] = useState('')
  const [force, setForce] = useState(false)
  const sessions = useAdminSessions(date, date)
  const options = (sessions.data ?? []).filter((s) => !s.cancelled && s.startsAt.getTime() > now.getTime())

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sessionId) return
    book.mutate(
      { sessionId, phone, force },
      {
        onSuccess: () => {
          toast('✅ Aula reservada para o aluno')
          onDone()
        },
      },
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Field label="Data" htmlFor="bf-date">
        <input
          id="bf-date"
          className="adm-input"
          type="date"
          value={date}
          onChange={(e) => {
            setDate(e.target.value)
            setSessionId('')
          }}
        />
      </Field>
      <Field label="Aula" htmlFor="bf-session">
        {!date ? (
          <Note>Escolha uma data.</Note>
        ) : sessions.isPending ? (
          <p className="mg-sub">Carregando aulas…</p>
        ) : sessions.isError ? (
          <FormError error={sessions.error} />
        ) : options.length === 0 ? (
          <Note>Nenhuma aula futura neste dia.</Note>
        ) : (
          <select id="bf-session" className="adm-input" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
            <option value="">Escolha a aula</option>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.time} · {lookup(s.modalityId).name} ({s.bookedCount}/{s.capacity})
              </option>
            ))}
          </select>
        )}
      </Field>
      <div style={{ marginTop: 14 }}>
        <SettingRow title="Permitir acima da capacidade" description="Reserva mesmo com a aula lotada.">
          <Switch checked={force} onChange={setForce} label="Permitir acima da capacidade" />
        </SettingRow>
      </div>
      <FormError error={book.error} />
      <SheetActions>
        <button type="submit" className="adm-btn primary block" disabled={book.isPending || !sessionId} aria-busy={book.isPending}>
          {book.isPending ? 'Reservando…' : 'Reservar'}
        </button>
        <button type="button" className="adm-btn ghost block" onClick={onDone}>
          Voltar
        </button>
      </SheetActions>
    </form>
  )
}

