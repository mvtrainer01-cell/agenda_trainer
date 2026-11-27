/**
 * Painel do admin sobre o Supabase.
 *
 * Login por e-mail e senha (Supabase Auth). Ser admin = estar na tabela
 * `staff`; o banco confere isso em TODAS as funções `admin_*` (`assert_admin`).
 * A checagem `is_admin` aqui no login serve só para dar uma mensagem clara.
 */
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { validateWalkIn } from '../../domain/admin'
import { BookingError } from '../../domain/errors'
import type { AdminRepository, AdminUser } from '../AdminRepository'
import { toAdminSession, toRosterEntry, type AdminSessionRow, type RosterRow } from './rows'
import { toBookingError, unwrap } from './supabaseErrors'

const toAdminUser = (user: User): AdminUser => ({ id: user.id, email: user.email ?? '' })

export function createSupabaseAdminRepository(client: SupabaseClient): AdminRepository {
  async function isAdmin(): Promise<boolean> {
    const { data, error } = await client.rpc('is_admin')
    return !error && data === true
  }

  return {
    async getCurrentAdmin() {
      const { data } = await client.auth.getSession()
      const user = data.session?.user
      if (!user || user.is_anonymous) return null
      return (await isAdmin()) ? toAdminUser(user) : null
    },

    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password })
      if (error || !data.user) throw new BookingError('INVALID_CREDENTIALS')
      if (!(await isAdmin())) {
        await client.auth.signOut({ scope: 'local' })
        throw new BookingError('NOT_ADMIN')
      }
      return toAdminUser(data.user)
    },

    async signOut() {
      await client.auth.signOut({ scope: 'local' })
    },

    async listSessions(from, to) {
      const rows = unwrap<AdminSessionRow[]>(await client.rpc('admin_list_sessions', { p_from: from, p_to: to }))
      return rows.map(toAdminSession)
    },

    async getRoster(sessionId) {
      const rows = unwrap<RosterRow[]>(await client.rpc('admin_get_roster', { p_session_id: sessionId }))
      return rows.map(toRosterEntry)
    },

    async saveAttendance(sessionId, presentEntryIds) {
      const { error } = await client.rpc('admin_save_attendance', {
        p_session_id: sessionId,
        p_present_ids: [...presentEntryIds],
      })
      if (error) throw toBookingError(error)
    },

    async addWalkIn(sessionId, input) {
      const result = validateWalkIn(input) // o banco valida de novo
      if (!result.ok) throw new BookingError(result.error === 'fullName' ? 'INVALID_NAME' : 'INVALID_PHONE')
      const { error } = await client.rpc('admin_add_walk_in', {
        p_session_id: sessionId,
        p_full_name: result.value.fullName,
        p_phone: result.value.phone || null,
        p_kind: result.value.type,
        p_present: result.value.present,
      })
      if (error) throw toBookingError(error)
    },

    async removeWalkIn(_sessionId, walkInId) {
      const { error } = await client.rpc('admin_remove_walk_in', { p_walk_in_id: walkInId })
      if (error) throw toBookingError(error)
    },

    subscribeToChanges(onChange) {
      // Reservas e cancelamentos dos alunos mudam `booked_count` (RN-22).
      const channel = client
        .channel(`admin-sessions-${crypto.randomUUID()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'class_sessions' }, () => onChange())
        .subscribe()
      return () => {
        void client.removeChannel(channel)
      }
    },
  }
}
