/**
 * Regras do painel do administrador (RN-18 a RN-21). Funções puras, sem React.
 *
 * - RN-18: lista de chamada com os alunos da aula e o momento da reserva.
 * - RN-19: presença marcada pelo admin; quem reservou e não recebeu check é falta.
 * - RN-20: pessoa sem reserva (avulso, experimental, aluno) entra na chamada e
 *   conta na ocupação da aula.
 * - RN-21: o admin pode passar da capacidade (com aviso).
 */
import { addDays, mondayOf, toIsoDate } from './dates'
import { isValidPhone, normalizeName, normalizePhone, IDENTITY_LIMITS } from './identity'
import type { ClassInfo, IsoDate } from './types'

export const ADMIN_POLICY = {
  /** A aula aparece "Em andamento" a partir de 30 min antes do início. */
  openBeforeMinutes: 30,
  /** O admin navega da semana passada até a próxima. */
  minWeekOffset: -1,
  maxWeekOffset: 1,
} as const

/** Aula vista pelo admin: ocupação total, avulsos e presenças já salvas. */
export interface AdminSession extends ClassInfo {
  /** Reservas ativas + pessoas adicionadas pelo admin (RN-20). Pode passar da capacidade (RN-21). */
  bookedCount: number
  walkInCount: number
  presentCount: number
  /** Pessoas na fila de espera. */
  waitlistCount: number
  coachId: string | null
  locationId: string | null
  /** Cancelada pela academia (feriado ou imprevisto). */
  cancelled: boolean
  cancelReason: string | null
  /** Aula criada fora da grade. */
  isExtra: boolean
}

export const WALK_IN_TYPES = ['avulso', 'experimental', 'aluno'] as const
export type WalkInType = (typeof WALK_IN_TYPES)[number]

/** Texto completo (lista) e curto (botão do formulário), como no mock. */
export const WALK_IN_LABELS: Record<WalkInType, { full: string; short: string }> = {
  avulso: { full: 'Avulso', short: 'Avulso' },
  experimental: { full: 'Aula experimental', short: 'Experimental' },
  aluno: { full: 'Aluno sem reserva', short: 'Aluno' },
}

/** Uma linha da lista de chamada: reserva do app ou pessoa adicionada na hora. */
export interface RosterEntry {
  id: string
  kind: 'booking' | 'walk_in'
  fullName: string
  /** Só dígitos. Opcional para avulsos. */
  phone: string | null
  planName: string | null
  /** Momento da reserva (RN-18) ou da inclusão pelo admin. */
  createdAt: Date
  /** Avulsos: tipo escolhido pelo admin. Reservas: `experimental` na 1ª reserva de quem marcou "Aula experimental". */
  walkInType: WalkInType | null
  /** Presença já salva no servidor. */
  present: boolean
}

export interface WalkInInput {
  fullName: string
  phone: string
  type: WalkInType
  present: boolean
}

export type ClassProgress = 'done' | 'open' | 'next'

/** Situação da aula no painel: encerrada, em andamento (30 min antes) ou agendada. */
export function getClassProgress(session: Pick<ClassInfo, 'startsAt' | 'durationMin'>, now: Date): ClassProgress {
  const start = session.startsAt.getTime()
  const end = start + session.durationMin * 60_000
  if (now.getTime() > end) return 'done'
  if (now.getTime() >= start - ADMIN_POLICY.openBeforeMinutes * 60_000) return 'open'
  return 'next'
}

/** Semana exibida no painel (segunda a sábado). */
export function adminWeekRange(today: Date, weekOffset: number): { start: IsoDate; end: IsoDate } {
  const monday = addDays(mondayOf(today), weekOffset * 7)
  return { start: toIsoDate(monday), end: toIsoDate(addDays(monday, 5)) }
}

/** RN-21: vagas livres (positivo) ou pessoas acima da capacidade (negativo). */
export function freeSeats(capacity: number, listed: number): number {
  return capacity - listed
}

/** Avulsos primeiro (o mais recente no topo), depois reservas em ordem alfabética, como no mock. */
export function sortRoster(entries: readonly RosterEntry[]): RosterEntry[] {
  const walkIns = entries.filter((e) => e.kind === 'walk_in').sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  const bookings = entries.filter((e) => e.kind === 'booking').sort((a, b) => a.fullName.localeCompare(b.fullName, 'pt-BR'))
  return [...walkIns, ...bookings]
}

const pad = (n: number) => String(n).padStart(2, '0')
export const formatClock = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

/** "hoje às 08:15", "ontem às 19:02", "há 3 dias" (RN-18: momento da reserva). */
export function formatBookedAgo(createdAt: Date, now: Date): string {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(now) - day(createdAt)) / 86_400_000)
  if (days <= 0) return `hoje às ${formatClock(createdAt)}`
  if (days === 1) return `ontem às ${formatClock(createdAt)}`
  return `há ${days} dias`
}

/** Cores dos avatares da chamada (paleta verde e preto do mock). */
const AVATAR_COLORS = ['#16a34a', '#0a0a0a', '#15803d', '#22c55e', '#166534', '#262626', '#4d7c0f', '#14532d'] as const

/** Cor fixa por pessoa (mesmo nome, mesma cor). Avulsos usam preto, como no mock. */
export function avatarColor(entry: Pick<RosterEntry, 'fullName' | 'kind'>): string {
  if (entry.kind === 'walk_in') return '#0a0a0a'
  let h = 0
  for (const char of entry.fullName) h = (h * 31 + char.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length] ?? '#0a0a0a'
}

export type WalkInValidation =
  | { ok: true; value: WalkInInput }
  | { ok: false; error: 'fullName' | 'phone' }

/** Nome obrigatório (mesma regra do aluno); telefone opcional, mas válido se informado. */
export function validateWalkIn(input: WalkInInput): WalkInValidation {
  const fullName = normalizeName(input.fullName)
  if (fullName.length < IDENTITY_LIMITS.nameMinLength || fullName.length > IDENTITY_LIMITS.nameMaxLength) {
    return { ok: false, error: 'fullName' }
  }
  const phone = normalizePhone(input.phone)
  if (phone && !isValidPhone(phone)) return { ok: false, error: 'phone' }
  return { ok: true, value: { ...input, fullName, phone } }
}
