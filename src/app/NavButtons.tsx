import type { ReactNode } from 'react'
import { CalendarIcon, CheckCircleIcon, UserIcon } from '../shared/ui/icons'
import { TAB_LABELS, TAB_ORDER, type NavProps, type Tab } from './tabs'

const TAB_ICONS: Record<Tab, ReactNode> = {
  agenda: <CalendarIcon />,
  mine: <CheckCircleIcon />,
  profile: <UserIcon />,
}

/** Botões das abas. Usados na barra inferior (celular) e na barra do topo (site). */
export function NavButtons({ current, onChange, upcomingCount }: NavProps) {
  return TAB_ORDER.map((tab) => (
    <button key={tab} type="button" className={current === tab ? 'on' : ''} aria-current={current === tab ? 'page' : undefined} onClick={() => onChange(tab)}>
      {TAB_ICONS[tab]}
      {TAB_LABELS[tab]}
      {tab === 'mine' && upcomingCount > 0 && (
        <span className="badge" aria-label={`${upcomingCount} reservas futuras`}>
          {upcomingCount}
        </span>
      )}
    </button>
  ))
}
