/**
 * Parâmetros das regras de agendamento.
 *
 * Os mesmos valores existem no banco (supabase/migrations). Se algum mudar,
 * altere nos dois lugares. Ver "Pontos em aberto" na documentação: esses
 * valores podem passar a ser configuráveis pelo admin.
 */
export const BOOKING_POLICY = {
  /** RN-14: cancelamento permitido só com MAIS de 2h para o início. */
  cancelDeadlineHours: 2,
  /** RN-06: semana atual + próxima. */
  visibleWeeks: 2,
  /** Segunda a sábado (domingo fechado). */
  daysPerWeek: 6,
  /** RN-12: com 3 vagas ou menos, o número aparece em destaque. */
  lowSeatsThreshold: 3,
} as const

/**
 * Regras que o admin ajusta em Gestão → Regras (tabela `app_settings`).
 * O app do aluno lê com `get_public_settings`; o banco aplica as mesmas.
 */
export interface PublicSettings {
  /** RN-14 configurável. */
  cancelDeadlineHours: number
  /** RN-06 configurável (semanas visíveis a partir da atual). */
  bookingWindowWeeks: number
  /** Reservas fecham X minutos antes do início (0 = até o início). */
  bookingCutoffMinutes: number
  showCoach: boolean
  waitlistEnabled: boolean
  /** Aviso no topo da agenda, ou `null`. */
  announcement: string | null
}

/** Valores enquanto as regras não carregam (os mesmos padrões do banco). */
export const DEFAULT_SETTINGS: PublicSettings = {
  cancelDeadlineHours: BOOKING_POLICY.cancelDeadlineHours,
  bookingWindowWeeks: BOOKING_POLICY.visibleWeeks,
  bookingCutoffMinutes: 0,
  showCoach: false,
  waitlistEnabled: false,
  announcement: null,
}

/** Fuso horário oficial da academia. */
export const APP_TIME_ZONE = 'America/Sao_Paulo'
