/**
 * Peças comuns das telas de gestão (mockup docs/mockups/admin-gestao.html).
 * Classes com prefixo `mg-` (management.css); botões e campos reaproveitam os
 * do painel (`adm-btn`, `adm-input`, `adm-label`).
 */
import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { errorMessage } from '../../../domain/messages'
import { LoadError, Loading } from '../../../shared/ui/QueryStatus'
import { AdminHeader } from '../AdminHeader'
import './management.css'

/** Tela de gestão: cabeçalho com "voltar" e conteúdo rolável centralizado. */
export function MgmtScreen({ title, onBack, action, children }: { title: string; onBack: () => void; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="adm">
      <AdminHeader title={title} onBack={onBack} action={action} />
      <div className="adm-content">
        <div className="adm-inner mg-body">{children}</div>
      </div>
    </div>
  )
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mg-sec">
      <span>{children}</span>
      {action}
    </div>
  )
}

/** Explicação curta em verde (ou amarelo, para avisos). */
export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return <div className={`mg-note ${tone === 'warn' ? 'warn' : ''}`}>{children}</div>
}

export type BadgeTone = 'dark' | 'green' | 'off' | 'red'
export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return <span className={`mg-badge ${tone}`}>{children}</span>
}

interface ListRowProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Avatar com iniciais, emoji ou bolinha de cor. */
  leading?: ReactNode
  trailing?: ReactNode
  /** Faixa colorida à esquerda (cor da modalidade). */
  accent?: string
  muted?: boolean
  onClick?: () => void
}

/** Linha de lista. Vira botão quando tem `onClick`. */
export function ListRow({ title, subtitle, leading, trailing, accent, muted, onClick }: ListRowProps) {
  const className = `mg-row ${accent ? 'mg-accent' : ''} ${muted ? 'muted' : ''}`
  const style = accent ? ({ '--c': accent } as React.CSSProperties) : undefined
  const content = (
    <>
      {leading}
      <div className="mg-row-main">
        <b>{title}</b>
        {subtitle && <small>{subtitle}</small>}
      </div>
      {trailing ?? (onClick && <span className="mg-chev" aria-hidden="true">›</span>)}
    </>
  )
  return onClick ? (
    <button type="button" className={className} style={style} onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className={className} style={style}>
      {content}
    </div>
  )
}

export function Avatar({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return <div className={`mg-av ${dark ? 'dark' : ''}`}>{children}</div>
}

export function ColorDot({ color }: { color: string }) {
  return <span className="mg-dot" style={{ background: color }} aria-hidden="true" />
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="mg-field">
      <label className="adm-label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <small className="mg-hint">{hint}</small>}
    </div>
  )
}

/** Interruptor liga/desliga acessível. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`mg-switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    />
  )
}

/** Linha de configuração: título, explicação e controle à direita. */
export function SettingRow({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="mg-set">
      <div>
        <b>{title}</b>
        {description && <small>{description}</small>}
      </div>
      {children}
    </div>
  )
}

/** − valor + (de `step` em `step`, com limites). */
export function Stepper({ value, min, max, onChange, format = String, label, step = 1 }: {
  value: number
  min: number
  max: number
  onChange: (value: number) => void
  format?: (value: number) => string
  label: string
  step?: number
}) {
  return (
    <div className="mg-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Diminuir ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        −
      </button>
      <span aria-live="polite">{format(value)}</span>
      <button type="button" aria-label={`Aumentar ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        +
      </button>
    </div>
  )
}

/** Escolha entre poucas opções (chips). */
export function Segmented<T extends string | number>({ options, value, onChange, label }: {
  options: readonly { value: T; label: ReactNode; color?: string }[]
  value: T
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div className="mg-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.color && <i style={{ background: o.color }} aria-hidden="true" />}
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Erro de uma ação (mensagem em português do código do banco). */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null
  return (
    <div className="adm-error" role="alert">
      {errorMessage(error)}
    </div>
  )
}

/** Carregando / erro / conteúdo de uma consulta. */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isPending) return <Loading />
  if (query.isError) {
    return (
      <>
        <FormError error={query.error} />
        <LoadError onRetry={() => void query.refetch()} />
      </>
    )
  }
  return <>{children(query.data)}</>
}

/** Botões no fim de um painel (salvar / cancelar). */
export function SheetActions({ children }: { children: ReactNode }) {
  return <div className="mg-actions">{children}</div>
}
