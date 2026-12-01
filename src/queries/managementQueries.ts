/**
 * Hooks da GESTÃO pelo admin. As telas de gestão usam só estes hooks.
 * Chaves começam com 'admin' (limpas ao sair, ver `useAdminSignOut`).
 *
 * Toda escrita invalida o que ela pode mudar: gestão, aulas do painel e a
 * agenda do aluno (`queryKeys.classes`), que mostra local, professor e vagas.
 */
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useAdminServices } from '../app/adminServices'
import type { AdminManagementRepository } from '../data/AdminManagementRepository'
import type { IsoDate } from '../domain/types'
import { adminKeys } from './adminQueries'
import { queryKeys } from './queryKeys'

export const mgmtKeys = {
  all: ['admin', 'mgmt'] as const,
  staff: ['admin', 'mgmt', 'staff'] as const,
  locations: ['admin', 'mgmt', 'locations'] as const,
  modalities: ['admin', 'mgmt', 'modalities'] as const,
  templates: ['admin', 'mgmt', 'templates'] as const,
  exceptions: ['admin', 'mgmt', 'exceptions'] as const,
  students: (search: string) => ['admin', 'mgmt', 'students', search] as const,
  studentsAll: ['admin', 'mgmt', 'students'] as const,
  student: (phone: string) => ['admin', 'mgmt', 'student', phone] as const,
  settings: ['admin', 'mgmt', 'settings'] as const,
  report: (from: IsoDate, to: IsoDate) => ['admin', 'mgmt', 'report', from, to] as const,
  audit: ['admin', 'mgmt', 'audit'] as const,
}

function useManagement(): AdminManagementRepository {
  return useAdminServices().management
}

/** Leitura simples: `useMgmtQuery(mgmtKeys.locations, (m) => m.listLocations())`. */
function useMgmtQuery<T>(key: QueryKey, read: (m: AdminManagementRepository) => Promise<T>, enabled = true) {
  const management = useManagement()
  return useQuery({ queryKey: key, queryFn: () => read(management), enabled })
}

/**
 * Escrita: depois de concluir (com erro ou não), recarrega a gestão, as aulas
 * do painel e a agenda do aluno, para a tela nunca mostrar dado velho.
 */
function useMgmtMutation<TInput, TResult>(write: (m: AdminManagementRepository, input: TInput) => Promise<TResult>) {
  const management = useManagement()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: TInput) => write(management, input),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: mgmtKeys.all }),
        queryClient.invalidateQueries({ queryKey: adminKeys.sessions }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'roster'] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.classes }),
        queryClient.invalidateQueries({ queryKey: queryKeys.modalities }),
      ]),
  })
}

// --- Equipe -----------------------------------------------------------------
export const useStaff = () => useMgmtQuery(mgmtKeys.staff, (m) => m.listStaff())
export const useInviteStaff = () => useMgmtMutation((m, input: Parameters<AdminManagementRepository['inviteStaff']>[0]) => m.inviteStaff(input))
export const useRevokeInvite = () => useMgmtMutation((m, inviteId: string) => m.revokeInvite(inviteId))
export const useCreateResetCode = () => useMgmtMutation((m, userId: string) => m.createResetCode(userId))
export const useUpdateStaff = () =>
  useMgmtMutation((m, { userId, ...changes }: { userId: string } & Parameters<AdminManagementRepository['updateStaff']>[1]) =>
    m.updateStaff(userId, changes),
  )
export const useRemoveStaff = () => useMgmtMutation((m, userId: string) => m.removeStaff(userId))

// --- Locais e modalidades ---------------------------------------------------
export const useLocations = () => useMgmtQuery(mgmtKeys.locations, (m) => m.listLocations())
export const useSaveLocation = () => useMgmtMutation((m, input: Parameters<AdminManagementRepository['saveLocation']>[0]) => m.saveLocation(input))
export const useModalityConfigs = () => useMgmtQuery(mgmtKeys.modalities, (m) => m.listModalities())
export const useSaveModality = () => useMgmtMutation((m, input: Parameters<AdminManagementRepository['saveModality']>[0]) => m.saveModality(input))

