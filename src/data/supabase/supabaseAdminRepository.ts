/**
 * Painel do admin sobre o Supabase.
 *
 * Login por e-mail e senha (Supabase Auth). Ser da equipe = ter linha ativa em
 * `staff` (papel admin ou professor); o banco confere isso em TODAS as funções
 * `admin_*` (`assert_staff` / `assert_admin`). A leitura do perfil aqui no
 * login serve só para dar uma mensagem clara e saber o papel.
 *
 * Primeiro acesso sem e-mail: o admin gera um código; com ele, a pessoa cria a
 * conta (`signUp` com o código nos metadados) e o gatilho do banco a liga ao
 * convite. Nova senha usa outro código (`redeem_reset_code`).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { validateWalkIn } from '../../domain/admin'
import { PASSWORD_MIN_LENGTH, type StaffRole } from '../../domain/management'
import { BookingError } from '../../domain/errors'
import type { AdminRepository, AdminUser } from '../AdminRepository'
import { toAdminSession, toRosterEntry, type AdminSessionRow, type RosterRow } from './rows'
import { toBookingError, unwrap, unwrapNullable } from './supabaseErrors'

interface StaffProfileRow {
  user_id: string
  full_name: string
  email: string | null
  role: StaffRole
}

export function createSupabaseAdminRepository(client: SupabaseClient): AdminRepository {
  /** Perfil da equipe de quem está logado, ou `null` (não é da equipe ou foi desativado). */
  async function staffProfile(): Promise<AdminUser | null> {
    const { data, error } = await client.rpc('my_staff_profile')
    if (error) throw toBookingError(error)
    const row = data as StaffProfileRow | null
    return row ? { id: row.user_id, email: row.email ?? '', fullName: row.full_name, role: row.role } : null
  }

  async function signInAsStaff(email: string, password: string): Promise<AdminUser> {
    const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password })
    if (error || !data.user) throw new BookingError('INVALID_CREDENTIALS')
    const profile = await staffProfile()
    if (!profile) {
      await client.auth.signOut({ scope: 'local' })
      throw new BookingError('NOT_ADMIN')
    }
    return profile
  }

  return {
    async getCurrentAdmin() {
      // Sessão vencida + renovação falhou por rede (aba em segundo plano, celular
      // bloqueado, recarga no meio da renovação): o Supabase devolve `session: null`
      // COM erro, mas a sessão continua salva. Lançar erro (e não devolver `null`)
      // evita mandar o admin para o login; a próxima tentativa recupera a sessão.
      const { data, error } = await client.auth.getSession()
      if (error) throw new BookingError('UNKNOWN', error.message)
      const user = data.session?.user
      if (!user || user.is_anonymous) return null
      return staffProfile()
    },

    signIn: signInAsStaff,

    async redeemAccessCode(email, code, password) {
      if (password.length < PASSWORD_MIN_LENGTH) throw new BookingError('WEAK_PASSWORD')
      const kind = unwrapNullable<string>(await client.rpc('check_staff_code', { p_email: email.trim(), p_code: code.trim() }))
      if (kind === 'invite') {
        const { error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { invite_code: code.trim().toUpperCase() } },
        })
        if (error) throw new BookingError(/registered|exists/i.test(error.message) ? 'EMAIL_IN_USE' : 'UNKNOWN', error.message)
      } else if (kind === 'reset') {
        const { error } = await client.rpc('redeem_reset_code', { p_email: email.trim(), p_code: code.trim(), p_password: password })
        if (error) throw toBookingError(error)
      } else {
        throw new BookingError('INVALID_CODE')
      }
      return signInAsStaff(email, password)
    },

    async signOut() {
      await client.auth.signOut({ scope: 'local' })
    },

    async listSessions(from, to) {
      // jsonb: lista de aulas (vazia = [])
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
