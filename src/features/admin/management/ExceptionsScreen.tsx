/**
 * Feriados e exceções (docs/ADMIN-GESTAO.md, 6.x):
 * - 6.1 fechar a academia num dia (e reabrir);
 * - 6.2 cancelar uma aula específica (e reativar);
 * - 6.3 criar aula extra fora da grade.
 * As reservas canceladas aparecem para o aluno com o motivo (6.5).
 */
import { useState, type FormEvent } from 'react'
import { formatDayMonthNumeric, formatLongDate, parseIsoDate, toIsoDate, WEEKDAY_SHORT } from '../../../domain/dates'
import { LIMITS, type ExceptionSession, type ModalityConfig } from '../../../domain/management'
import { errorMessage } from '../../../domain/messages'
import { useAdminSessions } from '../../../queries/adminQueries'
import {
  useCancelSession,
  useCloseDay,
  useCreateExtraSession,
  useExceptions,
  useLocations,
  useModalityConfigs,
  useReopenDay,
  useRestoreSession,
  useStaff,
} from '../../../queries/managementQueries'
import { BottomSheet } from '../../../shared/ui/BottomSheet'
import { useToast } from '../../../shared/ui/toastContext'
import { parseOptionalInt } from './formUtils'
import { Avatar, Badge, Field, FormError, ListRow, MgmtScreen, Note, QueryView, SectionTitle, Segmented, SheetActions } from './ui'

type SheetId = 'close' | 'cancel' | 'extra' | null

const today = () => toIsoDate(new Date())

/** "Qui, 25/12" */
function dayLabel(day: string): string {
  return `${WEEKDAY_SHORT[parseIsoDate(day).getDay()]}, ${formatDayMonthNumeric(day)}`
}

export function ExceptionsScreen({ onBack }: { onBack: () => void }) {
  const exceptions = useExceptions()
  const modalities = useModalityConfigs()
  const reopen = useReopenDay()
  const restore = useRestoreSession()
  const toast = useToast()
  const [sheet, setSheet] = useState<SheetId>(null)
  const close = () => setSheet(null)

  const modalityById = new Map((modalities.data ?? []).map((m) => [m.id, m]))

  function handleReopen(day: string) {
    if (!window.confirm(`Reabrir ${dayLabel(day)}? As aulas voltam, mas as reservas canceladas não.`)) return
    reopen.mutate(day, {
      onSuccess: () => toast('Dia reaberto'),
      onError: (error) => toast(errorMessage(error)),
    })
  }

  function handleRestore(session: ExceptionSession) {
    restore.mutate(session.sessionId, {
      onSuccess: () => toast('Aula reativada'),
      onError: (error) => toast(errorMessage(error)),
    })
  }

  return (
    <MgmtScreen title="Feriados e exceções" onBack={onBack}>
      <SectionTitle>Adicionar</SectionTitle>
      <div className="mg-list">
        <button type="button" className="adm-btn ghost block" onClick={() => setSheet('close')}>
          ⛔ Fechar a academia em um dia
        </button>
        <button type="button" className="adm-btn ghost block" onClick={() => setSheet('cancel')}>
          ✕ Cancelar uma aula
        </button>
        <button type="button" className="adm-btn ghost block" onClick={() => setSheet('extra')}>
          ＋ Criar aula extra
        </button>
      </div>

      <QueryView query={exceptions}>
        {(data) => (
          <>
            <SectionTitle>Dias fechados</SectionTitle>
            <div className="mg-list">
              {data.closures.length === 0 ? (
                <Note>Nenhum dia fechado daqui para frente.</Note>
              ) : (
                data.closures.map((c) => (
                  <ListRow
                    key={c.day}
                    leading={<Avatar dark>{parseIsoDate(c.day).getDate()}</Avatar>}
                    title="Academia fechada"
                    subtitle={`${dayLabel(c.day)} · ${c.reason}`}
                    trailing={
                      <button type="button" className="adm-btn ghost sm" onClick={() => handleReopen(c.day)} disabled={reopen.isPending}>
                        Reabrir
                      </button>
                    }
                  />
                ))
              )}
            </div>

            <SectionTitle>Aulas canceladas e extras</SectionTitle>
            <div className="mg-list">
              {data.sessions.length === 0 ? (
                <Note>Nenhuma aula cancelada ou extra daqui para frente.</Note>
              ) : (
                data.sessions.map((s) => {
                  const modality = modalityById.get(s.modalityId)
                  return (
                    <ListRow
                      key={s.sessionId}
                      accent={modality?.color ?? '#0a0a0a'}
                      muted={s.cancelled}
                      title={`${modality?.name ?? s.modalityId} · ${s.time}`}
                      subtitle={
                        s.cancelled
                          ? `${dayLabel(s.date)} · ${s.cancelReason ?? 'Cancelada'}`
                          : `${dayLabel(s.date)} · ${s.bookedCount} de ${s.capacity} vagas`
                      }
                      trailing={
                        s.cancelled ? (
                          <button type="button" className="adm-btn ghost sm" onClick={() => handleRestore(s)} disabled={restore.isPending}>
                            Reativar
                          </button>
                        ) : (
                          <Badge tone="green">Extra</Badge>
                        )
                      }
                    />
                  )
                })
              )}
            </div>
          </>
        )}
      </QueryView>

      <BottomSheet open={sheet === 'close'} onClose={close} label="Fechar a academia">
        {sheet === 'close' && <CloseDayForm onDone={close} />}
      </BottomSheet>
      <BottomSheet open={sheet === 'cancel'} onClose={close} label="Cancelar aula">
        {sheet === 'cancel' && <CancelSessionForm modalityById={modalityById} onDone={close} />}
      </BottomSheet>
      <BottomSheet open={sheet === 'extra'} onClose={close} label="Criar aula extra">
        {sheet === 'extra' && <ExtraSessionForm modalities={(modalities.data ?? []).filter((m) => m.active)} onDone={close} />}
      </BottomSheet>
    </MgmtScreen>
  )
}

