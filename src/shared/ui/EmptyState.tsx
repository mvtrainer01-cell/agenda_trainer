import type { ReactNode } from 'react'

/** Mensagem centralizada com emoji, usada em listas vazias. */
export function EmptyState({ emoji, children }: { emoji: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="emoji" aria-hidden="true">
        {emoji}
      </div>
      {children}
    </div>
  )
}
