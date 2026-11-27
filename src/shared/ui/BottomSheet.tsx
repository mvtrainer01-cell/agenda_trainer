import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import './BottomSheet.css'

interface BottomSheetProps {
  open: boolean
  onClose: () => void
  /** Rótulo para leitores de tela. */
  label: string
  children: ReactNode
}

/**
 * Painel que sobe de baixo (celular) ou janela centralizada (site).
 * Renderizado via portal no <body>: funciona igual seja qual for o componente
 * que o usa (não herda cores nem posição de quem o chamou).
 * O conteúdo continua montado ao fechar, para a animação de saída não ficar vazia.
 */
export function BottomSheet({ open, onClose, label, children }: BottomSheetProps) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return createPortal(
    <>
      <div className={`overlay ${open ? 'show' : ''}`} onClick={onClose} aria-hidden="true" />
      <div className={`sheet ${open ? 'show' : ''}`} role="dialog" aria-modal="true" aria-label={label} aria-hidden={!open} inert={!open}>
        <div className="grab" />
        {children}
      </div>
    </>,
    document.body,
  )
}
