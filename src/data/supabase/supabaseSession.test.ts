import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { createSupabaseAdminRepository } from './supabaseAdminRepository'
import { createSupabaseAgendaRepository } from './supabaseAgendaRepository'

/** Cliente falso: só o `getSession` importa aqui. */
function fakeClient(getSessionResult: unknown): SupabaseClient {
  return {
    auth: { getSession: async () => getSessionResult },
    rpc: async () => ({ data: null, error: null }),
  } as unknown as SupabaseClient
}

const refreshFailed = { data: { session: null }, error: new Error('Failed to fetch') }
const noSession = { data: { session: null }, error: null }

describe('sessão do Supabase com falha de rede na renovação', () => {
  it('admin: lança erro em vez de devolver null (não manda para o login)', async () => {
    const admin = createSupabaseAdminRepository(fakeClient(refreshFailed))
    await expect(admin.getCurrentAdmin()).rejects.toMatchObject({ code: 'UNKNOWN' })
  })

  it('admin: sem sessão nenhuma continua devolvendo null', async () => {
    const admin = createSupabaseAdminRepository(fakeClient(noSession))
    expect(await admin.getCurrentAdmin()).toBeNull()
  })

  it('aluno: lança erro em vez de parecer não identificado', async () => {
    const agenda = createSupabaseAgendaRepository(fakeClient(refreshFailed))
    await expect(agenda.getStudent()).rejects.toMatchObject({ code: 'UNKNOWN' })
  })
})
