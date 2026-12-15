/**
 * Implementação real do repositório, sobre o Supabase.
 *
 * As regras de reserva e cancelamento rodam DENTRO do banco, nas funções
 * `book_class` e `cancel_booking` (supabase/migrations). Elas travam a linha
 * da aula, o que impede dois alunos de pegarem a última vaga ao mesmo tempo.
 *
 * Identificação sem login: a agenda é lida com a chave pública (papel `anon`).
 * Na primeira reserva o app cria uma SESSÃO ANÔNIMA do Supabase Auth, salva no
 * aparelho, e grava nome e celular em `profiles` (`save_student_identity`). O aluno
 * não vê login nem senha; o banco passa a saber quem é por `auth.uid()`.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { BookingError } from '../../domain/errors'
import { validateIdentity } from '../../domain/identity'
import type { AgendaRepository } from '../AgendaRepository'
import {
  toBooking,
  toClassSession,
  toModality,
  toPublicSettings,
  toStudent,
  type ClassSessionRow,
  type ModalityRow,
  type MyBookingRow,
  type ProfileRow,
  type PublicSettingsRow,
} from './rows'
import { toBookingError, unwrap } from './supabaseErrors'

export function createSupabaseAgendaRepository(client: SupabaseClient): AgendaRepository {
  /**
   * Id da sessão anônima deste aparelho, ou `null` se o aluno ainda não se identificou.
   * Se a renovação da sessão falhou por rede (ex.: celular voltando do bloqueio),
   * LANÇA erro em vez de devolver `null`: senão o app acharia que o aluno não se
   * identificou e poderia criar outra sessão anônima, separando-o das reservas.
   */
  async function currentUserId(): Promise<string | null> {
    const { data, error } = await client.auth.getSession()
    if (error) throw new BookingError('UNKNOWN', error.message)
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
      const { error } = await client.rpc('save_student_identity', {
        p_full_name: result.value.fullName,
        p_phone: result.value.phone,
        // Só no primeiro acesso com celular novo; null mantém o que já havia.
        p_student_type: identity.studentType ?? null,
      })
      if (error) throw toBookingError(error)
    },

    async isPhoneRegistered(phone) {
      const { data, error } = await client.rpc('is_phone_registered', { p_phone: phone })
      if (error) throw toBookingError(error)
      return data === true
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

    async getSettings() {
      return toPublicSettings(unwrap<PublicSettingsRow>(await client.rpc('get_public_settings')))
    },

    async joinWaitlist(sessionId) {
      if (!(await currentUserId())) throw new BookingError('IDENTITY_REQUIRED')
      return unwrap<number>(await client.rpc('join_waitlist', { p_session_id: sessionId }))
    },

    async leaveWaitlist(sessionId) {
      const { error } = await client.rpc('leave_waitlist', { p_session_id: sessionId })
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
