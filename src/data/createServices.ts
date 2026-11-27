/**
 * Ponto único que escolhe a fonte de dados (mock ou Supabase) a partir do
 * `.env`. Nenhuma outra parte do app sabe qual está em uso.
 */
import { env } from '../config/env'
import type { AgendaRepository } from './AgendaRepository'
import { createMockAgendaRepository, type KeyValueStorage } from './mock/mockAgendaRepository'

export interface AppServices {
  repository: AgendaRepository
}

/** localStorage pode lançar erro (modo privado, bloqueado). Cai para memória. */
export function safeLocalStorage(): KeyValueStorage {
  try {
    const probe = '__mv_agenda_probe__'
    window.localStorage.setItem(probe, probe)
    window.localStorage.removeItem(probe)
    return window.localStorage
  } catch {
    const memory = new Map<string, string>()
    return {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
    }
  }
}

export async function createServices(): Promise<AppServices> {
  if (env.dataSource === 'supabase') {
    const { createSupabaseServices } = await import('./supabase/createSupabaseServices')
    return createSupabaseServices()
  }
  return { repository: createMockAgendaRepository({ storage: safeLocalStorage() }) }
}
