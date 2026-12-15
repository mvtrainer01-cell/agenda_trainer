/**
 * Códigos de erro de negócio. São os MESMOS textos lançados pelas funções
 * do banco (`raise exception 'CLASS_FULL'`), para o front traduzir igual.
 */
export const BOOKING_ERROR_CODES = [
  'NOT_AUTHENTICATED',
  'CLASS_NOT_FOUND',
  'OUT_OF_WINDOW',
  'CLASS_STARTED',
  'ALREADY_BOOKED',
  'PHONE_ALREADY_BOOKED',
  'CLASS_FULL',
  'BOOKING_NOT_FOUND',
  'CANCEL_DEADLINE_PASSED',
  'IDENTITY_REQUIRED',
  'INVALID_NAME',
  'INVALID_PHONE',
  // Painel do admin
  'INVALID_CREDENTIALS',
  'NOT_ADMIN',
  'WALK_IN_NOT_FOUND',
  // Regras configuráveis, fila e exceções (migração admin_management)
  'CLASS_CANCELLED',
  'STUDENT_BLOCKED',
  'STUDENT_PENALIZED',
  'DAILY_LIMIT_REACHED',
  'WAITLIST_DISABLED',
  'CLASS_NOT_FULL',
  // Gestão pelo admin
  'INVALID_EMAIL',
  'EMAIL_IN_USE',
  'INVALID_CODE',
  'WEAK_PASSWORD',
  'CANNOT_CHANGE_SELF',
  'LAST_ADMIN',
  'NOT_FOUND',
  'DUPLICATE_NAME',
  'DUPLICATE_SLOT',
  'DAY_CLOSED',
  'MODALITY_NOT_FOUND',
  'STUDENT_NOT_FOUND',
  'INVALID_VALUE',
  'INVALID_REASON',
  'NOT_SUPPORTED',
] as const

export type BookingErrorCode = (typeof BOOKING_ERROR_CODES)[number] | 'UNKNOWN'

export class BookingError extends Error {
  readonly code: BookingErrorCode

  constructor(code: BookingErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'BookingError'
    this.code = code
  }
}

export function isBookingErrorCode(value: string): value is BookingErrorCode {
  return (BOOKING_ERROR_CODES as readonly string[]).includes(value)
}
