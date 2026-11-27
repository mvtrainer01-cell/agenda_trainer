import type { ReactNode } from 'react'

/** Cabeçalho preto do painel (mock: "Painel do administrador" + selo ADMIN). */
export function AdminHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <header className="adm-header">
      <div className="adm-inner adm-header-top">
        <div>
          <div className="adm-hello">Painel do administrador</div>
          <h1>{title}</h1>
        </div>
        <div className="adm-header-actions">
          {action}
          <span className="adm-pill">ADMIN</span>
        </div>
      </div>
    </header>
  )
}
