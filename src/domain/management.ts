/**
 * Gestão pelo administrador (docs/ADMIN-GESTAO.md). Tipos e regras puras,
 * sem React nem Supabase. Os valores-limite são os mesmos das constraints da
 * migração `20261201000000_admin_management.sql`.
 */
import type { IsoDate, ModalityId, TimeOfDay } from './types'

// ---------------------------------------------------------------------------
// Equipe
// ---------------------------------------------------------------------------
export const STAFF_ROLES = ['admin', 'professor'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]

export const STAFF_ROLE_LABELS: Record<StaffRole, { label: string; description: string }> = {
  admin: { label: 'Admin', description: 'Acesso total: aulas, chamada, alunos e gestão.' },
  professor: { label: 'Professor', description: 'Vê as aulas e faz a chamada. Não mexe na gestão.' },
}

export interface StaffMember {
  userId: string
  fullName: string
  email: string
  role: StaffRole
  active: boolean
  createdAt: Date
  /** É quem está logado (não pode mudar o próprio papel nem se excluir). */
  isMe: boolean
}

export interface StaffInvite {
  id: string
  kind: 'invite' | 'reset'
  email: string
  fullName: string
  role: StaffRole
  code: string
  expiresAt: Date
}

export interface StaffInviteInput {
  email: string
  fullName: string
  role: StaffRole
}

/** Mínimo de 8 caracteres (mesma regra de `redeem_reset_code`). */
export const PASSWORD_MIN_LENGTH = 8

export function isValidEmail(email: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
}

// ---------------------------------------------------------------------------
// Locais e modalidades
// ---------------------------------------------------------------------------
export interface Location {
  id: string
  name: string
  maxCapacity: number | null
  active: boolean
  modalityCount: number
}

export interface LocationInput {
  id: string | null
  name: string
  maxCapacity: number | null
  active: boolean
}

export interface ModalityConfig {
  id: ModalityId
  name: string
  color: string
  capacity: number
  durationMin: number
  locationId: string | null
  coachId: string | null
  sortOrder: number
  active: boolean
  templateCount: number
}

export type ModalityInput = Omit<ModalityConfig, 'id' | 'templateCount'> & { id: ModalityId | null }

/** Paleta sugerida no formulário (verde e preto do app + duas de contraste). */
export const MODALITY_COLORS = ['#22c55e', '#0a0a0a', '#15803d', '#65a30d', '#0ea5e9', '#f97316', '#a855f7', '#e11d48'] as const

export const LIMITS = {
  capacityMax: 200,
  durationMin: 5,
  durationMax: 240,
  reasonMax: 80,
  announcementMax: 280,
} as const

// ---------------------------------------------------------------------------
// Grade semanal
// ---------------------------------------------------------------------------
/** ISO: 1 = segunda ... 7 = domingo (igual ao banco). */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export const WEEKDAYS: readonly { value: Weekday; short: string; long: string }[] = [
  { value: 1, short: 'Seg', long: 'Segunda' },
  { value: 2, short: 'Ter', long: 'Terça' },
  { value: 3, short: 'Qua', long: 'Quarta' },
  { value: 4, short: 'Qui', long: 'Quinta' },
  { value: 5, short: 'Sex', long: 'Sexta' },
  { value: 6, short: 'Sáb', long: 'Sábado' },
  { value: 7, short: 'Dom', long: 'Domingo' },
]

export function weekdayLabel(weekday: number, format: 'short' | 'long' = 'long'): string {
  return WEEKDAYS.find((d) => d.value === weekday)?.[format] ?? ''
}

export interface ScheduleTemplate {
  id: string
  weekday: Weekday
  startTime: TimeOfDay
  modalityId: ModalityId
  /** `null` = usa o valor da modalidade. */
  capacity: number | null
  locationId: string | null
  coachId: string | null
  active: boolean
  validFrom: IsoDate | null
}

export type ScheduleTemplateInput = Omit<ScheduleTemplate, 'id'> & { id: string | null }

