import { AdminEntryButton } from './AdminEntryButton'
import { BrandLogo } from './BrandLogo'
import { NavButtons } from './NavButtons'
import type { NavProps } from './tabs'
import './TopBar.css'

interface TopBarProps {
  nav?: NavProps
  greeting?: string
  initials?: string
}

/** Barra do topo no layout de site (computador): abas, logo ao centro e aluno. */
export function TopBar({ nav, greeting, initials }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        {nav && (
          <nav className="topnav" aria-label="Navegação principal">
            <NavButtons {...nav} />
          </nav>
        )}
        <BrandLogo height={54} className="topbar-logo" />
        <div className="topbar-user">
          <AdminEntryButton />
          {greeting && <span>{greeting}</span>}
          {initials && (
            <span className="topbar-avatar" aria-hidden="true">
              {initials}
            </span>
          )}
        </div>
      </div>
    </header>
  )
}
