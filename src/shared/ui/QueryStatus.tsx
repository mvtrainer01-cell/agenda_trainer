import { EmptyState } from './EmptyState'

/** Carregando… */
export function Loading() {
  return (
    <div className="loading" role="status">
      Carregando…
    </div>
  )
}

/** Falha ao carregar, com opção de tentar de novo. */
export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState emoji="⚠️">
      Não foi possível carregar os dados.
      <br />
      <br />
      <button type="button" className="btn book" onClick={onRetry}>
        Tentar novamente
      </button>
    </EmptyState>
  )
}
