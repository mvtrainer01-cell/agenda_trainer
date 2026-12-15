import { useState, type FormEvent } from 'react'
import { computeEndTime, formatLongDate, parseIsoDate } from '../../domain/dates'
import {
  formatPhone,
  isSameIdentity,
  isValidPhone,
  normalizePhone,
  validateIdentity,
  type IdentityField,
  type StudentIdentity,
} from '../../domain/identity'
import { errorMessage, MESSAGES } from '../../domain/messages'
import { canCancel, seatsLeft } from '../../domain/rules'
import type { ClassSession, Modality, Student } from '../../domain/types'
import {
  useBookClass,
  useBookingSettings,
  useCancelBooking,
  useClasses,
  useJoinWaitlist,
  useLeaveWaitlist,
  usePhoneRegistered,
  useSaveIdentity,
  useStudent,
} from '../../queries/agendaQueries'
import { useModalityLookup } from '../../queries/useModalityLookup'
import { BottomSheet } from '../../shared/ui/BottomSheet'
import { useToast } from '../../shared/ui/toastContext'
import { IdentityFields, IdentitySummary } from './IdentityFields'
import './ClassSheet.css'

interface ClassSheetProps {
  sessionId: string | null
  open: boolean
  now: Date
  onClose: () => void
}

/**
 * Painel da aula:
 * - sem reserva: confirmação obrigatória (RN-10). Na primeira reserva do
 *   aparelho, pede nome e celular (o aluno não tem login);
 * - com reserva: cancelamento até N horas antes (RN-14, configurável) ou aviso de prazo encerrado;
 * - aula lotada com a fila ligada (9.6): entrar ou sair da lista de espera.
 */
export function ClassSheet({ sessionId, open, now, onClose }: ClassSheetProps) {
  const { data: classes } = useClasses()
  const live = sessionId ? (classes?.find((c) => c.id === sessionId) ?? null) : null

  // Mantém o último conteúdo durante a animação de fechamento,
  // para o título não trocar ("Confirmar" → "Sua reserva") enquanto desce.
  const [shown, setShown] = useState<ClassSession | null>(live)
  if (open && live && live !== shown) setShown(live)

  return (
    <BottomSheet open={open} onClose={onClose} label={shown ? sheetTitle(shown) : 'Confirmar reserva'}>
      {/* key: o formulário recomeça limpo a cada aula aberta */}
      {shown && <SheetContent key={shown.id} session={shown} now={now} onClose={onClose} />}
    </BottomSheet>
  )
}

/** Aula lotada sem reserva minha: o painel vira "Lista de espera". */
const isWaitlistMode = (session: ClassSession) => session.myBookingId === null && (session.myWaitlistPosition !== null || seatsLeft(session) <= 0)

function sheetTitle(session: ClassSession): string {
  if (session.myBookingId) return 'Sua reserva'
  return isWaitlistMode(session) ? 'Lista de espera' : 'Confirmar reserva'
}

function SheetContent({ session, now, onClose }: { session: ClassSession; now: Date; onClose: () => void }) {
  const modality = useModalityLookup()(session.modalityId)
  const settings = useBookingSettings()
  const date = parseIsoDate(session.date)
  const isMine = session.myBookingId !== null

  return (
    <div className="class-sheet">
      <h3>{sheetTitle(session)}</h3>
      <div className="sub" style={{ color: modality.color }}>
        {modality.name}
      </div>

      <div className="rows">
        <Row label="Data" value={formatLongDate(date)} />
        <Row label="Horário" value={`${session.time} – ${computeEndTime(session.time, session.durationMin)}`} />
        {settings.showCoach && session.coach.trim() && <Row label="Professor(a)" value={session.coach} />}
        {session.room.trim() && <Row label="Local" value={session.room} />}
        <Row label="Vagas" value={`${seatsLeft(session)} de ${session.capacity}`} />
      </div>

      {isMine ? (
        <CancelSection session={session} now={now} onClose={onClose} />
      ) : session.myWaitlistPosition !== null ? (
        <LeaveWaitlistSection session={session} onClose={onClose} />
      ) : (
        <BookForm session={session} modality={modality} date={date} waitlist={isWaitlistMode(session)} onClose={onClose} />
      )}
    </div>
  )
}

const EMPTY_IDENTITY: StudentIdentity = { fullName: '', phone: '', studentType: null }

const toFormValue = (student: Student): StudentIdentity => ({ fullName: student.fullName, phone: formatPhone(student.phone) })

/**
 * Confirmação da reserva (RN-10), com nome e celular quando o aparelho ainda
 * não conhece o aluno. Com `waitlist`, o mesmo formulário entra na fila (9.6).
 */
