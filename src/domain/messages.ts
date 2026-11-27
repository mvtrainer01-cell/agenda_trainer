import { BookingError, type BookingErrorCode } from './errors'

/** Mensagens do sistema (seção "Mensagens do sistema" das regras). */
export const MESSAGES = {
  bookingConfirmed: (modality: string, time: string) => `✅ Aula reservada! ${modality} às ${time}`,
  bookingCancelled: 'Reserva cancelada. A vaga foi liberada.',
  cancelDeadlinePassed: 'Prazo de cancelamento encerrado (menos de 2h para o início).',
  identityForgotten: 'Pronto. Na próxima reserva, informe seu nome e celular.',
} as const

const ERROR_MESSAGES: Record<BookingErrorCode, string> = {
  NOT_AUTHENTICATED: 'Não foi possível identificar este aparelho. Tente novamente.',
  CLASS_NOT_FOUND: 'Aula não encontrada.',
  OUT_OF_WINDOW: 'Só é possível reservar aulas desta semana e da próxima.',
  CLASS_STARTED: 'Esta aula já começou e não aceita novas reservas.',
  ALREADY_BOOKED: 'Você já reservou esta aula.',
  CLASS_FULL: 'Aula lotada. Não há mais vagas.',
  BOOKING_NOT_FOUND: 'Reserva não encontrada.',
  CANCEL_DEADLINE_PASSED: MESSAGES.cancelDeadlinePassed,
  IDENTITY_REQUIRED: 'Informe seu nome e celular para reservar.',
  INVALID_NAME: 'Informe seu nome.',
  INVALID_PHONE: 'Celular inválido. Use DDD + número.',
  UNKNOWN: 'Algo deu errado. Tente novamente.',
}

export function errorMessage(error: unknown): string {
  return error instanceof BookingError ? ERROR_MESSAGES[error.code] : ERROR_MESSAGES.UNKNOWN
}