/** Resultado de salvar grade/modalidade: aulas futuras com reserva que ficaram como estavam. */
export interface SaveResult {
  id: string
  kept: number
}

// ---------------------------------------------------------------------------
// Exceções no calendário
// ---------------------------------------------------------------------------
export interface Closure {
  day: IsoDate
  reason: string
}

export interface ExceptionSession {
  sessionId: string
  modalityId: ModalityId
  date: IsoDate
  time: TimeOfDay
  cancelled: boolean
  cancelReason: string | null
  isExtra: boolean
  capacity: number
  bookedCount: number
}

export interface CalendarExceptions {
  closures: Closure[]
  sessions: ExceptionSession[]
}

export interface ExtraSessionInput {
  date: IsoDate
  time: TimeOfDay
  modalityId: ModalityId
  capacity: number | null
  durationMin: number | null
  locationId: string | null
  coachId: string | null
}

export interface SessionUpdateInput {
  capacity: number
  durationMin: number
  locationId: string | null
  coachId: string | null
}

// ---------------------------------------------------------------------------
// Alunos
// ---------------------------------------------------------------------------
export interface StudentSummary {
  phone: string
  fullName: string
  devices: number
  planName: string | null
  planValidUntil: IsoDate | null
  blocked: boolean
  bookings30d: number
  attended30d: number
  absences30d: number
}

export interface StudentBookingItem {
  bookingId: string
  sessionId: string
  modalityId: ModalityId
  date: IsoDate
  time: TimeOfDay
  startsAt: Date
  status: 'booked' | 'cancelled'
  attended: boolean
  attendanceTaken: boolean
  cancelReason: string | null
}

export interface StudentDetail {
  phone: string
  fullName: string
  devices: number
  planName: string | null
  planValidUntil: IsoDate | null
  blocked: boolean
  blockedReason: string | null
  absences30d: number
  bookings: StudentBookingItem[]
}

export interface StudentUpdateInput {
  planName: string | null
  planValidUntil: IsoDate | null
  blocked: boolean
  blockedReason: string | null
}

/** Presença nas aulas reservadas com chamada feita (0 a 100), ou `null` sem dados. */
export function attendanceRate(attended: number, absences: number): number | null {
  const total = attended + absences
  return total === 0 ? null : Math.round((attended / total) * 100)
}

// ---------------------------------------------------------------------------
// Regras configuráveis e aviso
// ---------------------------------------------------------------------------
export interface AppSettings {
  cancelDeadlineHours: number
  bookingWindowWeeks: number
  bookingCutoffMinutes: number
  maxBookingsPerDay: number
  showCoach: boolean
  waitlistEnabled: boolean
  penaltyEnabled: boolean
  penaltyAbsences: number
  penaltyWindowDays: number
  penaltyBlockDays: number
  announcementText: string | null
  announcementUntil: IsoDate | null
}

/** Faixas aceitas pelo banco (constraints de `app_settings`). */
export const SETTINGS_RANGES = {
  cancelDeadlineHours: { min: 0, max: 48 },
  bookingWindowWeeks: { min: 1, max: 4 },
  bookingCutoffMinutes: { min: 0, max: 240 },
  maxBookingsPerDay: { min: 0, max: 10 },
  penaltyAbsences: { min: 1, max: 20 },
  penaltyWindowDays: { min: 1, max: 120 },
  penaltyBlockDays: { min: 1, max: 60 },
} as const satisfies Partial<Record<keyof AppSettings, { min: number; max: number }>>

/** Passo de cada regra (padrão 1). O prazo para cancelar anda de 30 em 30 min. */
export const SETTINGS_STEPS: Partial<Record<keyof typeof SETTINGS_RANGES, number>> = {
  cancelDeadlineHours: 0.5,
  bookingCutoffMinutes: 5,
}

export function clampSetting(key: keyof typeof SETTINGS_RANGES, value: number): number {
  const { min, max } = SETTINGS_RANGES[key]
  const step = SETTINGS_STEPS[key] ?? 1
  return Math.min(max, Math.max(min, Math.round(value / step) * step))
}

