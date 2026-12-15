/**
 * Hooks de leitura e escrita de dados. As telas usam só estes hooks;
 * cache, recarga e estados de carregamento ficam com o React Query.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useServices } from '../app/services'
import type { StudentIdentity } from '../domain/identity'
import { DEFAULT_SETTINGS, type PublicSettings } from '../domain/policy'
import { queryKeys } from './queryKeys'

/** Aluno identificado neste aparelho (`null` até a primeira reserva). */
export function useStudent() {
  const { repository } = useServices()
  return useQuery({ queryKey: queryKeys.student, queryFn: () => repository.getStudent() })
}

export function useModalities() {
  const { repository } = useServices()
  return useQuery({ queryKey: queryKeys.modalities, queryFn: () => repository.listModalities(), staleTime: Infinity })
}

export function useClasses() {
  const { repository } = useServices()
  return useQuery({ queryKey: queryKeys.classes, queryFn: () => repository.listClasses() })
}

export function useMyBookings() {
  const { repository } = useServices()
  return useQuery({ queryKey: queryKeys.myBookings, queryFn: () => repository.listMyBookings() })
}

/**
 * Regras configuradas pelo admin (prazos, janela, fila) e aviso do topo.
 * Enquanto carrega (ou se falhar), usa os padrões: a tela nunca fica travada.
 */
export function useBookingSettings(): PublicSettings {
  const { repository } = useServices()
  const query = useQuery({ queryKey: queryKeys.settings, queryFn: () => repository.getSettings(), staleTime: 60_000 })
  return query.data ?? DEFAULT_SETTINGS
}

/** Recarrega aulas e reservas (depois de reservar, cancelar ou mudança externa). */
function useInvalidateAgenda() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.classes }),
      queryClient.invalidateQueries({ queryKey: queryKeys.myBookings }),
    ])
}

export function useBookClass() {
  const { repository } = useServices()
  const invalidate = useInvalidateAgenda()
  return useMutation({
    mutationFn: (sessionId: string) => repository.bookClass(sessionId),
    onSettled: invalidate, // também em erro: a tela passa a mostrar a ocupação real
  })
}

export function useCancelBooking() {
  const { repository } = useServices()
  const invalidate = useInvalidateAgenda()
  return useMutation({
    mutationFn: (bookingId: string) => repository.cancelBooking(bookingId),
    onSettled: invalidate,
  })
}

/** Fila de espera de aula lotada (devolve a posição). */
export function useJoinWaitlist() {
  const { repository } = useServices()
  const invalidate = useInvalidateAgenda()
  return useMutation({
    mutationFn: (sessionId: string) => repository.joinWaitlist(sessionId),
    onSettled: invalidate,
  })
}

export function useLeaveWaitlist() {
  const { repository } = useServices()
  const invalidate = useInvalidateAgenda()
  return useMutation({
    mutationFn: (sessionId: string) => repository.leaveWaitlist(sessionId),
    onSettled: invalidate,
  })
}

/**
 * Grava nome e celular (primeira reserva ou "Alterar").
 * Recarrega tudo: no Supabase, a primeira identificação cria a sessão do aparelho.
 */
export function useSaveIdentity() {
  const { repository } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (identity: StudentIdentity) => repository.saveIdentity(identity),
    onSuccess: () => queryClient.invalidateQueries(),
  })
}

/**
 * Primeiro acesso: o celular digitado já é cadastrado? (`null` = ainda não
 * dá para saber: celular incompleto). Também devolve `check`, que confere na
 * hora de confirmar sem esperar a tela.
 */
export function usePhoneRegistered(phone: string | null) {
  const { repository } = useServices()
  const queryClient = useQueryClient()
  const options = (digits: string) => ({
    queryKey: queryKeys.phoneRegistered(digits),
    queryFn: () => repository.isPhoneRegistered(digits),
    staleTime: 5 * 60_000,
    retry: false,
  })
  const query = useQuery({ ...options(phone ?? ''), enabled: phone !== null })
  const check = (digits: string) => queryClient.fetchQuery(options(digits))
  return { registered: phone === null ? null : (query.data ?? null), check }
}

/** "Não sou eu": desliga o aluno deste aparelho e recarrega as telas. */
export function useForgetIdentity() {
  const { repository } = useServices()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => repository.forgetIdentity(),
    onSettled: () => queryClient.invalidateQueries(),
  })
}

/** RN-11/RN-22: mantém as vagas sincronizadas com reservas de outras pessoas. */
export function useRealtimeAgendaSync(): void {
  const { repository } = useServices()
  const queryClient = useQueryClient()
  useEffect(
    () =>
      repository.subscribeToChanges(() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.classes })
        void queryClient.invalidateQueries({ queryKey: queryKeys.myBookings })
        void queryClient.invalidateQueries({ queryKey: queryKeys.settings })
      }),
    [repository, queryClient],
  )
}
