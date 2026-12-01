/**
 * Gestão pelo admin sobre o Supabase. Cada método chama UMA função `admin_*`
 * do banco (migração 20261201000000_admin_management.sql), que confere o papel
 * e aplica as regras. Aqui só convertemos snake_case (jsonb) ↔ camelCase.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  AppSettings,
  AuditEntry,
  CalendarExceptions,
  ExportRow,
  Location,
  ModalityConfig,
  Report,
  SaveResult,
  ScheduleTemplate,
  StaffInvite,
  StaffMember,
  StudentDetail,
  StudentSummary,
  Weekday,
} from '../../domain/management'
import type { AdminManagementRepository } from '../AdminManagementRepository'
import { toBookingError, unwrap } from './supabaseErrors'

// ---------------------------------------------------------------------------
// Linhas (jsonb) devolvidas pelo banco
// ---------------------------------------------------------------------------
interface StaffRow { user_id: string; full_name: string; email: string | null; role: StaffMember['role']; active: boolean; created_at: string; is_me: boolean }
interface InviteRow { id: string; kind: StaffInvite['kind']; email: string; full_name: string; role: StaffInvite['role']; code: string; expires_at: string }
interface LocationRow { id: string; name: string; max_capacity: number | null; active: boolean; modality_count: number }
interface ModalityRow { id: string; name: string; color: string; capacity: number; duration_min: number; location_id: string | null; coach_id: string | null; sort_order: number; active: boolean; template_count: number }
interface TemplateRow { id: string; weekday: Weekday; start_time: string; modality_id: string; capacity: number | null; location_id: string | null; coach_id: string | null; active: boolean; valid_from: string | null }
interface ExceptionsRow {
  closures: { day: string; reason: string }[]
  sessions: { session_id: string; modality_id: string; class_date: string; start_time: string; cancelled: boolean; cancel_reason: string | null; is_extra: boolean; capacity: number; booked_count: number }[]
}
interface StudentRow { phone: string; full_name: string; devices: number; plan_name: string | null; plan_valid_until: string | null; blocked: boolean; bookings_30d: number; attended_30d: number; absences_30d: number }
interface StudentDetailRow {
  phone: string; full_name: string; devices: number; plan_name: string | null; plan_valid_until: string | null
  blocked: boolean; blocked_reason: string | null; absences_30d: number
  bookings: { booking_id: string; session_id: string; modality_id: string; class_date: string; start_time: string; starts_at: string; status: 'booked' | 'cancelled'; attended: boolean; attendance_taken: boolean; cancel_reason: string | null }[]
}
interface SettingsRow {
  cancel_deadline_hours: number; booking_window_weeks: number; booking_cutoff_minutes: number; max_bookings_per_day: number
  show_coach: boolean; waitlist_enabled: boolean; penalty_enabled: boolean; penalty_absences: number
  penalty_window_days: number; penalty_block_days: number; announcement_text: string | null; announcement_until: string | null
}
interface ReportRow {
  sessions: number; capacity: number; booked: number; attendance_rate: number | null; active_students: number
  by_modality: { modality_id: string; sessions: number; capacity: number; booked: number }[]
  top_slots: { weekday: Weekday; start_time: string; modality_id: string; occupancy: number | null; full_count: number; sessions: number }[]
  top_absences: { phone: string; full_name: string; absences: number }[]
}
interface ExportRowDb {
  class_date: string; start_time: string; modality: string; location: string; coach: string; student: string; phone: string
  status: 'booked' | 'cancelled'; attended: boolean | null; booked_at: string; cancelled_at: string | null; cancelled_by: ExportRow['cancelledBy']
}
interface AuditRow { at: string; actor_name: string | null; action: string; details: Record<string, unknown> }

/** Nomes dos campos de `app_settings` (camelCase → snake_case). */
const SETTINGS_COLUMNS: Record<keyof AppSettings, keyof SettingsRow> = {
  cancelDeadlineHours: 'cancel_deadline_hours',
  bookingWindowWeeks: 'booking_window_weeks',
  bookingCutoffMinutes: 'booking_cutoff_minutes',
  maxBookingsPerDay: 'max_bookings_per_day',
  showCoach: 'show_coach',
  waitlistEnabled: 'waitlist_enabled',
  penaltyEnabled: 'penalty_enabled',
  penaltyAbsences: 'penalty_absences',
  penaltyWindowDays: 'penalty_window_days',
  penaltyBlockDays: 'penalty_block_days',
  announcementText: 'announcement_text',
  announcementUntil: 'announcement_until',
}

