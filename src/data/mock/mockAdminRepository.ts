/**
 * Painel do admin simulado, fiel ao mock "Admin Agenda":
 * - login com credenciais de demonstração (`MOCK_ADMIN_CREDENTIALS`);
 * - alunos "de outras pessoas" gerados com nomes fixos por aula (mesmo número
 *   de vagas ocupadas que a agenda do aluno mostra);
 * - a reserva feita NESTE navegador pelo app do aluno aparece com nome e celular;
 * - presenças e pessoas sem reserva ficam no localStorage.
 */
import { addDays, parseIsoDate, toIsoDate } from '../../domain/dates'
import { validateWalkIn, type AdminSession, type RosterEntry } from '../../domain/admin'
import { BookingError } from '../../domain/errors'
import type { StudentIdentity } from '../../domain/identity'
import type { ClassInfo } from '../../domain/types'
import type { AdminRepository, AdminUser } from '../AdminRepository'
import {
  findMockClassInfo,
  hash,
  MOCK_KEYS,
  mockClassesOn,
  readJson,
  simulatedTakenSeats,
  writeJson,
  type KeyValueStorage,
  type StoredAttendance,
  type StoredBookings,
  type StoredWalkIns,
} from './mockStore'

/** Só no modo mock. Aparecem na tela de login como dica. */
export const MOCK_ADMIN_CREDENTIALS = { email: 'admin@mvtrainer.com', password: 'admin123' } as const

const MOCK_ADMIN: AdminUser = { id: 'mock-admin', email: MOCK_ADMIN_CREDENTIALS.email, fullName: 'Administrador', role: 'admin' }

const FIRST = ['Mariana', 'João', 'Ana', 'Pedro', 'Beatriz', 'Lucas', 'Camila', 'Rafael', 'Juliana', 'Gabriel', 'Larissa', 'Thiago', 'Fernanda', 'Bruno', 'Letícia', 'Diego', 'Patrícia', 'Felipe', 'Aline', 'Gustavo', 'Renata', 'Matheus', 'Vanessa', 'Rodrigo', 'Carolina', 'André', 'Isabela', 'Vinícius', 'Natália', 'Eduardo', 'Paula', 'Henrique', 'Tatiane', 'Leonardo', 'Priscila', 'Caio']
const LAST = ['Souza', 'Silva', 'Oliveira', 'Santos', 'Pereira', 'Costa', 'Almeida', 'Ferreira', 'Rodrigues', 'Lima', 'Gomes', 'Martins', 'Araújo', 'Ribeiro', 'Carvalho', 'Barbosa', 'Rocha', 'Mendes', 'Moreira', 'Teixeira']

/** Gerador pseudoaleatório com semente (xorshift), como no mock: mesma aula, mesmos alunos. */
function seededRandom(seed: number): () => number {
  let x = seed || 1
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    x >>>= 0
    return x / 4294967296
  }
}

const pick = <T,>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)] as T

/** Alunos simulados de uma aula: nome, plano e momento da reserva (até 3 dias antes da aula). */
function simulatedStudents(info: ClassInfo): RosterEntry[] {
  const random = seededRandom(hash(`${info.id}#roster`))
  const used = new Set<string>()
  const list: RosterEntry[] = []
  const total = simulatedTakenSeats(info)
  while (list.length < total) {
    const fullName = `${pick(FIRST, random())} ${pick(LAST, random())}`
    if (used.has(fullName)) continue
    used.add(fullName)
    const createdAt = new Date(info.startsAt)
    createdAt.setDate(createdAt.getDate() - Math.floor(random() * 4))
    createdAt.setHours(7 + Math.floor(random() * 14), Math.floor(random() * 60), 0, 0)
    if (createdAt > info.startsAt) createdAt.setTime(info.startsAt.getTime() - 3_600_000)
    list.push({
      id: `sim_${list.length}`,
      kind: 'booking',
      fullName,
      phone: null,
      planName: random() > 0.3 ? 'Plano Completo' : 'Plano Básico',
      createdAt,
      walkInType: null,
      present: false,
    })
  }
  return list
}

export interface MockAdminOptions {
  storage: KeyValueStorage
  now?: () => Date
}

