import { useCallback, useState } from 'react'
import { ADMIN_POLICY, type AdminSession } from '../../domain/admin'
import { startOfDay, toIsoDate, weekDays } from '../../domain/dates'
import { useAdminRealtimeSync, useAdminSignOut } from '../../queries/adminQueries'
import { useNow } from '../../shared/hooks/useNow'
import { AdminHeader } from './AdminHeader'
import { AdminHome, type AdminHomeView } from './AdminHome'
import { AttendanceScreen } from './AttendanceScreen'

/** Dia inicial da semana: hoje, se estiver nela; senão, a segunda. Como no mock. */
function defaultSelectedDay(now: Date, weekOffset: number): string {
  const days = weekDays(startOfDay(now), weekOffset).map(toIsoDate)
  const today = toIsoDate(now)
  return days.includes(today) ? today : (days[0] ?? today)
}

/**
 * Painel com duas telas, como no mock:
 * 1. Aulas e presenças (semana, resumo do dia, filtros, aulas);
 * 2. Lista de chamada da aula (desliza por cima da primeira).
 */
export function AdminPanel({ onExit }: { onExit: () => void }) {
  const now = useNow()
  const signOut = useAdminSignOut()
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

  function handleSignOut() {
    signOut.mutate(undefined, { onSettled: onExit })
  }

  return (
    <div className="adm">
      <div className={`adm-screen ${detail.open ? 'pushed' : ''}`}>
        <AdminHeader
          title="Aulas e presenças"
          action={
            <button type="button" className="adm-signout" onClick={handleSignOut} disabled={signOut.isPending}>
              Sair
            </button>
          }
        />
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
            onBack={() => setDetail((d) => ({ ...d, open: false }))}
          />
        )}
      </div>
    </div>
  )
}