/** 6.1: fechar o dia cancela todas as aulas e reservas dele. */
function CloseDayForm({ onDone }: { onDone: () => void }) {
  const closeDay = useCloseDay()
  const toast = useToast()
  const [day, setDay] = useState(today())
  const [reason, setReason] = useState('')

  function submit(event: FormEvent) {
    event.preventDefault()
    closeDay.mutate(
      { day, reason: reason.trim() },
      {
        onSuccess: (r) => {
          toast(`${r.sessions} aulas e ${r.bookings} reservas canceladas`)
          onDone()
        },
      },
    )
  }

  return (
    <form className="mg-sheet" onSubmit={submit} noValidate>
      <h3>Fechar a academia</h3>
      <Field label="Data" htmlFor="close-day">
        <input id="close-day" className="adm-input" type="date" min={today()} value={day} onChange={(e) => setDay(e.target.value)} required />
      </Field>
      <Field label="Motivo (aparece para o aluno)" htmlFor="close-reason">
        <input id="close-reason" className="adm-input" maxLength={LIMITS.reasonMax} placeholder="Ex.: Natal" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Note tone="warn">⚠️ Todas as aulas e reservas deste dia serão canceladas. Os alunos verão o aviso no app.</Note>
      <FormError error={closeDay.error} />
      <SheetActions>
        <button type="submit" className="adm-btn primary block" disabled={closeDay.isPending || !day || reason.trim().length < 2} aria-busy={closeDay.isPending}>
          {closeDay.isPending ? 'Fechando…' : 'Fechar dia'}
        </button>
        <button type="button" className="adm-btn ghost block" onClick={onDone}>
          Cancelar
        </button>
      </SheetActions>
    </form>
  )
}

