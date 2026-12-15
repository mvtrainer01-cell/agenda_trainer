import { useEffect, useState } from 'react'
import { AdminServicesContext } from '../../app/adminServices'
import { createAdminServices, type AdminServices } from '../../data/createAdminServices'
import { useAdminMe } from '../../queries/adminQueries'
import { LoadError, Loading } from '../../shared/ui/QueryStatus'
import { AdminHeader } from './AdminHeader'
import { AdminLogin } from './AdminLogin'
import { AdminPanel } from './AdminPanel'
import './AdminApp.css'

/**
 * Área do administrador (`/admin`). Carregada sob demanda: o código do painel
 * não pesa no app do aluno. O admin é o único usuário com login.
 */
export default function AdminApp({ onExit }: { onExit: () => void }) {
  const [services, setServices] = useState<AdminServices | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    createAdminServices().then(
      (created) => active && setServices(created),
      () => active && setFailed(true),
    )
    return () => {
      active = false
    }
  }, [])

  if (!services) {
    return (
      <div className="adm">
        <AdminHeader title="Aulas e presenças" />
        {failed ? <LoadError onRetry={() => window.location.reload()} /> : <Loading />}
      </div>
    )
  }

  return (
    <AdminServicesContext value={services}>
      <AdminGate onExit={onExit} />
    </AdminServicesContext>
  )
}

/** Sem admin logado: tela de login. Com admin: painel. */
function AdminGate({ onExit }: { onExit: () => void }) {
  const me = useAdminMe()

  // Já entrou: uma falha numa nova checagem (rede) não tira o admin do painel.
  if (me.data) return <AdminPanel me={me.data} onExit={onExit} />
  if (me.isPending) {
    return (
      <div className="adm">
        <AdminHeader title="Aulas e presenças" />
        <Loading />
      </div>
    )
  }
  if (me.isError) {
    return (
      <div className="adm">
        <AdminHeader title="Aulas e presenças" />
        <LoadError onRetry={() => void me.refetch()} />
      </div>
    )
  }
  return <AdminLogin onExit={onExit} />
}
