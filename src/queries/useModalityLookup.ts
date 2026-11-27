import { useCallback, useMemo } from 'react'
import type { Modality, ModalityId } from '../domain/types'
import { useModalities } from './agendaQueries'

/** Usado se uma aula apontar para uma modalidade desativada/inexistente. */
const fallbackModality = (id: ModalityId): Modality => ({ id, name: id, color: 'var(--ink)', sortOrder: Number.MAX_SAFE_INTEGER })

/** Busca rápida de modalidade por id (nome e cor). */
export function useModalityLookup(): (id: ModalityId) => Modality {
  const { data } = useModalities()
  const byId = useMemo(() => new Map((data ?? []).map((m) => [m.id, m])), [data])
  return useCallback((id: ModalityId) => byId.get(id) ?? fallbackModality(id), [byId])
}