/** Horas como texto curto: 0,5 → "30 min", 1 → "1h", 1,5 → "1h30". */
export function formatHours(hours: number): string {
  const total = Math.round(hours * 60)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

// ---------------------------------------------------------------------------
// Relatórios, planilha e histórico
// ---------------------------------------------------------------------------
export interface ModalityReport {
  modalityId: ModalityId
  sessions: number
  capacity: number
  booked: number
}

export interface SlotReport {
  weekday: Weekday
  startTime: TimeOfDay
  modalityId: ModalityId
  occupancy: number | null
  fullCount: number
  sessions: number
}

export interface Report {
  sessions: number
  capacity: number
  booked: number
  attendanceRate: number | null
  activeStudents: number
  byModality: ModalityReport[]
  topSlots: SlotReport[]
  topAbsences: { phone: string; fullName: string; absences: number }[]
}

/** Ocupação (0 a 100) limitada a 100: avulsos acima da capacidade não passam disso. */
export function occupancy(booked: number, capacity: number): number {
  if (capacity <= 0) return 0
  return Math.min(100, Math.round((booked / capacity) * 100))
}

export interface ExportRow {
  classDate: IsoDate
  startTime: TimeOfDay
  modality: string
  location: string
  coach: string
  student: string
  phone: string
  status: 'booked' | 'cancelled'
  attended: boolean | null
  bookedAt: string
  cancelledAt: string | null
  cancelledBy: 'student' | 'admin' | null
}

const CSV_HEADER = ['Data', 'Horário', 'Modalidade', 'Local', 'Professor', 'Aluno', 'Celular', 'Situação', 'Presença', 'Reservou em', 'Cancelou em', 'Cancelado por']

function csvCell(value: string): string {
  return /[";\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** Planilha em CSV com `;` (abre direto no Excel em português). */
export function toCsv(rows: readonly ExportRow[]): string {
  const presence = (r: ExportRow) => (r.status === 'cancelled' ? '' : r.attended === null ? 'Sem chamada' : r.attended ? 'Presente' : 'Falta')
  const by = (r: ExportRow) => (r.cancelledBy === 'admin' ? 'Academia' : r.cancelledBy === 'student' ? 'Aluno' : '')
  const lines = rows.map((r) =>
    [
      r.classDate,
      r.startTime,
      r.modality,
      r.location,
      r.coach,
      r.student,
      r.phone,
      r.status === 'booked' ? 'Reservada' : 'Cancelada',
      presence(r),
      r.bookedAt,
      r.cancelledAt ?? '',
      by(r),
    ]
      .map(csvCell)
      .join(';'),
  )
  return [CSV_HEADER.join(';'), ...lines].join('\r\n')
}

export interface AuditEntry {
  at: Date
  actorName: string | null
  action: string
  details: Record<string, unknown>
}

/** Texto das ações do histórico (`audit_log.action`). */
export const AUDIT_LABELS: Record<string, string> = {
  'booking.cancel': 'Cancelou uma reserva',
  'booking.create_for_student': 'Reservou para um aluno',
  'booking.move': 'Moveu uma reserva',
  'session.cancel': 'Cancelou uma aula',
  'session.restore': 'Reativou uma aula',
  'session.create_extra': 'Criou aula extra',
  'session.update': 'Ajustou uma aula',
  'day.close': 'Fechou a academia num dia',
  'day.reopen': 'Reabriu um dia',
  'staff.invite': 'Convidou alguém para a equipe',
  'staff.revoke_invite': 'Cancelou um convite',
  'staff.reset_code': 'Gerou código de nova senha',
  'staff.update': 'Alterou alguém da equipe',
  'staff.remove': 'Excluiu alguém da equipe',
  'location.save': 'Salvou um local',
  'modality.save': 'Salvou uma modalidade',
  'template.save': 'Salvou um horário da grade',
  'template.delete': 'Removeu um horário da grade',
  'student.update': 'Alterou um aluno',
  'settings.update': 'Alterou as regras',
}

export function auditLabel(action: string): string {
  return AUDIT_LABELS[action] ?? action
}
