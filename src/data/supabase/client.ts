import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from '../../config/env'

let studentClient: SupabaseClient | null = null
let adminClient: SupabaseClient | null = null

/**
 * Cliente do app do aluno (criado só quando o app usa o Supabase).
 *
 * O aluno não faz login: na primeira reserva o app cria uma sessão anônima,
 * que fica salva no aparelho (`persistSession`) e identifica o aluno dali em diante.
 */
export function getSupabaseClient(): SupabaseClient {
  studentClient ??= createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  })
  return studentClient
}

/**
 * Cliente do painel do admin, com sessão guardada em OUTRA chave.
 * Assim, o login do admin num aparelho não apaga a sessão anônima do aluno
 * (e vice-versa).
 */
export function getSupabaseAdminClient(): SupabaseClient {
  adminClient ??= createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'mv-agenda-admin-auth' },
  })
  return adminClient
}
