import { useEffect, useRef, useState, type FormEvent } from 'react'
import { validateWalkIn, WALK_IN_LABELS, WALK_IN_TYPES, type AdminSession, type WalkInType } from '../../domain/admin'
import { formatLongDate, parseIsoDate } from '../../domain/dates'
import { errorMessage, MESSAGES } from '../../domain/messages'
import { useAddWalkIn } from '../../queries/adminQueries'
import { BottomSheet } from '../../shared/ui/BottomSheet'
import { useToast } from '../../shared/ui/toastContext'
import './AddPersonSheet.css'

interface AddPersonSheetProps {
  session: AdminSession
  modalityName: string
  /** Pessoas já na lista (para o aviso de capacidade, RN-21). */
  listed: number
  open: boolean
  onClose: () => void
  onAdded: (name: string) => void
}

/** Mock: "Adicionar pessoa" (RN-20). Pode passar da capacidade, com aviso (RN-21). */
export function AddPersonSheet({ session, modalityName, listed, open, onClose, onAdded }: AddPersonSheetProps) {
  // Nova "rodada" a cada abertura: o formulário recomeça limpo (como no mock),
  // mas continua visível enquanto o painel desce ao fechar.
  const [round, setRound] = useState(0)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setRound((r) => r + 1)
  }

  return (
    <BottomSheet open={open} onClose={onClose} label="Adicionar pessoa">
      {round > 0 && (
        <AddPersonForm key={round} session={session} modalityName={modalityName} listed={listed} onClose={onClose} onAdded={onAdded} />
      )}
    </BottomSheet>
  )
}

function AddPersonForm({ session, modalityName, listed, onClose, onAdded }: Omit<AddPersonSheetProps, 'open'>) {
  const toast = useToast()
  const add = useAddWalkIn()
  const nameRef = useRef<HTMLInputElement>(null)
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [type, setType] = useState<WalkInType>('avulso')
  const [present, setPresent] = useState(true)
  const [error, setError] = useState<'fullName' | 'phone' | null>(null)

  // Foco no nome depois da animação de subida (250ms no mock).
  useEffect(() => {
    const timer = window.setTimeout(() => nameRef.current?.focus(), 250)
    return () => window.clearTimeout(timer)
  }, [])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = validateWalkIn({ fullName, phone, type, present })
    if (!result.ok) {
      setError(result.error)
      toast(result.error === 'fullName' ? MESSAGES.walkInNameRequired : MESSAGES.walkInPhoneInvalid)
      if (result.error === 'fullName') nameRef.current?.focus()
      return
    }
    add.mutate(
      { sessionId: session.id, input: result.value },
      {
        onSuccess: () => {
          onClose()
          onAdded(result.value.fullName)
        },
        onError: (err) => toast(errorMessage(err)),
      },
    )
  }

  return (
    <form className="adm-add" onSubmit={handleSubmit} noValidate>
      <h3>Adicionar pessoa</h3>
      <div className="adm-add-sub">
        {modalityName} · {formatLongDate(parseIsoDate(session.date))} às {session.time}
      </div>

      <label className="adm-add-lbl" htmlFor="adm-f-name">
        Nome completo *
      </label>
      <input
        ref={nameRef}
        id="adm-f-name"
        type="text"
        placeholder="Ex.: Carlos Henrique"
        autoComplete="off"
        maxLength={80}
        className={error === 'fullName' ? 'err' : ''}
        aria-invalid={error === 'fullName'}
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
      />

      <label className="adm-add-lbl" htmlFor="adm-f-phone">
        Telefone (opcional)
      </label>
      <input
        id="adm-f-phone"
        type="tel"
        inputMode="tel"
        placeholder="(31) 99999-9999"
        autoComplete="off"
        maxLength={20}
        className={error === 'phone' ? 'err' : ''}
        aria-invalid={error === 'phone'}
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
      />

      <span className="adm-add-lbl">Tipo</span>
      <div className="adm-types" role="radiogroup" aria-label="Tipo">
        {WALK_IN_TYPES.map((t) => (
          <button key={t} type="button" role="radio" aria-checked={t === type} className={t === type ? 'on' : ''} onClick={() => setType(t)}>
            {WALK_IN_LABELS[t].short}
          </button>
        ))}
      </div>

      <label className="adm-toggle">
        <input type="checkbox" checked={present} onChange={(e) => setPresent(e.target.checked)} /> Já marcar como presente
      </label>

      {listed >= session.capacity && <div className="adm-cap-warn">{MESSAGES.aboveCapacity(listed, session.capacity)}</div>}

      <div className="adm-add-actions">
        <button type="button" className="adm-btn ghost" onClick={onClose}>
          Cancelar
        </button>
        <button type="submit" className="adm-btn primary" disabled={add.isPending} aria-busy={add.isPending}>
          Adicionar
        </button>
      </div>
    </form>
  )
}
