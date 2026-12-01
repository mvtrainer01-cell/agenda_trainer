/**
 * Hooks de dados do painel do admin. As telas do admin usam só estes hooks.
 * Chaves começam com 'admin' para poder limpar tudo ao sair.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useAdminServices } from '../app/adminServices'
import type { WalkInInput } from '../domain/admin'
import type { IsoDate } from '../domain/types'
import { queryKeys } from './queryKeys'

export const adminKeys = {
  all: ['admin'] as const,
  me: ['admin', 'me'] as const,
  sessions: ['admin', 'sessions'] as const,
  sessionsBetween: (from: IsoDate, to: IsoDate) => ['admin', 'sessions', from, to] as const,
  roster: (sessionId: string) => ['admin', 'roster', sessionId] as const,
}

/** Admin logado (`null` = mostrar a tela de login). */
export function useAdminMe() {
  const { admin } = useAdminServices()
  return useQuery({ queryKey: adminKeys.me, queryFn: () => admin.getCurrentAdmin(), staleTime: Infinity })
}

export function useAdminSignIn() {
  const { admin } = useAdminServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ email, password }: { email: string; password: string }) => admin.signIn(email, password),
    onSuccess: (user) => queryClient.setQueryData(adminKeys.me, user),
  })
}

/** Primeiro acesso (código de convite) ou nova senha (código de nova senha); já entra. */
export function useRedeemAccessCode() {
  const { admin } = useAdminServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ email, code, password }: { email: string; code: string; password: string }) => admin.redeemAccessCode(email, code, password),
    onSuccess: (user) => queryClient.setQueryData(adminKeys.me, user),
  })
}

export function useAdminSignOut() {
  const { admin } = useAdminServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => admin.signOut(),
    onSettled: () => {
      queryClient.removeQueries({ queryKey: adminKeys.all }) // nada do painel fica em cache
      queryClient.setQueryData(adminKeys.me, null)
    },
  })
}

export function useAdminSessions(from: IsoDate, to: IsoDate) {
  const { admin } = useAdminServices()
  return useQuery({ queryKey: adminKeys.sessionsBetween(from, to), queryFn: () => admin.listSessions(from, to) })
}

/** RN-18: lista de chamada. */
export function useRoster(sessionId: string) {
  const { admin } = useAdminServices()
  return useQuery({ queryKey: adminKeys.roster(sessionId), queryFn: () => admin.getRoster(sessionId) })
}

/** Recarrega aulas e a chamada da aula (e a agenda do aluno, cuja ocupação muda: RN-22). */
function useInvalidateSession() {
  const queryClient = useQueryClient()
  return (sessionId: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.sessions }),
      queryClient.invalidateQueries({ queryKey: adminKeys.roster(sessionId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.classes }),
    ])
}

/** RN-19 */
export function useSaveAttendance() {
  const { admin } = useAdminServices()
  const invalidate = useInvalidateSession()
  return useMutation({
    mutationFn: ({ sessionId, presentIds }: { sessionId: string; presentIds: string[] }) => admin.saveAttendance(sessionId, presentIds),
    onSettled: (_data, _error, { sessionId }) => invalidate(sessionId),
  })
}

/** RN-20/RN-21 */
export function useAddWalkIn() {
  const { admin } = useAdminServices()
  const invalidate = useInvalidateSession()
  return useMutation({
    mutationFn: ({ sessionId, input }: { sessionId: string; input: WalkInInput }) => admin.addWalkIn(sessionId, input),
    onSettled: (_data, _error, { sessionId }) => invalidate(sessionId),
  })
}

export function useRemoveWalkIn() {
  const { admin } = useAdminServices()
  const invalidate = useInvalidateSession()
  return useMutation({
    mutationFn: ({ sessionId, walkInId }: { sessionId: string; walkInId: string }) => admin.removeWalkIn(sessionId, walkInId),
    onSettled: (_data, _error, { sessionId }) => invalidate(sessionId),
  })
}

/** Reservas dos alunos aparecem no painel em tempo real (RN-22). */
export function useAdminRealtimeSync(enabled: boolean): void {
  const { admin } = useAdminServices()
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!enabled) return
    return admin.subscribeToChanges(() => {
      void queryClient.invalidateQueries({ queryKey: adminKeys.sessions })
      void queryClient.invalidateQueries({ queryKey: ['admin', 'roster'] })
    })
  }, [admin, queryClient, enabled])
}
