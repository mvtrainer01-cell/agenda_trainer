import { useId, type ReactNode } from 'react'
import {
  maskPhone,
  STUDENT_TYPE_LABELS,
  STUDENT_TYPES,
  type IdentityField,
  type StudentIdentity,
} from '../../domain/identity'
import './IdentityFields.css'

interface IdentityFieldsProps {
  value: StudentIdentity
  errors: Partial<Record<IdentityField, string>>
  onChange: (value: StudentIdentity) => void
  /** Primeiro acesso com celular ainda não cadastrado: "Aula experimental" ou "Já sou aluno". */
  askType?: boolean
}

/**
 * Nome e celular pedidos na primeira reserva (o aluno não tem login).
 * O valor é validado por `validateIdentity` (domain/identity.ts) ao confirmar.
 */
export function IdentityFields({ value, errors, onChange, askType = false }: IdentityFieldsProps) {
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
            maxLength={16} /* "(11) 98765-4321" tem 15; a máscara corta o excesso */
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: maskPhone(e.target.value) })}
          />
        )}
      </Field>

      {askType && <StudentTypeChoice value={value} error={errors.studentType} onChange={onChange} />}

      <small className="identity-hint">Fica salvo neste aparelho para as próximas reservas.</small>
    </fieldset>
  )
}

/** Duas opções lado a lado; só uma pode ficar marcada. */
function StudentTypeChoice({ value, error, onChange }: { value: StudentIdentity; error?: string; onChange: (value: StudentIdentity) => void }) {
  const id = useId()
  const errorId = `${id}-error`
  return (
    <div className="identity-type">
      <div
        className={`identity-type-options${error ? ' has-error' : ''}`}
        role="radiogroup"
        aria-label="Primeira vez aqui?"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      >
        {STUDENT_TYPES.map((type) => (
          <label key={type} className={`identity-type-option${value.studentType === type ? ' on' : ''}`}>
            <input
              type="radio"
              name={id}
              value={type}
              checked={value.studentType === type}
              onChange={() => onChange({ ...value, studentType: type })}
            />
            <span className="identity-type-box" aria-hidden="true" />
            {STUDENT_TYPE_LABELS[type]}
          </label>
        ))}
      </div>
      {error && (
        <span id={errorId} className="identity-error">
          {error}
        </span>
      )}
    </div>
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
