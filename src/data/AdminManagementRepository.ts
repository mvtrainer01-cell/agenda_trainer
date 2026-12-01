import type {
  AppSettings,
  AuditEntry,
  CalendarExceptions,
  ExportRow,
  ExtraSessionInput,
  Location,
  LocationInput,
  ModalityConfig,
  ModalityInput,
  Report,
  SaveResult,
  ScheduleTemplate,
  ScheduleTemplateInput,
  SessionUpdateInput,
  StaffInvite,
  StaffInviteInput,
  StaffMember,
  StaffRole,
  StudentDetail,
  StudentSummary,
  StudentUpdateInput,
} from '../domain/management'
import type { IsoDate } from '../domain/types'

/**
 * Contrato da GESTÃO pelo admin (docs/ADMIN-GESTAO.md): equipe, locais,
 * modalidades, grade, exceções, reservas, alunos, regras, relatórios e
 * histórico.
 *
 * Só existe a implementação Supabase: as regras (refazer aulas futuras, fila,
 * penalidades) vivem nas funções do banco. No modo mock, cada método lança
 * `NOT_SUPPORTED` (`mock/unsupportedManagementRepository.ts`).
 *
 * Quem não é admin recebe `NOT_ADMIN` do banco em toda escrita.
 */
export interface AdminManagementRepository {
  // Equipe (1.x)
  listStaff(): Promise<{ members: StaffMember[]; invites: StaffInvite[] }>
  /** Devolve o código de primeiro acesso. */
  inviteStaff(input: StaffInviteInput): Promise<string>
  revokeInvite(inviteId: string): Promise<void>
  /** Devolve o código de nova senha. */
  createResetCode(userId: string): Promise<string>
  updateStaff(userId: string, changes: { fullName: string; role: StaffRole; active: boolean }): Promise<void>
  removeStaff(userId: string): Promise<void>

  // Locais (2.x)
  listLocations(): Promise<Location[]>
  saveLocation(input: LocationInput): Promise<string>

  // Modalidades (4.x)
  listModalities(): Promise<ModalityConfig[]>
  saveModality(input: ModalityInput): Promise<SaveResult>

  // Grade semanal (5.x)
  listTemplates(): Promise<ScheduleTemplate[]>
  saveTemplate(input: ScheduleTemplateInput): Promise<SaveResult>
  /** Devolve quantas aulas futuras com reserva foram mantidas. */
  deleteTemplate(templateId: string): Promise<number>

  // Exceções (6.x)
  listExceptions(): Promise<CalendarExceptions>
  closeDay(day: IsoDate, reason: string): Promise<{ sessions: number; bookings: number }>
  reopenDay(day: IsoDate): Promise<void>
  /** Devolve quantas reservas foram canceladas. */
  cancelSession(sessionId: string, reason: string): Promise<number>
  restoreSession(sessionId: string): Promise<void>
  createExtraSession(input: ExtraSessionInput): Promise<string>
  updateSession(sessionId: string, input: SessionUpdateInput): Promise<void>

  // Reservas (7.x)
  cancelBooking(bookingId: string, reason: string | null): Promise<void>
  /** `force` = pode passar da capacidade (RN-21). */
  bookForStudent(sessionId: string, phone: string, force: boolean): Promise<void>
  moveBooking(bookingId: string, targetSessionId: string, force: boolean): Promise<void>

  // Alunos (8.x)
  listStudents(search: string): Promise<StudentSummary[]>
  getStudent(phone: string): Promise<StudentDetail>
  updateStudent(phone: string, input: StudentUpdateInput): Promise<void>

  // Regras e aviso (9.x, 10.4)
  getSettings(): Promise<AppSettings>
  updateSettings(changes: Partial<AppSettings>): Promise<void>

  // Relatórios e histórico (10.x, 11.2)
  getReport(from: IsoDate, to: IsoDate): Promise<Report>
  exportBookings(from: IsoDate, to: IsoDate): Promise<ExportRow[]>
  listAudit(limit: number): Promise<AuditEntry[]>
}
