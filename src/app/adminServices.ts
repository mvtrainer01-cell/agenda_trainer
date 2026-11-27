import { createContext, useContext } from 'react'
import type { AdminServices } from '../data/createAdminServices'

/**
 * Repositório do painel do admin. Fornecido por `features/admin/AdminApp`,
 * que só é carregado quando alguém abre `/admin`.
 */
export const AdminServicesContext = createContext<AdminServices | null>(null)

export function useAdminServices(): AdminServices {
  const services = useContext(AdminServicesContext)
  if (!services) throw new Error('useAdminServices precisa estar dentro de <AdminServicesContext>.')
  return services
}
