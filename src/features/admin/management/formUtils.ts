/** Utilitários dos formulários de gestão (fora de ui.tsx, que só exporta componentes). */
export { initials } from '../../../shared/format'

/** Texto → número inteiro ou `null` (campo vazio). */
export function parseOptionalInt(text: string): number | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  return Number.isFinite(n) ? Math.round(n) : null
}
