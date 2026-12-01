/**
 * Formato das linhas devolvidas pelo banco (snake_case) e conversão para os
 * tipos do domínio (camelCase).
 *
 * Quando o projeto Supabase existir, estes tipos podem ser substituídos pelos
 * gerados com `npx supabase gen types typescript` (ver docs/SUPABASE.md).
 */
import type { AdminSession, RosterEntry, WalkInType } from '../../domain/admin'
import type { PublicSettings } from '../../domain/policy'
import type { Booking, ClassInfo, ClassSession, Modality, Student } from '../../domain/types'

export interface ModalityRow {
  id: string
  name: string
  color: string
  sort_order: number
}

export interface ProfileRow {
  id: string
  full_name: string
  phone: string
  plan_name: string | null
  plan_valid_until: string | null
}

/** Colunas comuns de uma aula, devolvidas pelas funções `list_classes` e `list_my_bookings`. */
interface ClassInfoRow {
  session_id: string
  modality_id: string
  class_date: string
  start_time: string
  starts_at: string
  duration_min: number
  capacity: number
  coach: string
  room: string
}

export interface ClassSessionRow extends ClassInfoRow {
  booked_count: number
  my_booking_id: string | null
  cancelled: boolean
  cancel_reason: string | null
  my_waitlist_position: number | null
}

export interface MyBookingRow extends ClassInfoRow {
  booking_id: string
  booked_at: string
  status: 'booked' | 'cancelled'
  cancel_reason: string | null
}

/** `get_public_settings` (jsonb). */
export interface PublicSettingsRow {
  cancel_deadline_hours: number
  booking_window_weeks: number
  booking_cutoff_minutes: number
  show_coach: boolean
  waitlist_enabled: boolean
  announcement: string | null
}

export const toPublicSettings = (row: PublicSettingsRow): PublicSettings => ({
  cancelDeadlineHours: row.cancel_deadline_hours,
  bookingWindowWeeks: row.booking_window_weeks,
  bookingCutoffMinutes: row.booking_cutoff_minutes,
  showCoach: row.show_coach,
  waitlistEnabled: row.waitlist_enabled,
  announcement: row.announcement,
})

export const toModality = (row: ModalityRow): Modality => ({
  id: row.id,
  name: row.name,
  color: row.color,
  sortOrder: row.sort_order,
})

export const toStudent = (row: ProfileRow): Student => ({
  id: row.id,
  fullName: row.full_name,
  phone: row.phone,
  planName: row.plan_name,
  planValidUntil: row.plan_valid_until,
})

function toClassInfo(row: ClassInfoRow): ClassInfo {
  return {
    id: row.session_id,
    modalityId: row.modality_id,
    date: row.class_date,
    time: row.start_time,
    startsAt: new Date(row.starts_at),
    durationMin: row.duration_min,
    capacity: row.capacity,
    coach: row.coach,
    room: row.room,
  }
}

export const toClassSession = (row: ClassSessionRow): ClassSession => ({
  ...toClassInfo(row),
  takenSeats: row.booked_count,
  myBookingId: row.my_booking_id,
  cancelled: row.cancelled,
  cancelReason: row.cancel_reason,
  myWaitlistPosition: row.my_waitlist_position,
})

export const toBooking = (row: MyBookingRow): Booking => ({
  id: row.booking_id,
  createdAt: new Date(row.booked_at),
  session: toClassInfo(row),
  status: row.status,
  cancelReason: row.cancel_reason,
})

// ---------------------------------------------------------------------------
// Painel do admin (funções admin_*)
// ---------------------------------------------------------------------------

export interface AdminSessionRow extends ClassInfoRow {
  booked_count: number
  walk_in_count: number
  present_count: number
  waitlist_count: number
  coach_id: string | null
  location_id: string | null
  cancelled: boolean
  cancel_reason: string | null
  is_extra: boolean
}

export interface RosterRow {
  entry_id: string
  kind: 'booking' | 'walk_in'
  full_name: string
  phone: string | null
  plan_name: string | null
  created_at: string
  walk_in_type: WalkInType | null
  present: boolean
}

export const toAdminSession = (row: AdminSessionRow): AdminSession => ({
  ...toClassInfo(row),
  bookedCount: row.booked_count,
  walkInCount: row.walk_in_count,
  presentCount: row.present_count,
  waitlistCount: row.waitlist_count,
  coachId: row.coach_id,
  locationId: row.location_id,
  cancelled: row.cancelled,
  cancelReason: row.cancel_reason,
  isExtra: row.is_extra,
})

export const toRosterEntry = (row: RosterRow): RosterEntry => ({
  id: row.entry_id,
  kind: row.kind,
  fullName: row.full_name,
  phone: row.phone,
  planName: row.plan_name,
  createdAt: new Date(row.created_at),
  walkInType: row.walk_in_type,
  present: row.present,
})