// --- Grade ------------------------------------------------------------------
export const useTemplates = () => useMgmtQuery(mgmtKeys.templates, (m) => m.listTemplates())
export const useSaveTemplate = () => useMgmtMutation((m, input: Parameters<AdminManagementRepository['saveTemplate']>[0]) => m.saveTemplate(input))
export const useDeleteTemplate = () => useMgmtMutation((m, templateId: string) => m.deleteTemplate(templateId))

// --- Exceções e ajustes de aula ---------------------------------------------
export const useExceptions = () => useMgmtQuery(mgmtKeys.exceptions, (m) => m.listExceptions())
export const useCloseDay = () => useMgmtMutation((m, { day, reason }: { day: IsoDate; reason: string }) => m.closeDay(day, reason))
export const useReopenDay = () => useMgmtMutation((m, day: IsoDate) => m.reopenDay(day))
export const useCancelSession = () =>
  useMgmtMutation((m, { sessionId, reason }: { sessionId: string; reason: string }) => m.cancelSession(sessionId, reason))
export const useRestoreSession = () => useMgmtMutation((m, sessionId: string) => m.restoreSession(sessionId))
export const useCreateExtraSession = () =>
  useMgmtMutation((m, input: Parameters<AdminManagementRepository['createExtraSession']>[0]) => m.createExtraSession(input))
export const useUpdateSession = () =>
  useMgmtMutation((m, { sessionId, ...input }: { sessionId: string } & Parameters<AdminManagementRepository['updateSession']>[1]) =>
    m.updateSession(sessionId, input),
  )

// --- Reservas ---------------------------------------------------------------
export const useAdminCancelBooking = () =>
  useMgmtMutation((m, { bookingId, reason }: { bookingId: string; reason: string | null }) => m.cancelBooking(bookingId, reason))
export const useBookForStudent = () =>
  useMgmtMutation((m, { sessionId, phone, force }: { sessionId: string; phone: string; force: boolean }) => m.bookForStudent(sessionId, phone, force))
export const useMoveBooking = () =>
  useMgmtMutation((m, { bookingId, targetSessionId, force }: { bookingId: string; targetSessionId: string; force: boolean }) =>
    m.moveBooking(bookingId, targetSessionId, force),
  )

// --- Alunos -----------------------------------------------------------------
export const useStudents = (search: string) => useMgmtQuery(mgmtKeys.students(search), (m) => m.listStudents(search))
export const useStudentDetail = (phone: string | null) =>
  useMgmtQuery(mgmtKeys.student(phone ?? ''), (m) => m.getStudent(phone ?? ''), phone !== null)
export const useUpdateStudent = () =>
  useMgmtMutation((m, { phone, ...input }: { phone: string } & Parameters<AdminManagementRepository['updateStudent']>[1]) =>
    m.updateStudent(phone, input),
  )

// --- Regras, relatórios e histórico ------------------------------------------
export const useAppSettings = () => useMgmtQuery(mgmtKeys.settings, (m) => m.getSettings())
export const useUpdateSettings = () =>
  useMgmtMutation((m, changes: Parameters<AdminManagementRepository['updateSettings']>[0]) => m.updateSettings(changes))
export const useReport = (from: IsoDate, to: IsoDate) => useMgmtQuery(mgmtKeys.report(from, to), (m) => m.getReport(from, to))
export const useAudit = () => useMgmtQuery(mgmtKeys.audit, (m) => m.listAudit(200))

/** Planilha sob demanda (não fica em cache). */
export function useExportBookings() {
  const management = useManagement()
  return useMutation({ mutationFn: ({ from, to }: { from: IsoDate; to: IsoDate }) => management.exportBookings(from, to) })
}
