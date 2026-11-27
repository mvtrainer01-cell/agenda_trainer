import { beforeEach, describe, expect, it } from 'vitest'
import type { AdminRepository } from '../AdminRepository'
import type { AgendaRepository } from '../AgendaRepository'
import { createMockAdminRepository, MOCK_ADMIN_CREDENTIALS } from './mockAdminRepository'
import { createMockAgendaRepository } from './mockAgendaRepository'
import type { KeyValueStorage } from './mockStore'

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>()
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

const NOW = new Date(2026, 10, 26, 9, 0) // quinta 26/11/2026 09:00
const CLASS_ID = '2026-11-26_17:00_func'
const WALK_IN = { fullName: 'Carlos Henrique', phone: '', type: 'avulso' as const, present: true }

describe('mockAdminRepository', () => {
  let admin: AdminRepository
  let student: AgendaRepository

  beforeEach(async () => {
    const storage = memoryStorage() // o mesmo "navegador" para os dois apps
    admin = createMockAdminRepository({ storage, now: () => NOW })
    student = createMockAgendaRepository({ storage, now: () => NOW })
    await admin.signIn(MOCK_ADMIN_CREDENTIALS.email, MOCK_ADMIN_CREDENTIALS.password)
  })

  it('login: recusa senha errada e exige admin para ler', async () => {
    await admin.signOut()
    expect(await admin.getCurrentAdmin()).toBeNull()
    await expect(admin.signIn(MOCK_ADMIN_CREDENTIALS.email, 'errada')).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' })
    await expect(admin.listSessions('2026-11-23', '2026-11-28')).rejects.toMatchObject({ code: 'NOT_ADMIN' })
  })

  it('lista a semana com a mesma ocupação que o aluno vê', async () => {
    const sessions = await admin.listSessions('2026-11-23', '2026-11-28')
    expect(sessions).toHaveLength(5 * 8 + 3)
    const studentView = (await student.listClasses()).find((c) => c.id === CLASS_ID)
    expect(sessions.find((s) => s.id === CLASS_ID)?.bookedCount).toBe(studentView?.takenSeats)
  })

  it('RN-18: a reserva do aluno aparece na chamada com nome e celular', async () => {
    await student.saveIdentity({ fullName: 'Matheus Leander', phone: '11987654321' })
    const target = (await student.listClasses()).find((c) => c.date === '2026-11-27' && c.takenSeats < c.capacity)!
    await student.bookClass(target.id)
    const roster = await admin.getRoster(target.id)
    expect(roster.find((e) => e.fullName === 'Matheus Leander')).toMatchObject({ kind: 'booking', phone: '11987654321' })
  })

  it('RN-20/RN-22: pessoa sem reserva ocupa vaga também na agenda do aluno', async () => {
    const before = (await student.listClasses()).find((c) => c.id === CLASS_ID)!.takenSeats
    await admin.addWalkIn(CLASS_ID, WALK_IN)
    expect((await student.listClasses()).find((c) => c.id === CLASS_ID)!.takenSeats).toBe(before + 1)
    const session = (await admin.listSessions('2026-11-26', '2026-11-26')).find((s) => s.id === CLASS_ID)!
    expect(session).toMatchObject({ walkInCount: 1, presentCount: 1 }) // "já marcar como presente"
  })

  it('RN-21: aceita pessoa acima da capacidade', async () => {
    const session = (await admin.listSessions('2026-11-26', '2026-11-26')).find((s) => s.id === CLASS_ID)!
    for (let i = session.bookedCount; i <= session.capacity; i++) await admin.addWalkIn(CLASS_ID, { ...WALK_IN, fullName: `Pessoa ${i}` })
    const after = (await admin.listSessions('2026-11-26', '2026-11-26')).find((s) => s.id === CLASS_ID)!
    expect(after.bookedCount).toBe(after.capacity + 1)
  })

  it('RN-19: salva a chamada e remove pessoa sem reserva', async () => {
    await admin.addWalkIn(CLASS_ID, { ...WALK_IN, present: false })
    const roster = await admin.getRoster(CLASS_ID)
    const walkIn = roster.find((e) => e.kind === 'walk_in')!
    await admin.saveAttendance(CLASS_ID, [walkIn.id, 'id-que-nao-existe'])
    expect((await admin.getRoster(CLASS_ID)).filter((e) => e.present).map((e) => e.id)).toEqual([walkIn.id])

    await admin.removeWalkIn(CLASS_ID, walkIn.id)
    expect((await admin.getRoster(CLASS_ID)).some((e) => e.id === walkIn.id)).toBe(false)
    await expect(admin.removeWalkIn(CLASS_ID, walkIn.id)).rejects.toMatchObject({ code: 'WALK_IN_NOT_FOUND' })
  })

  it('valida o nome da pessoa sem reserva', async () => {
    await expect(admin.addWalkIn(CLASS_ID, { ...WALK_IN, fullName: 'Ca' })).rejects.toMatchObject({ code: 'INVALID_NAME' })
  })
})
