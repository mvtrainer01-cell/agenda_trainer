import { useCallback, useMemo, useRef, useState } from 'react'
import { splitBookings } from '../domain/rules'
import { AgendaScreen } from '../features/agenda/AgendaScreen'
import { useAgendaView } from '../features/agenda/useAgendaView'
import { ClassSheet } from '../features/booking/ClassSheet'
import { MyClassesScreen } from '../features/my-classes/MyClassesScreen'
import { ProfileScreen } from '../features/profile/ProfileScreen'
import { useMyBookings, useRealtimeAgendaSync, useStudent } from '../queries/agendaQueries'
import { firstName, initials } from '../shared/format'
import { useMediaQuery } from '../shared/hooks/useMediaQuery'
import { useNow } from '../shared/hooks/useNow'
import { ToastProvider } from '../shared/ui/Toast'
import { AppShell } from './AppShell'
import { DESKTOP_MEDIA_QUERY, TAB_TITLES, type Tab } from './tabs'

/**
 * Raiz visual. O aluno não faz login: a agenda abre direto, e nome e celular
 * são pedidos só na primeira reserva (ClassSheet).
 */
export function App() {
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY)
  const now = useNow()

  return (
    <div className="app">
      <ToastProvider>
        <StudentApp now={now} isDesktop={isDesktop} />
      </ToastProvider>
    </div>
  )
}

/** Três abas + painel de reserva. */
function StudentApp({ now, isDesktop }: { now: Date; isDesktop: boolean }) {
  const [tab, setTab] = useState<Tab>('agenda')
  const [sheet, setSheet] = useState<{ sessionId: string | null; open: boolean }>({ sessionId: null, open: false })
  const agendaView = useAgendaView()
  const contentRef = useRef<HTMLElement>(null)

  const { data: student } = useStudent()
  const { data: bookings } = useMyBookings()
  useRealtimeAgendaSync()

  const upcomingCount = useMemo(() => (bookings ? splitBookings(bookings, now).upcoming.length : 0), [bookings, now])

  const goToTab = useCallback((next: Tab) => {
    setTab(next)
    contentRef.current?.scrollTo({ top: 0 })
  }, [])

  const openClass = useCallback((sessionId: string) => setSheet({ sessionId, open: true }), [])
  const closeSheet = useCallback(() => setSheet((s) => ({ ...s, open: false })), [])

  return (
    <>
      <AppShell
        isDesktop={isDesktop}
        hello={student ? `Olá, ${firstName(student.fullName)} 👋` : 'Olá 👋'}
        title={TAB_TITLES[tab]}
        nav={{ current: tab, onChange: goToTab, upcomingCount }}
        initials={student ? initials(student.fullName) : undefined}
        contentRef={contentRef}
      >
        {tab === 'agenda' && (
          <AgendaScreen
            now={now}
            view={agendaView.state}
            onSelectDay={agendaView.selectDay}
            onSelectFilter={agendaView.selectFilter}
            onChangeWeek={agendaView.changeWeek}
            onOpenClass={openClass}
          />
        )}
        {tab === 'mine' && <MyClassesScreen now={now} onOpenClass={openClass} onGoToAgenda={() => goToTab('agenda')} />}
        {tab === 'profile' && <ProfileScreen now={now} />}
      </AppShell>

      <ClassSheet sessionId={sheet.sessionId} open={sheet.open} now={now} onClose={closeSheet} />
    </>
  )
}
