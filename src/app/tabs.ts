export type Tab = 'agenda' | 'mine' | 'profile'

/** Título de cada aba (igual ao mock). */
export const TAB_TITLES: Record<Tab, string> = {
  agenda: 'Agende sua aula',
  mine: 'Minhas aulas',
  profile: 'Meu perfil',
}

/** Rótulo de cada aba na navegação. */
export const TAB_LABELS: Record<Tab, string> = {
  agenda: 'Agenda',
  mine: 'Minhas aulas',
  profile: 'Perfil',
}

export const TAB_ORDER: readonly Tab[] = ['agenda', 'mine', 'profile']

/**
 * A partir desta largura o app vira "site" (navegação no topo, conteúdo
 * centralizado). Abaixo, layout de celular. Mesmo valor em styles/base.css.
 */
export const DESKTOP_MEDIA_QUERY = '(min-width: 900px)'

/** Props de navegação compartilhadas pela barra inferior e pela barra do topo. */
export interface NavProps {
  current: Tab
  onChange: (tab: Tab) => void
  /** Contador de reservas futuras na aba "Minhas aulas". */
  upcomingCount: number
}
