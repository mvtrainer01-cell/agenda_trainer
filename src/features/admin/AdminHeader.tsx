import type { ReactNode } from 'react'

interface AdminHeaderProps {
  title: string
  action?: ReactNode
  /** Mostra "‹" à esquerda (telas de gestão). */
  onBack?: () => void
  /** Selo do papel de quem está logado. */
  badge?: string
}

/** Cabeçalho preto do painel (mock: "Painel do administrador" + selo ADMIN). */
export function AdminHeader({ title, action, onBack, badge = 'ADMIN' }: AdminHeaderProps) {
  return (
    <header className="adm-header">
      <div className="adm-inner adm-header-top">
        {onBack && (
          <button type="button" className="adm-hback" onClick={onBack} aria-label="Voltar">
            ‹
          </button>
        )}
        <div className="adm-htext">
          <div className="adm-hello">Painel do administrador</div>
          <h1>{title}</h1>
        </div>
        <div className="adm-header-actions">
          {action}
          <span className="adm-pill">{badge}</span>
        </div>
      </div>
    </header>
  )
}
