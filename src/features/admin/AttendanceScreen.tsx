import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import {
  avatarColor,
  formatBookedAgo,
  formatClock,
  freeSeats,
  sortRoster,
  WALK_IN_LABELS,
  type AdminSession,
  type RosterEntry,
} from '../../domain/admin'
import { computeEndTime, formatLongDate, parseIsoDate } from '../../domain/dates'
import { formatPhone } from '../../domain/identity'
import { errorMessage, MESSAGES } from '../../domain/messages'
import { useRemoveWalkIn, useRoster, useSaveAttendance } from '../../queries/adminQueries'
import { useModalityLookup } from '../../queries/useModalityLookup'
import { initials, joinMeta } from '../../shared/format'
import { accentStyle } from '../../shared/ui/accent'
import { LoadError, Loading } from '../../shared/ui/QueryStatus'
import { useToast } from '../../shared/ui/toastContext'
import { AddPersonSheet } from './AddPersonSheet'
import { BookingActionsSheet } from './MoveBookingSheet'
import { SessionManageSheet } from './SessionManageSheet'
import './AttendanceScreen.css'

type RosterTab = 'all' | 'here' | 'miss'

interface AttendanceScreenProps {
  session: AdminSession
  now: Date
  /** Admin pode cancelar reservas, mover alunos e gerenciar a aula; professor só faz a chamada. */
  isAdmin: boolean
  onBack: () => void
}

/**
 * Tela 2 do mock: lista de chamada (RN-18) e presença (RN-19).
 * As marcações ficam num rascunho local até "Salvar chamada".
 */
