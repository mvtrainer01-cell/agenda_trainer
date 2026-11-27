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

/** Fuso horário oficial da academia. */
export const APP_TIME_ZONE = 'America/Sao_Paulo'
