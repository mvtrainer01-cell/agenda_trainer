/**
 * Ponto único que escolhe a fonte de dados do PAINEL DO ADMIN (mock ou
 * Supabase), igual a `createServices.ts` faz para o app do aluno.
 * Só é carregado quando alguém abre a área do admin (import dinâmico).
 */
import { env } from '../config/env'
import type { AdminManagementRepository } from './AdminManagementRepository'
import type { AdminRepository } from './AdminRepository'
import { safeLocalStorage } from './createServices'

export interface AdminServices {
  /** Login, aulas e chamada (admin e professor). */
  admin: AdminRepository
  /** Gestão (só admin): equipe, locais, grade, alunos, regras, relatórios. */
  management: AdminManagementRepository
}

export async function createAdminServices(): Promise<AdminServices> {
  if (env.dataSource === 'supabase') {
    const [{ getSupabaseAdminClient }, { createSupabaseAdminRepository }, { createSupabaseManagementRepository }] = await Promise.all([
      import('./supabase/client'),
      import('./supabase/supabaseAdminRepository'),
      import('./supabase/supabaseManagementRepository'),
    ])
    const client = getSupabaseAdminClient()
    return { admin: createSupabaseAdminRepository(client), management: createSupabaseManagementRepository(client) }
  }
  const [{ createMockAdminRepository }, { createUnsupportedManagementRepository }] = await Promise.all([
    import('./mock/mockAdminRepository'),
    import('./mock/unsupportedManagementRepository'),
  ])
  return { admin: createMockAdminRepository({ storage: safeLocalStorage() }), management: createUnsupportedManagementRepository() }
}
