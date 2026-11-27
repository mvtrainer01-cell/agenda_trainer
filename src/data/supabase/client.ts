import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { env } from '../../config/env'

let client: SupabaseClient | null = null

/**
 * Cliente único do Supabase (criado só quando o app usa o Supabase).
 *
 * O aluno não faz login: na primeira reserva o app cria uma sessão anônima,
 * que fica salva no aparelho (`persistSession`) e identifica o aluno dali em diante.
 */
export function getSupabaseClient(): SupabaseClient {
  client ??= createClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  })
  return client
}
