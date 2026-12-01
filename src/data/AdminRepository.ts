import type { AdminSession, RosterEntry, WalkInInput } from '../domain/admin'
import type { StaffRole } from '../domain/management'
import type { IsoDate } from '../domain/types'

/** Quem está logado no painel: admin (tudo) ou professor (aulas e chamada). */
export interface AdminUser {
  id: string
  email: string
  fullName: string
  role: StaffRole
}

/**
 * Contrato de dados do painel do administrador (RN-18 a RN-21).
 *
 * Equipe (admin e professor) entra com e-mail e senha. Duas implementações:
 * - `mock/`: credenciais de demonstração e dados simulados no navegador;
 * - `supabase/`: Supabase Auth + funções `admin_*` do banco, que conferem
 *   `is_admin()` antes de qualquer leitura ou escrita.
 *
 * Erros chegam como `BookingError` (domain/errors.ts).
 */
export interface AdminRepository {
  /** Admin logado neste navegador, ou `null`. */
  getCurrentAdmin(): Promise<AdminUser | null>
  /** Lança `INVALID_CREDENTIALS` ou `NOT_ADMIN` (usuário existe mas não é da equipe). */
  signIn(email: string, password: string): Promise<AdminUser>
  /**
   * Primeiro acesso (código de convite: cria a conta) ou nova senha (código de
   * nova senha), e já entra. Lança `INVALID_CODE`, `WEAK_PASSWORD`...
   */
  redeemAccessCode(email: string, code: string, password: string): Promise<AdminUser>
  signOut(): Promise<void>

  /** Aulas do intervalo (inclusive), com ocupação, avulsos e presenças salvas. */
  listSessions(from: IsoDate, to: IsoDate): Promise<AdminSession[]>
  /** RN-18: lista de chamada da aula (reservas ativas + pessoas sem reserva). */
  getRoster(sessionId: string): Promise<RosterEntry[]>
  /** RN-19: grava a chamada. Quem está na lista e não veio fica como falta. */
  saveAttendance(sessionId: string, presentEntryIds: readonly string[]): Promise<void>
  /** RN-20/RN-21: pessoa sem reserva; conta na ocupação, mesmo acima da capacidade. */
  addWalkIn(sessionId: string, input: WalkInInput): Promise<void>
  removeWalkIn(sessionId: string, walkInId: string): Promise<void>

  /** Avisa quando a ocupação muda (reservas dos alunos em tempo real). */
  subscribeToChanges(onChange: () => void): () => void
}