export function createMockAdminRepository({ storage, now = () => new Date() }: MockAdminOptions): AdminRepository {
  const listeners = new Set<() => void>()
  const notifyAll = () => listeners.forEach((notify) => notify())

  const readWalkIns = () => readJson<StoredWalkIns>(storage, MOCK_KEYS.walkIns) ?? {}
  const readAttendance = () => readJson<StoredAttendance>(storage, MOCK_KEYS.attendance) ?? {}

  function requireAdmin(): void {
    if (!readJson<AdminUser>(storage, MOCK_KEYS.adminSession)) throw new BookingError('NOT_ADMIN')
  }

  /** Lista de chamada sem a presença (reservas simuladas + aluno deste navegador + avulsos). */
  function rosterWithoutAttendance(info: ClassInfo): RosterEntry[] {
    const entries = simulatedStudents(info)
    const myBooking = (readJson<StoredBookings>(storage, MOCK_KEYS.bookings) ?? {})[info.id]
    const identity = readJson<StudentIdentity>(storage, MOCK_KEYS.identity)
    if (myBooking && identity) {
      entries.push({
        id: myBooking.bookingId,
        kind: 'booking',
        fullName: identity.fullName,
        phone: identity.phone,
        planName: null,
        createdAt: new Date(myBooking.createdAt),
        walkInType: null,
        present: false,
      })
    }
    for (const w of readWalkIns()[info.id] ?? []) {
      entries.push({
        id: w.id,
        kind: 'walk_in',
        fullName: w.fullName,
        phone: w.phone || null,
        planName: null,
        createdAt: new Date(w.createdAt),
        walkInType: w.type,
        present: false,
      })
    }
    return entries
  }

  function roster(info: ClassInfo): RosterEntry[] {
    const present = new Set(readAttendance()[info.id] ?? [])
    return rosterWithoutAttendance(info).map((e) => ({ ...e, present: present.has(e.id) }))
  }

  function toAdminSession(info: ClassInfo): AdminSession {
    const entries = roster(info)
    return {
      ...info,
      bookedCount: entries.length,
      walkInCount: entries.filter((e) => e.kind === 'walk_in').length,
      presentCount: entries.filter((e) => e.present).length,
      waitlistCount: 0,
      coachId: null,
      locationId: null,
      cancelled: false,
      cancelReason: null,
      isExtra: false,
    }
  }

  function writeAndNotify(key: string, value: unknown): void {
    writeJson(storage, key, value)
    notifyAll()
  }

  return {
    async getCurrentAdmin() {
      return readJson<AdminUser>(storage, MOCK_KEYS.adminSession)
    },

    async signIn(email, password) {
      const ok = email.trim().toLowerCase() === MOCK_ADMIN_CREDENTIALS.email && password === MOCK_ADMIN_CREDENTIALS.password
      if (!ok) throw new BookingError('INVALID_CREDENTIALS')
      writeJson(storage, MOCK_KEYS.adminSession, MOCK_ADMIN)
      return MOCK_ADMIN
    },

    async redeemAccessCode() {
      throw new BookingError('NOT_SUPPORTED') // convites só existem no Supabase
    },

    async signOut() {
      writeJson(storage, MOCK_KEYS.adminSession, null)
    },

    async listSessions(from, to) {
      requireAdmin()
      const sessions: AdminSession[] = []
      for (let day = parseIsoDate(from); toIsoDate(day) <= to; day = addDays(day, 1)) {
        for (const info of mockClassesOn(toIsoDate(day))) sessions.push(toAdminSession(info))
      }
      return sessions
    },

    async getRoster(sessionId) {
      requireAdmin()
      return roster(findMockClassInfo(sessionId))
    },

    async saveAttendance(sessionId, presentEntryIds) {
      requireAdmin()
      const valid = new Set(rosterWithoutAttendance(findMockClassInfo(sessionId)).map((e) => e.id))
      const attendance = readAttendance()
      attendance[sessionId] = presentEntryIds.filter((id) => valid.has(id))
      writeAndNotify(MOCK_KEYS.attendance, attendance)
    },

    async addWalkIn(sessionId, input) {
      requireAdmin()
      findMockClassInfo(sessionId)
      const result = validateWalkIn(input)
      if (!result.ok) throw new BookingError(result.error === 'fullName' ? 'INVALID_NAME' : 'INVALID_PHONE')
      const { fullName, phone, type, present } = result.value
      const id = `w_${now().getTime()}_${Math.floor(Math.random() * 1e6)}`
      const walkIns = readWalkIns()
      walkIns[sessionId] = [...(walkIns[sessionId] ?? []), { id, fullName, phone, type, createdAt: now().toISOString() }]
      writeJson(storage, MOCK_KEYS.walkIns, walkIns)
      if (present) {
        const attendance = readAttendance()
        attendance[sessionId] = [...(attendance[sessionId] ?? []), id]
        writeJson(storage, MOCK_KEYS.attendance, attendance)
      }
      notifyAll()
    },

    async removeWalkIn(sessionId, walkInId) {
      requireAdmin()
      const walkIns = readWalkIns()
      const list = walkIns[sessionId] ?? []
      if (!list.some((w) => w.id === walkInId)) throw new BookingError('WALK_IN_NOT_FOUND')
      walkIns[sessionId] = list.filter((w) => w.id !== walkInId)
      writeJson(storage, MOCK_KEYS.walkIns, walkIns)
      const attendance = readAttendance()
      if (attendance[sessionId]) attendance[sessionId] = attendance[sessionId].filter((id) => id !== walkInId)
      writeAndNotify(MOCK_KEYS.attendance, attendance)
    },

    subscribeToChanges(onChange) {
      listeners.add(onChange)
      // Outra aba (ex.: o app do aluno) reservou ou cancelou.
      const onStorage = (event: StorageEvent) => event.key?.startsWith('mv-agenda:') && onChange()
      if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
      return () => {
        listeners.delete(onChange)
        if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
      }
    },
  }
}