export function AttendanceScreen({ session, now, isAdmin, onBack }: AttendanceScreenProps) {
  const modality = useModalityLookup()(session.modalityId)
  const toast = useToast()
  const rosterQuery = useRoster(session.id)
  const save = useSaveAttendance()
  const remove = useRemoveWalkIn()
  const listRef = useRef<HTMLDivElement>(null)

  const [draft, setDraft] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [tab, setTab] = useState<RosterTab>('all')
  const [query, setQuery] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  // Só admin: gerenciar a aula (6.2, 6.4) e ações na reserva de um aluno (7.2, 7.4).
  const [manageOpen, setManageOpen] = useState(false)
  const [actionsFor, setActionsFor] = useState<RosterEntry | null>(null)

  const entries = useMemo(() => sortRoster(rosterQuery.data ?? []), [rosterQuery.data])
  const isPresent = (e: RosterEntry) => draft.get(e.id) ?? e.present
  const presentCount = entries.filter(isPresent).length
  const allPresent = entries.length > 0 && presentCount === entries.length
  const hasUnsaved = entries.some((e) => draft.has(e.id) && draft.get(e.id) !== e.present)
  const free = freeSeats(session.capacity, entries.length)

  const search = query.trim().toLowerCase()
  const visible = entries.filter(
    (e) =>
      (!search || e.fullName.toLowerCase().includes(search)) &&
      (tab === 'all' || (tab === 'here' ? isPresent(e) : !isPresent(e))),
  )

  function toggle(entry: RosterEntry) {
    setDraft((d) => new Map(d).set(entry.id, !isPresent(entry)))
  }

  function toggleAll() {
    setDraft(new Map(entries.map((e) => [e.id, !allPresent])))
  }

  function handleBack() {
    if (hasUnsaved && !window.confirm('Sair sem salvar a chamada?')) return
    onBack()
  }

  function handleSave() {
    const presentIds = entries.filter(isPresent).map((e) => e.id)
    save.mutate(
      { sessionId: session.id, presentIds },
      {
        onSuccess: () => {
          setDraft(new Map())
          toast(MESSAGES.attendanceSaved(presentIds.length, entries.length))
          window.setTimeout(onBack, 700) // como no mock: mostra o aviso e volta
        },
        onError: (error) => toast(errorMessage(error)),
      },
    )
  }

  function handleRemove(entry: RosterEntry) {
    if (!window.confirm(`Remover ${entry.fullName} desta aula?`)) return
    remove.mutate(
      { sessionId: session.id, walkInId: entry.id },
      {
        onSuccess: () => {
          setDraft((d) => {
            const next = new Map(d)
            next.delete(entry.id)
            return next
          })
          toast(MESSAGES.walkInRemoved)
        },
        onError: (error) => toast(errorMessage(error)),
      },
    )
  }

  function handleAdded(name: string) {
    setTab('all')
    setQuery('')
    listRef.current?.scrollTo({ top: 0 })
    toast(MESSAGES.walkInAdded(name))
  }

  return (
    <>
      <div className="adm-dhead" style={accentStyle(modality.color)}>
        <div className="adm-inner">
          <div className="adm-dhead-top">
            <button type="button" className="adm-back" onClick={handleBack}>
              ‹ Agenda
            </button>
            {isAdmin && (
              <button type="button" className="adm-back" onClick={() => setManageOpen(true)}>
                Gerenciar aula
              </button>
            )}
          </div>
          <span className="adm-dtag">{modality.name}</span>
          <h2>
            {formatLongDate(parseIsoDate(session.date))} · {session.time}
          </h2>
          <div className="adm-dmeta">
            {joinMeta(`${session.time} – ${computeEndTime(session.time, session.durationMin)}`, session.room)}
          </div>
          {session.waitlistCount > 0 && (
            <div className="adm-dmeta">
              {session.waitlistCount} na fila de espera
            </div>
          )}
          {session.cancelled && (
            <div className="adm-cancelled" role="status">
              Aula cancelada{session.cancelReason ? `: ${session.cancelReason}` : ''}
            </div>
          )}
        </div>
      </div>

      <div className="adm-progress">
        <div className="adm-inner">
          <div className="adm-progress-row">
            <div>
              <b className="is-brand">{presentCount}</b>
              <small> presentes de {entries.length} na lista</small>
            </div>
            <small>
              {free >= 0 ? (
                `${free} ${free === 1 ? 'vaga livre' : 'vagas livres'}`
              ) : (
                <b className="adm-over">{-free} acima da capacidade</b>
              )}
            </small>
          </div>
          <div className="adm-bar big">
            <span style={{ width: `${entries.length ? Math.round((presentCount / entries.length) * 100) : 0}%` }} />
          </div>
          <div className="adm-tools">
            <input
              className="adm-search"
              type="search"
              placeholder="Buscar aluno..."
              aria-label="Buscar aluno"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="button" className="adm-btn ghost" onClick={toggleAll} disabled={!entries.length}>
              {allPresent ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
          </div>
        </div>
      </div>

      <div className="adm-content" ref={listRef}>
        <div className="adm-inner">
          <div className="adm-tabs" role="tablist">
            <TabButton id="all" current={tab} onSelect={setTab} label={`Todos (${entries.length})`} />
            <TabButton id="here" current={tab} onSelect={setTab} label={`Vieram (${presentCount})`} />
            <TabButton id="miss" current={tab} onSelect={setTab} label={`Faltaram (${entries.length - presentCount})`} />
          </div>

          <div className="adm-list adm-people">
            <button type="button" className="adm-add-btn" onClick={() => setAddOpen(true)}>
              <span aria-hidden="true">+</span>Adicionar pessoa que chegou agora
            </button>

            {rosterQuery.isPending ? (
              <Loading />
            ) : rosterQuery.isError ? (
              <LoadError onRetry={() => void rosterQuery.refetch()} />
            ) : visible.length === 0 ? (
              <div className="adm-empty">
                <div>🔎</div>
                Nenhum aluno nesta lista.
              </div>
            ) : (
              visible.map((entry) => (
                <PersonRow
                  key={entry.id}
                  entry={entry}
                  present={isPresent(entry)}
                  now={now}
                  onToggle={() => toggle(entry)}
                  onRemove={() => handleRemove(entry)}
                  onActions={isAdmin && entry.kind === 'booking' ? () => setActionsFor(entry) : undefined}
                />
              ))
            )}
          </div>
        </div>
      </div>

      <div className="adm-footer">
        <div className="adm-inner">
          <button type="button" className="adm-btn primary" onClick={handleSave} disabled={save.isPending || !rosterQuery.data} aria-busy={save.isPending}>
            Salvar chamada
          </button>
        </div>
      </div>

      {isAdmin && (
        <>
          <SessionManageSheet session={session} open={manageOpen} onClose={() => setManageOpen(false)} />
          <BookingActionsSheet entry={actionsFor} session={session} now={now} onClose={() => setActionsFor(null)} />
        </>
      )}
      <AddPersonSheet session={session} modalityName={modality.name} listed={entries.length} open={addOpen} onClose={() => setAddOpen(false)} onAdded={handleAdded} />
    </>
  )
}

function TabButton({ id, current, label, onSelect }: { id: RosterTab; current: RosterTab; label: string; onSelect: (tab: RosterTab) => void }) {
  return (
    <button type="button" role="tab" aria-selected={id === current} className={id === current ? 'on' : ''} onClick={() => onSelect(id)}>
      {label}
    </button>
  )
}

interface PersonRowProps {
  entry: RosterEntry
  present: boolean
  now: Date
  onToggle: () => void
  onRemove: () => void
  /** Só admin, em reservas: abre as ações (cancelar, mover). */
  onActions?: () => void
}

/** Linha da chamada: toque marca/desmarca presença (RN-19). */
function PersonRow({ entry, present, now, onToggle, onRemove, onActions }: PersonRowProps) {
  const isWalkIn = entry.kind === 'walk_in'
  const phone = entry.phone ? formatPhone(entry.phone) : null
  const meta = isWalkIn
    ? `${entry.walkInType ? WALK_IN_LABELS[entry.walkInType].full : 'Sem reserva'}${phone ? ` · ${phone}` : ''} · adicionado às ${formatClock(entry.createdAt)}`
    : `${entry.planName ?? phone ?? 'Aluno'} · reservou ${formatBookedAgo(entry.createdAt, now)}`

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      onToggle()
    }
  }

  return (
    <div className={`adm-person ${present ? 'here' : ''}`} role="checkbox" aria-checked={present} tabIndex={0} onClick={onToggle} onKeyDown={onKeyDown}>
      <div className="adm-av" style={{ background: avatarColor(entry) }} aria-hidden="true">
        {initials(entry.fullName)}
      </div>
      <div className="adm-pinfo">
        <div className="adm-pname">
          {entry.fullName}
          {isWalkIn && <span className="adm-ptag">sem reserva</span>}
          {/* Reserva de quem marcou "Aula experimental" no primeiro acesso. */}
          {!isWalkIn && entry.walkInType === 'experimental' && <span className="adm-ptag">aula experimental</span>}
        </div>
        <div className="adm-pmeta">{meta}</div>
      </div>
      {isWalkIn && (
        <button
          type="button"
          className="adm-del"
          title="Remover"
          aria-label={`Remover ${entry.fullName}`}
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
        >
          ✕
        </button>
      )}
      {onActions && (
        <button
          type="button"
          className="adm-del"
          title="Ações da reserva"
          aria-label={`Ações da reserva de ${entry.fullName}`}
          onClick={(e) => {
            e.stopPropagation()
            onActions()
          }}
        >
          ⋯
        </button>
      )}
      <div className="adm-check" aria-hidden="true">
        ✓
      </div>
    </div>
  )
}
