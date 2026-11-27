import { createContext, useContext } from 'react'
import type { AppServices } from '../data/createServices'

/**
 * Repositório e autenticação disponíveis para toda a árvore.
 * Fornecido em `main.tsx` com `<ServicesContext value={...}>` — em testes,
 * basta fornecer implementações falsas.
 */
export const ServicesContext = createContext<AppServices | null>(null)

export function useServices(): AppServices {
  const services = useContext(ServicesContext)
  if (!services) throw new Error('useServices precisa estar dentro de <ServicesContext>.')
  return services
}
