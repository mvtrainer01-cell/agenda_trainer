/**
 * Grade do mock "Agenda academia".
 *
 * RN-04: professores, capacidades e horários são EXEMPLOS e serão trocados
 * pela grade real. No Supabase, estes dados ficam nas tabelas `modalities` e
 * `schedule_templates` (ver supabase/seed.sql), não no código.
 */
import type { Modality, ModalityId, TimeOfDay } from '../../domain/types'

export interface MockModality extends Modality {
  capacity: number
  coach: string
  room: string
  durationMin: number
}

export const MOCK_MODALITIES: Record<ModalityId, MockModality> = {
  func: { id: 'func', name: 'Funcional', color: '#22c55e', sortOrder: 1, capacity: 15, coach: 'Prof. Ana', room: 'Sala Funcional', durationMin: 50 },
  musc: { id: 'musc', name: 'Musculação', color: '#0a0a0a', sortOrder: 2, capacity: 20, coach: 'Prof. Bruno', room: 'Salão de pesos', durationMin: 60 },
  hib: { id: 'hib', name: 'Híbrido', color: '#15803d', sortOrder: 3, capacity: 12, coach: 'Prof. Carla', room: 'Salão + Funcional', durationMin: 60 },
  hiit: { id: 'hiit', name: 'HIIT', color: '#65a30d', sortOrder: 4, capacity: 16, coach: 'Prof. Diego', room: 'Sala Funcional', durationMin: 45 },
}

type GridEntry = readonly [TimeOfDay, ModalityId]

const WEEKDAY_GRID: readonly GridEntry[] = [
  ['06:00', 'musc'],
  ['07:00', 'func'],
  ['08:00', 'hib'],
  ['12:00', 'musc'],
  ['17:00', 'func'],
  ['18:00', 'hib'],
  ['19:00', 'musc'],
  ['20:00', 'func'],
]

const SATURDAY_GRID: readonly GridEntry[] = [
  ['08:00', 'hiit'],
  ['09:00', 'hiit'],
  ['10:00', 'hiit'],
]

/** Grade do dia da semana (`Date.getDay()`: 0 = domingo, fechado). */
export function gridForWeekday(weekday: number): readonly GridEntry[] {
  if (weekday === 6) return SATURDAY_GRID
  if (weekday >= 1 && weekday <= 5) return WEEKDAY_GRID
  return []
}
