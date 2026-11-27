import { useId, type ReactNode } from 'react'
import { formatPhone, normalizePhone, type IdentityField, type StudentIdentity } from '../../domain/identity'
import './IdentityFields.css'

interface IdentityFieldsProps {
  value: StudentIdentity
  errors: Partial<Record<IdentityField, string>>
  onChange: (value: StudentIdentity) => void
}

/**
 * Nome e celular pedidos na primeira reserva (o aluno não tem login).
 * O valor é validado por `validateIdentity` (domain/identity.ts) ao confirmar.
 */
export function IdentityFields({ value, errors, onChange }: IdentityFieldsProps) {
  return (
    <fieldset className="identity">
      <legend>Para reservar, informe seus dados</legend>

      <Field label="Nome completo" error={errors.fullName}>
        {(props) => (
          <input
            {...props}
            type="text"
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={80}
            value={value.fullName}
            onChange={(e) => onChange({ ...value, fullName: e.target.value })}
          />
        )}
      </Field>

      <Field label="Celular com DDD" error={errors.phone}>
        {(props) => (
          <input
            {...props}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            enterKeyHint="done"
            placeholder="(11) 98765-4321"
            maxLength={20}
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
            onBlur={() => onChange({ ...value, phone: formatPhone(normalizePhone(value.phone)) })}
          />
        )}
      </Field>

      <small className="identity-hint">Fica salvo neste aparelho para as próximas reservas.</small>
    </fieldset>
  )
}

interface InputA11yProps {
  id: string
  'aria-invalid': boolean
  'aria-describedby': string | undefined
}

function Field({ label, error, children }: { label: string; error?: string; children: (props: InputA11yProps) => ReactNode }) {
  const id = useId()
  const errorId = `${id}-error`
  return (
    <div className={`identity-field${error ? ' has-error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? errorId : undefined })}
      {error && (
        <span id={errorId} className="identity-error">
          {error}
        </span>
      )}
    </div>
  )
}

/** Quando o aparelho já conhece o aluno: mostra quem está reservando e permite corrigir. */
export function IdentitySummary({ fullName, onEdit }: { fullName: string; onEdit: () => void }) {
  return (
    <div className="identity-summary">
      <span>
        Reservando como <b>{fullName}</b>
      </span>
      <button type="button" className="link-btn" onClick={onEdit}>
        Alterar
      </button>
    </div>
  )
}
