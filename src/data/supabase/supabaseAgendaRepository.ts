/**
 * Implementação real do repositório, sobre o Supabase.
 *
 * As regras de reserva e cancelamento rodam DENTRO do banco, nas funções
 * `book_class` e `cancel_booking` (supabase/migrations). Elas travam a linha
 * da aula, o que impede dois alunos de pegarem a última vaga ao mesmo tempo.
 *
 * Identificação sem login: a agenda é lida com a chave pública (papel `anon`).
 * Na primeira reserva o app cria uma SESSÃO ANÔNIMA do Supabase Auth, salva no
 * aparelho, e grava nome e celular em `profiles` (`save_my_identity`). O aluno
 * não vê login nem senha; o banco passa a saber quem é por `auth.uid()`.
 */
import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js'
import { BookingError, isBookingErrorCode } from '../../domain/errors'
import { validateIdentity } from '../../domain/identity'
import type { AgendaRepository } from '../AgendaRepository'
import {
  toBooking,
  toClassSession,
  toModality,
  toStudent,
  type ClassSessionRow,
  type ModalityRow,
  type MyBookingRow,
  type ProfileRow,
} from './rows'

/** Converte o erro do banco em `BookingError` com o código de negócio. */
function toBookingError(error: PostgrestError): BookingError {
  if (isBookingErrorCode(error.message)) return new BookingError(error.message)
  if (error.code === 'PGRST301') return new BookingError('NOT_AUTHENTICATED') // JWT inválido/expirado
  return new BookingError('UNKNOWN', error.message)
}

/**
 * Extrai `data` ou lança o erro de negócio. O tipo `T` é declarado aqui, na
 * fronteira com o banco, porque ainda não há tipos gerados do Supabase.
 */
function unwrap<T>({ data, error }: { data: unknown; error: PostgrestError | null }): T {
  if (error) throw toBookingError(error)
  if (data === null || data === undefined) throw new BookingError('UNKNOWN', 'Resposta vazia do servidor.')
  return data as T
}

export function createSupabaseAgendaRepository(client: SupabaseClient): AgendaRepository {
  /** Id da sessão anônima deste aparelho, ou `null` se o aluno ainda não se identificou. */
  async function currentUserId(): Promise<string | null> {
    const { data } = await client.auth.getSession()
    return data.session?.user.id ?? null
  }

  /** Cria a sessão anônima na primeira identificação (Auth → "Allow anonymous sign-ins"). */
  async function ensureSession(): Promise<void> {
    if (await currentUserId()) return
    const { error } = await client.auth.signInAnonymously()
    if (error) throw new BookingError('NOT_AUTHENTICATED', error.message)
  }

  return {
    async getStudent() {
      const userId = await currentUserId()
      if (!userId) return null
      const { data, error } = await client
        .from('profiles')
        .select('id, full_name, phone, plan_name, plan_valid_until')
        .eq('id', userId)
        .maybeSingle()
      if (error) throw toBookingError(error)
      return data ? toStudent(data as ProfileRow) : null
    },

    async saveIdentity(identity) {
      const result = validateIdentity(identity) // mesma regra do banco; evita ida à toa
      if (!result.ok) throw new BookingError(result.errors.fullName ? 'INVALID_NAME' : 'INVALID_PHONE')
      await ensureSession()
      const { error } = await client.rpc('save_my_identity', {
        p_full_name: result.value.fullName,
        p_phone: result.value.phone,
      })
      if (error) throw toBookingError(error)
    },

    async forgetIdentity() {
      // Só encerra a sessão NESTE aparelho; as reservas continuam no banco.
      await client.auth.signOut({ scope: 'local' })
    },

    async listModalities() {
      const rows = unwrap<ModalityRow[]>(
        await client.from('modalities').select('id, name, color, sort_order').eq('active', true).order('sort_order'),
      )
      return rows.map(toModality)
    },

    async listClasses() {
      const rows = unwrap<ClassSessionRow[]>(await client.rpc('list_classes'))
      return rows.map(toClassSession)
    },

    async listMyBookings() {
      if (!(await currentUserId())) return []
      const rows = unwrap<MyBookingRow[]>(await client.rpc('list_my_bookings'))
      return rows.map(toBooking)
    },

    async bookClass(sessionId) {
      if (!(await currentUserId())) throw new BookingError('IDENTITY_REQUIRED')
      const { error } = await client.rpc('book_class', { p_session_id: sessionId })
      if (error) throw toBookingError(error)
    },

    async cancelBooking(bookingId) {
      const { error } = await client.rpc('cancel_booking', { p_booking_id: bookingId })
      if (error) throw toBookingError(error)
    },

    subscribeToChanges(onChange) {
      // RN-11/RN-22: a contagem `booked_count` muda a cada reserva/cancelamento
      // (inclusive de outros alunos e do admin). Escutamos só essa tabela.
      const channel = client
        .channel(`class-sessions-${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'class_sessions' }, () => onChange())
        .subscribe()
      return () => {
        void client.removeChannel(channel)
      }
    },
  }
}
