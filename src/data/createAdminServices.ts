/**
 * Ponto único que escolhe a fonte de dados do PAINEL DO ADMIN (mock ou
 * Supabase), igual a `createServices.ts` faz para o app do aluno.
 * Só é carregado quando alguém abre a área do admin (import dinâmico).
 */
import { env } from '../config/env'
import type { AdminRepository } from './AdminRepository'
import { safeLocalStorage } from './createServices'

export interface AdminServices {
  admin: AdminRepository
}

export async function createAdminServices(): Promise<AdminServices> {
  if (env.dataSource === 'supabase') {
    const [{ getSupabaseAdminClient }, { createSupabaseAdminRepository }] = await Promise.all([
      import('./supabase/client'),
      import('./supabase/supabaseAdminRepository'),
    ])
    return { admin: createSupabaseAdminRepository(getSupabaseAdminClient()) }
  }
  const { createMockAdminRepository } = await import('./mock/mockAdminRepository')
  return { admin: createMockAdminRepository({ storage: safeLocalStorage() }) }
}
