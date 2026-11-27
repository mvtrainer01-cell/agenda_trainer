import type { AppServices } from '../createServices'
import { getSupabaseClient } from './client'
import { createSupabaseAgendaRepository } from './supabaseAgendaRepository'

/** Carregado sob demanda (import dinâmico): o mock não baixa a lib do Supabase. */
export function createSupabaseServices(): AppServices {
  return { repository: createSupabaseAgendaRepository(getSupabaseClient()) }
}
