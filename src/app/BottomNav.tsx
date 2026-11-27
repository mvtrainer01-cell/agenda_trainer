import { NavButtons } from './NavButtons'
import type { NavProps } from './tabs'
import './BottomNav.css'

/** Barra de abas inferior (layout celular). */
export function BottomNav(props: NavProps) {
  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      <NavButtons {...props} />
    </nav>
  )
}