export function createSupabaseManagementRepository(client: SupabaseClient): AdminManagementRepository {
  /** Chama a função e devolve o resultado (lança `BookingError` com o código do banco). */
  async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    return unwrap<T>(await client.rpc(fn, args))
  }
  /** Para funções que devolvem `void`. */
  async function run(fn: string, args?: Record<string, unknown>): Promise<void> {
    const { error } = await client.rpc(fn, args)
    if (error) throw toBookingError(error)
  }

  return {
    // --- Equipe ------------------------------------------------------------
    async listStaff() {
      const row = await call<{ members: StaffRow[]; invites: InviteRow[] }>('admin_list_staff')
      return {
        members: row.members.map((m) => ({
          userId: m.user_id, fullName: m.full_name, email: m.email ?? '', role: m.role,
          active: m.active, createdAt: new Date(m.created_at), isMe: m.is_me,
        })),
        invites: row.invites.map((i) => ({
          id: i.id, kind: i.kind, email: i.email, fullName: i.full_name, role: i.role, code: i.code, expiresAt: new Date(i.expires_at),
        })),
      }
    },
    inviteStaff: ({ email, fullName, role }) => call<string>('admin_invite_staff', { p_email: email, p_full_name: fullName, p_role: role }),
    revokeInvite: (inviteId) => run('admin_revoke_invite', { p_invite_id: inviteId }),
    createResetCode: (userId) => call<string>('admin_create_reset_code', { p_user_id: userId }),
    updateStaff: (userId, { fullName, role, active }) =>
      run('admin_update_staff', { p_user_id: userId, p_full_name: fullName, p_role: role, p_active: active }),
    removeStaff: (userId) => run('admin_remove_staff', { p_user_id: userId }),

    // --- Locais ------------------------------------------------------------
    async listLocations(): Promise<Location[]> {
      const rows = await call<LocationRow[]>('admin_list_locations')
      return rows.map((l) => ({ id: l.id, name: l.name, maxCapacity: l.max_capacity, active: l.active, modalityCount: l.modality_count }))
    },
    saveLocation: ({ id, name, maxCapacity, active }) =>
      call<string>('admin_save_location', { p_id: id, p_name: name, p_max_capacity: maxCapacity, p_active: active }),

    // --- Modalidades -------------------------------------------------------
    async listModalities(): Promise<ModalityConfig[]> {
      const rows = await call<ModalityRow[]>('admin_list_modalities')
      return rows.map((m) => ({
        id: m.id, name: m.name, color: m.color, capacity: m.capacity, durationMin: m.duration_min,
        locationId: m.location_id, coachId: m.coach_id, sortOrder: m.sort_order, active: m.active, templateCount: m.template_count,
      }))
    },
    saveModality: (m) =>
      call<SaveResult>('admin_save_modality', {
        p_id: m.id, p_name: m.name, p_color: m.color, p_capacity: m.capacity, p_duration_min: m.durationMin,
        p_location_id: m.locationId, p_coach_id: m.coachId, p_sort_order: m.sortOrder, p_active: m.active,
      }),

    // --- Grade -------------------------------------------------------------
    async listTemplates(): Promise<ScheduleTemplate[]> {
      const rows = await call<TemplateRow[]>('admin_list_templates')
      return rows.map((t) => ({
        id: t.id, weekday: t.weekday, startTime: t.start_time, modalityId: t.modality_id, capacity: t.capacity,
        locationId: t.location_id, coachId: t.coach_id, active: t.active, validFrom: t.valid_from,
      }))
    },
    saveTemplate: (t) =>
      call<SaveResult>('admin_save_template', {
        p_id: t.id, p_weekday: t.weekday, p_start_time: t.startTime, p_modality_id: t.modalityId, p_capacity: t.capacity,
        p_location_id: t.locationId, p_coach_id: t.coachId, p_active: t.active, p_valid_from: t.validFrom,
      }),
    deleteTemplate: (templateId) => call<number>('admin_delete_template', { p_id: templateId }),

    // --- Exceções ----------------------------------------------------------
    async listExceptions(): Promise<CalendarExceptions> {
      const row = await call<ExceptionsRow>('admin_list_exceptions')
      return {
        closures: row.closures.map((c) => ({ day: c.day, reason: c.reason })),
        sessions: row.sessions.map((s) => ({
          sessionId: s.session_id, modalityId: s.modality_id, date: s.class_date, time: s.start_time, cancelled: s.cancelled,
          cancelReason: s.cancel_reason, isExtra: s.is_extra, capacity: s.capacity, bookedCount: s.booked_count,
        })),
      }
    },
    closeDay: (day, reason) => call<{ sessions: number; bookings: number }>('admin_close_day', { p_day: day, p_reason: reason }),
    reopenDay: (day) => run('admin_reopen_day', { p_day: day }),
    cancelSession: (sessionId, reason) => call<number>('admin_cancel_session', { p_session_id: sessionId, p_reason: reason }),
    restoreSession: (sessionId) => run('admin_restore_session', { p_session_id: sessionId }),
    createExtraSession: (s) =>
      call<string>('admin_create_extra_session', {
        p_date: s.date, p_time: s.time, p_modality_id: s.modalityId, p_capacity: s.capacity,
        p_duration_min: s.durationMin, p_location_id: s.locationId, p_coach_id: s.coachId,
      }),
    updateSession: (sessionId, s) =>
      run('admin_update_session', {
        p_session_id: sessionId, p_capacity: s.capacity, p_duration_min: s.durationMin, p_location_id: s.locationId, p_coach_id: s.coachId,
      }),

    // --- Reservas ----------------------------------------------------------
    cancelBooking: (bookingId, reason) => run('admin_cancel_booking', { p_booking_id: bookingId, p_reason: reason }),
    bookForStudent: (sessionId, phone, force) => run('admin_book_for_student', { p_session_id: sessionId, p_phone: phone, p_force: force }),
    moveBooking: (bookingId, targetSessionId, force) =>
      run('admin_move_booking', { p_booking_id: bookingId, p_target_session_id: targetSessionId, p_force: force }),

    // --- Alunos ------------------------------------------------------------
    async listStudents(search): Promise<StudentSummary[]> {
      const rows = await call<StudentRow[]>('admin_list_students', { p_search: search })
      return rows.map((s) => ({
        phone: s.phone, fullName: s.full_name, devices: s.devices, planName: s.plan_name, planValidUntil: s.plan_valid_until,
        blocked: s.blocked, bookings30d: s.bookings_30d, attended30d: s.attended_30d, absences30d: s.absences_30d,
      }))
    },
    async getStudent(phone): Promise<StudentDetail> {
      const s = await call<StudentDetailRow>('admin_get_student', { p_phone: phone })
      return {
        phone: s.phone, fullName: s.full_name, devices: s.devices, planName: s.plan_name, planValidUntil: s.plan_valid_until,
        blocked: s.blocked, blockedReason: s.blocked_reason, absences30d: s.absences_30d,
        bookings: s.bookings.map((b) => ({
          bookingId: b.booking_id, sessionId: b.session_id, modalityId: b.modality_id, date: b.class_date, time: b.start_time,
          startsAt: new Date(b.starts_at), status: b.status, attended: b.attended, attendanceTaken: b.attendance_taken, cancelReason: b.cancel_reason,
        })),
      }
    },
    updateStudent: (phone, s) =>
      run('admin_update_student', {
        p_phone: phone, p_plan_name: s.planName, p_plan_valid_until: s.planValidUntil, p_blocked: s.blocked, p_blocked_reason: s.blockedReason,
      }),

    // --- Regras ------------------------------------------------------------
    async getSettings(): Promise<AppSettings> {
      const s = await call<SettingsRow>('admin_get_settings')
      return {
        cancelDeadlineHours: s.cancel_deadline_hours, bookingWindowWeeks: s.booking_window_weeks,
        bookingCutoffMinutes: s.booking_cutoff_minutes, maxBookingsPerDay: s.max_bookings_per_day,
        showCoach: s.show_coach, waitlistEnabled: s.waitlist_enabled, penaltyEnabled: s.penalty_enabled,
        penaltyAbsences: s.penalty_absences, penaltyWindowDays: s.penalty_window_days, penaltyBlockDays: s.penalty_block_days,
        announcementText: s.announcement_text, announcementUntil: s.announcement_until,
      }
    },
    updateSettings(changes) {
      const payload: Record<string, unknown> = {}
      for (const [key, value] of Object.entries(changes)) {
        if (value !== undefined) payload[SETTINGS_COLUMNS[key as keyof AppSettings]] = value
      }
      return run('admin_update_settings', { p: payload })
    },

    // --- Relatórios e histórico ---------------------------------------------
    async getReport(from, to): Promise<Report> {
      const r = await call<ReportRow>('admin_report', { p_from: from, p_to: to })
      return {
        sessions: r.sessions, capacity: r.capacity, booked: r.booked, attendanceRate: r.attendance_rate, activeStudents: r.active_students,
        byModality: r.by_modality.map((m) => ({ modalityId: m.modality_id, sessions: m.sessions, capacity: m.capacity, booked: m.booked })),
        topSlots: r.top_slots.map((t) => ({
          weekday: t.weekday, startTime: t.start_time, modalityId: t.modality_id, occupancy: t.occupancy, fullCount: t.full_count, sessions: t.sessions,
        })),
        topAbsences: r.top_absences.map((a) => ({ phone: a.phone, fullName: a.full_name, absences: a.absences })),
      }
    },
    async exportBookings(from, to): Promise<ExportRow[]> {
      const rows = await call<ExportRowDb[]>('admin_export_bookings', { p_from: from, p_to: to })
      return rows.map((r) => ({
        classDate: r.class_date, startTime: r.start_time, modality: r.modality, location: r.location, coach: r.coach,
        student: r.student, phone: r.phone, status: r.status, attended: r.attended, bookedAt: r.booked_at,
        cancelledAt: r.cancelled_at, cancelledBy: r.cancelled_by,
      }))
    },
    async listAudit(limit): Promise<AuditEntry[]> {
      const rows = await call<AuditRow[]>('admin_list_audit', { p_limit: limit })
      return rows.map((a) => ({ at: new Date(a.at), actorName: a.actor_name, action: a.action, details: a.details }))
    },
  }
}