/** 6.2: escolhe a data, depois a aula daquele dia. */
function CancelSessionForm({ modalityById, onDone }: { modalityById: Map<string, ModalityConfig>; onDone: () => void }) {
  const cancelSession = useCancelSession()
  const toast = useToast()
  const [day, setDay] = useState(today())
  const [sessionId, setSessionId] = useState('')
  const [reason, setReason] = useState('')
  const sessions = useAdminSessions(day, day)

  const [openedAt] = useState(() => Date.now())
  // Só aulas que ainda não começaram (as passadas não fazem sentido cancelar).
  const options = (sessions.data ?? []).filter((s) => !s.cancelled && s.startsAt.getTime() > openedAt)

  function submit(event: FormEvent) {
    event.preventDefault()
    cancelSession.mutate(
      { sessionId, reason: reason.trim() },
      {
        onSuccess: (bookings) => {
          toast(`Aula cancelada · ${bookings} reservas canceladas`)
          onDone()
        },
      },
    )
  }

  return (
    <form className="mg-sheet" onSubmit={submit} noValidate>
      <h3>Cancelar aula</h3>
      <Field label="Data" htmlFor="cancel-day">
        <input
          id="cancel-day"
          className="adm-input"
          type="date"
          min={today()}
          value={day}
          onChange={(e) => {
            setDay(e.target.value)
            setSessionId('')
          }}
        />
      </Field>
      <Field label="Aula" htmlFor="cancel-session">
        {sessions.isPending ? (
          <small className="mg-hint">Carregando aulas…</small>
        ) : (
          <select id="cancel-session" className="adm-input" value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
            <option value="">{options.length ? 'Escolha a aula' : 'Nenhuma aula futura neste dia'}</option>
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.time} · {modalityById.get(s.modalityId)?.name ?? s.modalityId} ({s.bookedCount} reservas)
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Motivo (aparece para o aluno)" htmlFor="cancel-reason">
        <input id="cancel-reason" className="adm-input" maxLength={LIMITS.reasonMax} placeholder="Ex.: professor em curso" value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <Note tone="warn">⚠️ As reservas desta aula serão canceladas e os alunos verão o aviso no app.</Note>
      <FormError error={cancelSession.error ?? sessions.error} />
      <SheetActions>
        <button type="submit" className="adm-btn danger block" disabled={cancelSession.isPending || !sessionId || reason.trim().length < 2} aria-busy={cancelSession.isPending}>
          {cancelSession.isPending ? 'Cancelando…' : 'Cancelar aula'}
        </button>
        <button type="button" className="adm-btn ghost block" onClick={onDone}>
          Voltar
        </button>
      </SheetActions>
    </form>
  )
}

/** 6.3: aula fora da grade. Campos vazios usam os valores da modalidade. */
function ExtraSessionForm({ modalities, onDone }: { modalities: ModalityConfig[]; onDone: () => void }) {
  const createExtra = useCreateExtraSession()
  const locations = useLocations()
  const staff = useStaff()
  const toast = useToast()
  const [date, setDate] = useState(today())
  const [time, setTime] = useState('10:00')
  const [modalityId, setModalityId] = useState(modalities[0]?.id ?? '')
  const [capacity, setCapacity] = useState('')
  const [duration, setDuration] = useState('')
  const [locationId, setLocationId] = useState('')
  const [coachId, setCoachId] = useState('')

  const modality = modalities.find((m) => m.id === modalityId)
  const activeLocations = (locations.data ?? []).filter((l) => l.active)
  const activeStaff = (staff.data?.members ?? []).filter((m) => m.active)

  function submit(event: FormEvent) {
    event.preventDefault()
    createExtra.mutate(
      {
        date,
        time,
        modalityId,
        capacity: parseOptionalInt(capacity),
        durationMin: parseOptionalInt(duration),
        locationId: locationId || null,
        coachId: coachId || null,
      },
      {
        onSuccess: () => {
          toast(`Aula extra criada: ${formatLongDate(parseIsoDate(date))} às ${time}`)
          onDone()
        },
      },
    )
  }

  return (
    <form className="mg-sheet" onSubmit={submit} noValidate>
      <h3>Criar aula extra</h3>
      <p className="mg-sub">Vale só para este dia. Para repetir toda semana, use a Grade semanal.</p>
      <div className="mg-two">
        <Field label="Data" htmlFor="extra-date">
          <input id="extra-date" className="adm-input" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Início" htmlFor="extra-time">
          <input id="extra-time" className="adm-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      <Field label="Modalidade">
        {modalities.length ? (
          <Segmented label="Modalidade" value={modalityId} onChange={setModalityId} options={modalities.map((m) => ({ value: m.id, label: m.name, color: m.color }))} />
        ) : (
          <small className="mg-hint">Cadastre uma modalidade ativa primeiro.</small>
        )}
      </Field>
      <div className="mg-two">
        <Field label="Vagas" htmlFor="extra-capacity">
          <input id="extra-capacity" className="adm-input" type="number" inputMode="numeric" min={1} placeholder={modality ? `Padrão: ${modality.capacity}` : ''} value={capacity} onChange={(e) => setCapacity(e.target.value)} />
        </Field>
        <Field label="Duração (min)" htmlFor="extra-duration">
          <input id="extra-duration" className="adm-input" type="number" inputMode="numeric" min={5} placeholder={modality ? `Padrão: ${modality.durationMin}` : ''} value={duration} onChange={(e) => setDuration(e.target.value)} />
        </Field>
      </div>
      <Field label="Local (opcional)" htmlFor="extra-location">
        <select id="extra-location" className="adm-input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
          <option value="">Padrão da modalidade</option>
          {activeLocations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Professor (opcional)" htmlFor="extra-coach">
        <select id="extra-coach" className="adm-input" value={coachId} onChange={(e) => setCoachId(e.target.value)}>
          <option value="">Padrão da modalidade</option>
          {activeStaff.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.fullName}
            </option>
          ))}
        </select>
      </Field>
      <FormError error={createExtra.error} />
      <SheetActions>
        <button type="submit" className="adm-btn primary block" disabled={createExtra.isPending || !modalityId || !date || !time} aria-busy={createExtra.isPending}>
          {createExtra.isPending ? 'Criando…' : 'Criar aula'}
        </button>
        <button type="button" className="adm-btn ghost block" onClick={onDone}>
          Cancelar
        </button>
      </SheetActions>
    </form>
  )
}
