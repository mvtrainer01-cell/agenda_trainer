import { BookingError } from '../../domain/errors'
import type { AdminManagementRepository } from '../AdminManagementRepository'

/**
 * Modo mock: a gestão depende das regras do banco (refazer aulas, fila,
 * penalidades), então não é simulada. Toda chamada lança `NOT_SUPPORTED`, e a
 * tela mostra "Disponível só com o banco real (Supabase)".
 */
export function createUnsupportedManagementRepository(): AdminManagementRepository {
  return new Proxy({} as AdminManagementRepository, {
    get: () => () => Promise.reject(new BookingError('NOT_SUPPORTED')),
  })
}
