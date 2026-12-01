import { useCallback, useState } from 'react'
import type { AdminUser } from '../../data/AdminRepository'
import { ADMIN_POLICY, type AdminSession } from '../../domain/admin'
import { startOfDay, toIsoDate, weekDays } from '../../domain/dates'
import { STAFF_ROLE_LABELS } from '../../domain/management'
import { useAdminRealtimeSync, useAdminSignOut } from '../../queries/adminQueries'
import { useNow } from '../../shared/hooks/useNow'
import { AdminHeader } from './AdminHeader'
import { AdminHome, type AdminHomeView } from './AdminHome'
import { AttendanceScreen } from './AttendanceScreen'
import { ManagementArea } from './management/ManagementArea'
import { StudentsScreen } from './management/StudentsScreen'
import './management/management.css'

type AdminTab = 'classes' | 'students' | 'management'

const TABS: readonly { id: AdminTab; icon: string; label: string }[] = [
  { id: 'classes', icon: '📅', label: 'Aulas' },
  { id: 'students', icon: '🧑‍🤝‍🧑', label: 'Alunos' },
  { id: 'management', icon: '⚙️', label: 'Gestão' },
]

/** Dia inicial da semana: hoje, se estiver nela; senão, a segunda. Como no mock. */
function defaultSelectedDay(now: Date, weekOffset: number): string {
  const days = weekDays(startOfDay(now), weekOffset).map(toIsoDate)
  const today = toIsoDate(now)
  return days.includes(today) ? today : (days[0] ?? today)
}

/**
 * Painel da equipe.
 * - Admin: abas Aulas (semana + chamada), Alunos e Gestão.
 * - Professor: só Aulas (o banco também barra a gestão: `assert_admin`).
 */
export function AdminPanel({ me, onExit }: { me: AdminUser; onExit: () => void }) {
  const isAdmin = me.role === 'admin'
  const [tab, setTab] = useState<AdminTab>('classes')
  const signOut = useAdminSignOut()

  function handleSignOut() {
    signOut.mutate(undefined, { onSettled: onExit })
  }

  const signOutButton = (
    <button type="button" className="adm-signout" onClick={handleSignOut} disabled={signOut.isPending}>
      Sair
    </button>
  )
  const badge = STAFF_ROLE_LABELS[me.role].label.toUpperCase()

  return (
    <div className="adm">
      <div className="adm-main">
        {/* Aulas fica montada para não perder a semana/dia escolhidos ao trocar de aba. */}
        <div className="adm-pane" hidden={tab !== 'classes'}>
          <ClassesPane headerAction={signOutButton} badge={badge} isAdmin={isAdmin} />
        </div>
        {isAdmin && tab === 'students' && (
          <div className="adm-pane">
            <StudentsScreen />
          </div>
        )}
        {isAdmin && tab === 'management' && (
          <div className="adm-pane">
            <ManagementArea headerAction={signOutButton} />
          </div>
        )}
      </div>

      {isAdmin && (
        <nav className="mg-tabs" aria-label="Seções do painel">
          {TABS.map((t) => (
            <button key={t.id} type="button" className={`mg-tab ${tab === t.id ? 'on' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
              <span aria-hidden="true">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}

/**
 * Aba "Aulas", como no mock:
 * 1. Aulas e presenças (semana, resumo do dia, filtros, aulas);
 * 2. Lista de chamada da aula (desliza por cima da primeira).
 */
function ClassesPane({ headerAction, badge, isAdmin }: { headerAction: React.ReactNode; badge: string; isAdmin: boolean }) {
  const now = useNow()
  useAdminRealtimeSync(true)

  const [view, setView] = useState<AdminHomeView>(() => ({ weekOffset: 0, selectedDate: defaultSelectedDay(now, 0), filter: 'all' }))
  // A chamada continua montada durante a animação de saída.
  const [detail, setDetail] = useState<{ session: AdminSession | null; open: boolean }>({ session: null, open: false })

  const changeWeek = useCallback(
    (delta: number) =>
      setView((v) => {
        const weekOffset = Math.min(ADMIN_POLICY.maxWeekOffset, Math.max(ADMIN_POLICY.minWeekOffset, v.weekOffset + delta))
        return { weekOffset, selectedDate: defaultSelectedDay(now, weekOffset), filter: 'all' }
      }),
    [now],
  )

  return (
    <>
      <div className={`adm-screen ${detail.open ? 'pushed' : ''}`}>
        <AdminHeader title="Aulas e presenças" action={headerAction} badge={badge} />
        <AdminHome
          now={now}
          view={view}
          onSelectDay={(selectedDate) => setView((v) => ({ ...v, selectedDate, filter: 'all' }))}
          onSelectFilter={(filter) => setView((v) => ({ ...v, filter }))}
          onChangeWeek={changeWeek}
          onOpenSession={(session) => setDetail({ session, open: true })}
        />
      </div>

      <div className={`adm-screen adm-detail ${detail.open ? 'show' : ''}`} aria-hidden={!detail.open} inert={!detail.open}>
        {detail.session && (
          <AttendanceScreen
            key={detail.session.id}
            session={detail.session}
            now={now}
            isAdmin={isAdmin}
            onBack={() => setDetail((d) => ({ ...d, open: false }))}
          />
        )}
      </div>
    </>
  )
}
