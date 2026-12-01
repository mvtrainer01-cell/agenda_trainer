import { useState, type ReactNode } from 'react'
import { AdminHeader } from '../AdminHeader'
import { AnnouncementScreen } from './AnnouncementScreen'
import { AuditScreen } from './AuditScreen'
import { ExceptionsScreen } from './ExceptionsScreen'
import { LocationsScreen } from './LocationsScreen'
import { ModalitiesScreen } from './ModalitiesScreen'
import { ReportsScreen } from './ReportsScreen'
import { ScheduleScreen } from './ScheduleScreen'
import { SettingsScreen } from './SettingsScreen'
import { StaffScreen } from './StaffScreen'
import { SectionTitle } from './ui'

export type ManagementScreenId =
  | 'staff'
  | 'locations'
  | 'modalities'
  | 'schedule'
  | 'exceptions'
  | 'settings'
  | 'reports'
  | 'announcement'
  | 'audit'

interface Tile {
  id: ManagementScreenId
  icon: string
  title: string
  description: string
}

const STRUCTURE: readonly Tile[] = [
  { id: 'staff', icon: '👥', title: 'Equipe', description: 'Professores e acessos ao painel' },
  { id: 'locations', icon: '📍', title: 'Locais', description: 'Onde as aulas acontecem' },
  { id: 'modalities', icon: '🏷️', title: 'Modalidades', description: 'Cor, vagas, duração' },
  { id: 'schedule', icon: '🗓️', title: 'Grade semanal', description: 'Horários fixos de cada dia' },
]

const OPERATION: readonly Tile[] = [
  { id: 'exceptions', icon: '⛔', title: 'Feriados e exceções', description: 'Fechar dia, cancelar ou criar aula' },
  { id: 'settings', icon: '⚙️', title: 'Regras', description: 'Prazos, janela, fila, faltas' },
  { id: 'announcement', icon: '📢', title: 'Aviso no app', description: 'Mensagem no topo da agenda' },
  { id: 'reports', icon: '📊', title: 'Relatórios', description: 'Ocupação, presença e planilha' },
  { id: 'audit', icon: '🕘', title: 'Histórico', description: 'Quem alterou o quê' },
]

/** Telas de gestão. Cada uma recebe `onBack` para voltar ao menu. */
const SCREENS: Record<ManagementScreenId, (props: { onBack: () => void }) => ReactNode> = {
  staff: StaffScreen,
  locations: LocationsScreen,
  modalities: ModalitiesScreen,
  schedule: ScheduleScreen,
  exceptions: ExceptionsScreen,
  settings: SettingsScreen,
  reports: ReportsScreen,
  announcement: AnnouncementScreen,
  audit: AuditScreen,
}

/** Aba "Gestão": menu (hub) e a tela escolhida. Só para admin. */
export function ManagementArea({ headerAction }: { headerAction: ReactNode }) {
  const [screen, setScreen] = useState<ManagementScreenId | null>(null)

  if (screen) {
    const Screen = SCREENS[screen]
    return <Screen onBack={() => setScreen(null)} />
  }

  const tiles = (list: readonly Tile[]) => (
    <div className="mg-grid">
      {list.map((t) => (
        <button key={t.id} type="button" className="mg-tile" onClick={() => setScreen(t.id)}>
          <div className="ic" aria-hidden="true">
            {t.icon}
          </div>
          <b>{t.title}</b>
          <small>{t.description}</small>
        </button>
      ))}
    </div>
  )

  return (
    <div className="adm">
      <AdminHeader title="Gestão" action={headerAction} />
      <div className="adm-content">
        <div className="adm-inner mg-body">
          <SectionTitle>Estrutura da academia</SectionTitle>
          {tiles(STRUCTURE)}
          <SectionTitle>Operação</SectionTitle>
          {tiles(OPERATION)}
        </div>
      </div>
    </div>
  )
}
