import type { PostgrestError } from '@supabase/supabase-js'
import { BookingError, isBookingErrorCode } from '../../domain/errors'

/** Converte o erro do banco em `BookingError` com o código de negócio. */
export function toBookingError(error: PostgrestError): BookingError {
  if (isBookingErrorCode(error.message)) return new BookingError(error.message)
  if (error.code === 'PGRST301') return new BookingError('NOT_AUTHENTICATED') // JWT inválido/expirado
  return new BookingError('UNKNOWN', error.message)
}

/**
 * Extrai `data` ou lança o erro de negócio. O tipo `T` é declarado aqui, na
 * fronteira com o banco, porque ainda não há tipos gerados do Supabase.
 */
export function unwrap<T>({ data, error }: { data: unknown; error: PostgrestError | null }): T {
  if (error) throw toBookingError(error)
  if (data === null || data === undefined) throw new BookingError('UNKNOWN', 'Resposta vazia do servidor.')
  return data as T
}

/** Como `unwrap`, mas aceita `null` (funções que devolvem "nada encontrado"). */
export function unwrapNullable<T>({ data, error }: { data: unknown; error: PostgrestError | null }): T | null {
  if (error) throw toBookingError(error)
  return (data ?? null) as T | null
}
