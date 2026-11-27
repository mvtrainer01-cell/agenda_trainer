/**
 * Leitura e validação das variáveis de ambiente (ver `.env.example`).
 * Falha cedo, com mensagem clara, se a configuração estiver incompleta.
 */
export type DataSource = 'mock' | 'supabase'

interface AppEnv {
  dataSource: DataSource
  supabaseUrl: string
  supabasePublishableKey: string
}

function readEnv(): AppEnv {
  const dataSource = import.meta.env.VITE_DATA_SOURCE ?? 'mock'
  if (dataSource !== 'mock' && dataSource !== 'supabase') {
    throw new Error(`VITE_DATA_SOURCE inválido: "${dataSource}". Use "mock" ou "supabase".`)
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL ?? ''
  const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
  if (dataSource === 'supabase' && (!supabaseUrl || !supabasePublishableKey)) {
    throw new Error('VITE_DATA_SOURCE=supabase exige VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.')
  }

  return { dataSource, supabaseUrl, supabasePublishableKey }
}

export const env: AppEnv = readEnv()
