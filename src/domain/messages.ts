import { BookingError, type BookingErrorCode } from './errors'
import { formatHours } from './management'

/** Mensagens do sistema (seção "Mensagens do sistema" das regras). */
export const MESSAGES = {
  bookingConfirmed: (modality: string, time: string) => `✅ Aula reservada! ${modality} às ${time}`,
  bookingCancelled: 'Reserva cancelada. A vaga foi liberada.',
  cancelDeadlinePassed: 'Prazo de cancelamento encerrado.',
  cancelDeadline: (hours: number) =>
    hours > 0 ? `Cancelamento permitido até ${formatHours(hours)} antes do início.` : 'Cancelamento permitido até o início da aula.',
  waitlistJoined: (position: number) => `Você entrou na fila (${position}º). Se abrir vaga, a reserva é automática.`,
  waitlistLeft: 'Você saiu da fila de espera.',
  identityForgotten: 'Pronto. Na próxima reserva, informe seu nome e celular.',
  // Painel do admin (textos do mock "Admin Agenda")
  attendanceSaved: (present: number, total: number) => `✅ Chamada salva: ${present} de ${total} presentes`,
  walkInAdded: (name: string) => `✅ ${name} adicionado(a) à aula`,
  walkInRemoved: 'Pessoa removida da aula',
  walkInNameRequired: 'Informe o nome da pessoa',
  walkInPhoneInvalid: 'Telefone inválido. Use DDD + número.',
  aboveCapacity: (listed: number, capacity: number) =>
    `⚠️ A aula já está com ${listed} de ${capacity} vagas. A pessoa entra acima da capacidade.`,
} as const

const ERROR_MESSAGES: Record<BookingErrorCode, string> = {
  NOT_AUTHENTICATED: 'Não foi possível identificar este aparelho. Tente novamente.',
  CLASS_NOT_FOUND: 'Aula não encontrada.',
  OUT_OF_WINDOW: 'Só é possível reservar aulas desta semana e da próxima.',
  CLASS_STARTED: 'Esta aula já começou e não aceita novas reservas.',
  ALREADY_BOOKED: 'Você já reservou esta aula.',
  PHONE_ALREADY_BOOKED: 'Este celular já tem reserva nesta aula. Não é preciso reservar de novo.',
  CLASS_FULL: 'Aula lotada. Não há mais vagas.',
  BOOKING_NOT_FOUND: 'Reserva não encontrada.',
  CANCEL_DEADLINE_PASSED: MESSAGES.cancelDeadlinePassed,
  IDENTITY_REQUIRED: 'Informe seu nome e celular para reservar.',
  INVALID_NAME: 'Informe seu nome.',
  INVALID_PHONE: 'Celular inválido. Use DDD + número.',
  INVALID_CREDENTIALS: 'E-mail ou senha inválidos.',
  NOT_ADMIN: 'Este usuário não tem acesso ao painel do administrador.',
  WALK_IN_NOT_FOUND: 'Pessoa não encontrada nesta aula.',
  CLASS_CANCELLED: 'Esta aula foi cancelada pela academia.',
  STUDENT_BLOCKED: 'Suas reservas estão bloqueadas. Fale com a recepção.',
  STUDENT_PENALIZED: 'Reservas suspensas por faltas recentes. Fale com a recepção.',
  DAILY_LIMIT_REACHED: 'Você atingiu o limite de reservas para este dia.',
  WAITLIST_DISABLED: 'A lista de espera não está ativa.',
  CLASS_NOT_FULL: 'Ainda há vagas: é só reservar.',
  INVALID_EMAIL: 'E-mail inválido.',
  EMAIL_IN_USE: 'Já existe uma conta com este e-mail.',
  INVALID_CODE: 'Código inválido ou vencido. Peça um novo ao administrador.',
  WEAK_PASSWORD: 'A senha precisa ter pelo menos 8 caracteres.',
  CANNOT_CHANGE_SELF: 'Você não pode alterar o próprio papel ou acesso.',
  LAST_ADMIN: 'É preciso manter pelo menos um administrador ativo.',
  NOT_FOUND: 'Registro não encontrado.',
  DUPLICATE_NAME: 'Já existe um cadastro com este nome.',
  DUPLICATE_SLOT: 'Já existe esta modalidade neste dia e horário.',
  DAY_CLOSED: 'A academia está fechada neste dia.',
  MODALITY_NOT_FOUND: 'Modalidade não encontrada.',
  STUDENT_NOT_FOUND: 'Aluno não encontrado.',
  INVALID_VALUE: 'Algum valor está fora do permitido. Confira os campos.',
  INVALID_REASON: 'Informe o motivo (até 80 caracteres).',
  NOT_SUPPORTED: 'Disponível só com o banco real (Supabase).',
  UNKNOWN: 'Algo deu errado. Tente novamente.',
}

export function errorMessage(error: unknown): string {
  return error instanceof BookingError ? ERROR_MESSAGES[error.code] : ERROR_MESSAGES.UNKNOWN
}