function BookForm({ session, modality, date, waitlist, onClose }: {
  session: ClassSession
  modality: Modality
  date: Date
  waitlist: boolean
  onClose: () => void
}) {
  const toast = useToast()
  const studentQuery = useStudent()
  const saveIdentity = useSaveIdentity()
  const book = useBookClass()
  const join = useJoinWaitlist()

  const student = studentQuery.data
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<StudentIdentity>(EMPTY_IDENTITY)
  const [errors, setErrors] = useState<Partial<Record<IdentityField, string>>>({})

  const askIdentity = student === null || editing

  // Primeiro acesso neste aparelho: com celular ainda não cadastrado, pede
  // "Aula experimental" ou "Já sou aluno". Celular conhecido não vê as opções.
  const firstAccess = student === null
  const typedPhone = normalizePhone(form.phone)
  const phoneCheck = usePhoneRegistered(firstAccess && isValidPhone(typedPhone) ? typedPhone : null)
  const askType = firstAccess && phoneCheck.registered !== true

  /** Na hora de confirmar: confere o celular de novo (a tela pode não ter terminado de checar). */
  async function needsType(): Promise<boolean> {
    if (!firstAccess) return false
    if (!isValidPhone(typedPhone)) return askType
    try {
      return !(await phoneCheck.check(typedPhone))
    } catch {
      return true // sem resposta do servidor: melhor perguntar
    }
  }

  const busy = saveIdentity.isPending || book.isPending || join.isPending

  function startEditing(current: Student) {
    setForm(toFormValue(current))
    setEditing(true)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || studentQuery.isPending) return

    if (askIdentity) {
      const result = validateIdentity(form, { requireType: await needsType() })
      if (!result.ok) {
        setErrors(result.errors)
        return
      }
      setErrors({})
      if (!student || !isSameIdentity(student, result.value)) {
        try {
          await saveIdentity.mutateAsync(result.value)
        } catch (error) {
          toast(errorMessage(error))
          return
        }
      }
      setEditing(false)
    }

    if (waitlist) {
      join.mutate(session.id, {
        onSuccess: (position) => {
          onClose()
          toast(MESSAGES.waitlistJoined(position))
        },
        onError: (error) => toast(errorMessage(error)),
      })
      return
    }

    book.mutate(session.id, {
      onSuccess: () => {
        onClose()
        toast(MESSAGES.bookingConfirmed(modality.name, session.time))
      },
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate>
      {askIdentity ? (
        <IdentityFields value={form} errors={errors} onChange={setForm} askType={askType} />
      ) : (
        student && <IdentitySummary fullName={student.fullName} onEdit={() => startEditing(student)} />
      )}

      {waitlist ? (
        <div className="warn">
          ⏳ A aula está lotada. Entre na fila: se alguém cancelar, a vaga vira <b>sua reserva automaticamente</b>, na ordem de chegada.
        </div>
      ) : (
        <div className="warn">
          🔁 Esta reserva vale <b>apenas para {formatLongDate(date).toLowerCase()}</b>. Não se repete nas próximas semanas.
        </div>
      )}
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onClose}>
          Voltar
        </button>
        <button type="submit" className="btn primary" disabled={busy || studentQuery.isPending} aria-busy={busy}>
          {waitlist ? 'Entrar na fila' : 'Confirmar'}
        </button>
      </div>
    </form>
  )
}

/** Já na fila (9.6): mostra a posição e permite sair. */
function LeaveWaitlistSection({ session, onClose }: { session: ClassSession; onClose: () => void }) {
  const toast = useToast()
  const leave = useLeaveWaitlist()

  function handleLeave() {
    leave.mutate(session.id, {
      onSuccess: () => {
        onClose()
        toast(MESSAGES.waitlistLeft)
      },
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <>
      <div className="warn">
        ⏳ Você é o <b>{session.myWaitlistPosition}º da fila</b>. Se abrir uma vaga, a reserva é feita automaticamente e aparece em Minhas aulas.
      </div>
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onClose}>
          Voltar
        </button>
        <button type="button" className="btn danger" onClick={handleLeave} disabled={leave.isPending} aria-busy={leave.isPending}>
          Sair da fila
        </button>
      </div>
    </>
  )
}

/** Reserva existente: cancelar até N horas antes (RN-14) ou aviso de prazo encerrado. */
function CancelSection({ session, now, onClose }: { session: ClassSession; now: Date; onClose: () => void }) {
  const toast = useToast()
  const cancel = useCancelBooking()
  const settings = useBookingSettings()

  function handleCancel() {
    if (!session.myBookingId) return
    cancel.mutate(session.myBookingId, {
      onSuccess: () => {
        onClose()
        toast(MESSAGES.bookingCancelled) // RN-17
      },
      onError: (error) => toast(errorMessage(error)),
    })
  }

  if (!canCancel(session.startsAt, now, settings)) {
    return (
      <>
        <div className="warn">{MESSAGES.cancelDeadlinePassed}</div>
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Fechar
          </button>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="warn">{MESSAGES.cancelDeadline(settings.cancelDeadlineHours)} Assim a vaga fica livre para outra pessoa.</div>
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onClose}>
          Voltar
        </button>
        <button type="button" className="btn danger" onClick={handleCancel} disabled={cancel.isPending} aria-busy={cancel.isPending}>
          Cancelar reserva
        </button>
      </div>
    </>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="row">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  )
}
